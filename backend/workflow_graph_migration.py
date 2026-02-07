from pymongo import MongoClient

# ==============================
# MongoDB Connection
# ==============================
client = MongoClient("mongodb://localhost:27017/")
db = client.val_assistant

print("🔁 Migrating / repairing workflows → graph format (v2)")

def has_valid_start_end(nodes):
    start_nodes = [n for n in nodes if n.get("type") == "start"]
    end_nodes = [n for n in nodes if n.get("type") == "end"]
    return len(start_nodes) == 1 and len(end_nodes) == 1

for wf in db.workflows.find():
    name = wf.get("name", "Unnamed Workflow")
    nodes = wf.get("nodes")
    edges = wf.get("edges")

    # ==========================================================
    # CASE 1: OLD WORKFLOWS (steps-based)
    # ==========================================================
    if not nodes:
        steps = wf.get("steps", [])
        if not steps:
            print(f"⚠️ Skipped (no steps): {name}")
            continue

        nodes = []
        edges = []

        # Start node
        nodes.append({
            "id": "start",
            "type": "start",
            "label": "Start",
            "status": "idle"
        })

        prev = "start"

        # Action nodes
        for i, step in enumerate(steps):
            node_id = f"step_{i+1}"
            nodes.append({
                "id": node_id,
                "type": "action",
                "label": step,
                "status": "idle"
            })
            edges.append({"from": prev, "to": node_id})
            prev = node_id

        # End node
        nodes.append({
            "id": "end",
            "type": "end",
            "label": "End",
            "status": "idle"
        })
        edges.append({"from": prev, "to": "end"})

        db.workflows.update_one(
            {"_id": wf["_id"]},
            {
                "$set": {
                    "nodes": nodes,
                    "edges": edges,
                    "start_node": "start",
                    "end_node": "end",
                    "graph_version": 2
                },
                "$unset": {"steps": ""}
            }
        )

        print(f"✅ Migrated steps → graph: {name}")
        continue

    # ==========================================================
    # CASE 2: GRAPH EXISTS BUT START/END BROKEN
    # ==========================================================
    if not has_valid_start_end(nodes):
        print(f"🛠 Repairing broken graph: {name}")

        # Remove old start/end nodes
        nodes = [n for n in nodes if n.get("type") not in ["start", "end"]]

        nodes.insert(0, {
            "id": "start",
            "type": "start",
            "label": "Start",
            "status": "idle"
        })

        nodes.append({
            "id": "end",
            "type": "end",
            "label": "End",
            "status": "idle"
        })

        # Rebuild linear edges
        edges = []
        prev = "start"

        for n in nodes:
            if n["id"] in ["start", "end"]:
                continue
            edges.append({"from": prev, "to": n["id"]})
            prev = n["id"]

        edges.append({"from": prev, "to": "end"})

        db.workflows.update_one(
            {"_id": wf["_id"]},
            {
                "$set": {
                    "nodes": nodes,
                    "edges": edges,
                    "start_node": "start",
                    "end_node": "end",
                    "graph_version": 2
                }
            }
        )

        print(f"🔧 Repaired graph: {name}")

print("🎉 All workflows now have valid start + end nodes")
