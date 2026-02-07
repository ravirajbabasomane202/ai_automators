"""
Workflow Graph Migration Script v2.1
- Converts legacy `steps[]` workflows to graph-based model
- Ensures START and END nodes exist
- Detects existing graph to avoid double migration
- Frontend-safe (nodes + edges)
"""

from pymongo import MongoClient
from datetime import datetime

# -------------------------------------------------------------------
# Mongo Connection
# -------------------------------------------------------------------
client = MongoClient("mongodb://localhost:27017/")
db = client.val_assistant

print("🔁 Migrating workflows to graph model (start/end aware)...")

# -------------------------------------------------------------------
# Helpers
# -------------------------------------------------------------------
def has_start_end(nodes):
    ids = {n.get("id") for n in nodes}
    return "start" in ids and "end" in ids


# -------------------------------------------------------------------
# Migration
# -------------------------------------------------------------------
for wf in db.workflows.find():

    # 1️⃣ Skip already-correct graphs
    if wf.get("nodes") and wf.get("edges") and has_start_end(wf["nodes"]):
        print(f"⏭️  Skipped (already graph-ready): {wf.get('name')}")
        continue

    steps = wf.get("steps", [])

    if not steps:
        print(f"⚠️  Skipped (no steps): {wf.get('name')}")
        continue

    nodes = []
    edges = []

    # ----------------------------------------------------------------
    # START NODE
    # ----------------------------------------------------------------
    nodes.append({
        "id": "start",
        "type": "start",
        "label": "Start",
        "status": "idle",
        "created_at": datetime.utcnow()
    })

    prev_node_id = "start"

    # ----------------------------------------------------------------
    # ACTION NODES
    # ----------------------------------------------------------------
    for index, step in enumerate(steps):
        node_id = f"step_{index + 1}"

        nodes.append({
            "id": node_id,
            "type": "action",
            "label": step,
            "status": "idle",
            "created_at": datetime.utcnow()
        })

        edges.append({
            "from": prev_node_id,
            "to": node_id,
            "condition": "always"
        })

        prev_node_id = node_id

    # ----------------------------------------------------------------
    # END NODE
    # ----------------------------------------------------------------
    nodes.append({
        "id": "end",
        "type": "end",
        "label": "End",
        "status": "idle",
        "created_at": datetime.utcnow()
    })

    edges.append({
        "from": prev_node_id,
        "to": "end",
        "condition": "always"
    })

    # ----------------------------------------------------------------
    # UPDATE DB
    # ----------------------------------------------------------------
    db.workflows.update_one(
        {"_id": wf["_id"]},
        {
            "$set": {
                "nodes": nodes,
                "edges": edges,
                "start_node": "start",
                "end_node": "end",
                "graph_version": 2,
                "updated_at": datetime.utcnow()
            },
            "$unset": {
                "steps": ""
            }
        }
    )

    print(f"✅ Migrated: {wf.get('name')}")

print("🎉 Workflow migration completed successfully.")
