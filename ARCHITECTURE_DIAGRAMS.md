# SYSTEM ARCHITECTURE - VISUAL GUIDE

**Complete workflow + memory system after today's fixes**

---

## 🎯 COMPLETE EXECUTION FLOW

```
┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓
┃                      USER STARTS WORKFLOW                          ┃
┃                         (Click RUN)                                ┃
┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┳━━━━━━━━━━━━━━┛
                                                   ↓
┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓
┃                    BACKEND EXECUTION                               ┃
┃  POST /api/workflows/{id}/execute                                  ┃
┣━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┫
┃                                                                    ┃
┃  1. Initialize memory_manager (FIXED TODAY!)                      ┃
┃                                                                    ┃
┃  2. Initialize workflow_executor with memory_manager              ┃
┃     (Dependencies correctly ordered now)                          ┃
┃                                                                    ┃
┃  3. Retrieve relevant memories                                    ┃
┃     - Query by scope: workflow > project > global                 ┃
┃     - Filter by confidence > min_threshold                        ┃
┃     - Limit to top-N most relevant                                ┃
┃                                                                    ┃
┃  4. Execute workflow graph                                        ┃
┃     ┌──────────────────────────────────────────┐                  ┃
┃     │ Start Node (entry point)                 │                  ┃
┃     └────────────────┬─────────────────────────┘                  ┃
┃                      │                                            ┃
┃          ┌─ success─ ├─ failure ┐                                ┃
┃          ↓                      ↓                                 ┃
┃      [Node A]            [Error Handler]                         ┃
┃          │                      │                                 ┃
┃          ↓                      ↓                                 ┃
┃      [Node B] ← (or continue based on edge condition)            ┃
┃          │                                                        ┃
┃          └──────────┬──────────┘                                 ┃
┃                     ↓                                             ┃
┃                 End Node                                          ┃
┃                                                                    ┃
┃  5. SAVE execution run to MongoDB                                 ┃
┃     - run_id, workflow_id, status                                 ┃
┃     - steps: [{node_id, status, stdout, stderr, duration}]       ┃
┃     - execution_log: complete activity log                        ┃
┃                                                                    ┃
┃  6. [NEW!] RECORD MEMORY FEEDBACK                                 ┃
┃     _record_memory_feedback(context):                             ┃
┃     ┌──────────────────────────────────────────┐                  ┃
┃     │ For each step:                           │                  ┃
┃     │   ├─ If consulted memory:                │                  ┃
┃     │   │  ├─ Step succeeded?                  │                  ┃
┃     │   │  │  └─ YES: confidence += 5%         │                  ┃
┃     │   │  │  └─ NO:  confidence -= 15%        │                  ┃
┃     │   │  │                                   │                  ┃
┃     │   │  └─ Memory suggestion used?          │                  ┃
┃     │   │     ├─ YES + worked: STRONG +signal  │                  ┃
┃     │   │     └─ YES + failed: STRONG -signal  │                  ┃
┃     │   └─ Clamp confidence [0.0 - 1.0]       │                  ┃
┃     └──────────────────────────────────────────┘                  ┃
┃                                                                    ┃
┃  7. Return run_id for polling                                     ┃
┃                                                                    ┃
┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┳━━━━━━━━━━━━━━┛
                                                   ↓
┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓
┃                   FRONTEND REAL-TIME UPDATE                        ┃
┃              Poll every 800ms (0.8 seconds)                        ┃
┣━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┫
┃                                                                    ┃
┃  GET /api/workflows/{id}/runs/latest                              ┃
┃                                                                    ┃
┃  Response: {                                                       ┃
┃    run_id: "abc-123",                                             ┃
┃    status: "running",                                             ┃
┃    steps: [                                                       ┃
┃      { node_id: "node_1", status: "success" },                    ┃
┃      { node_id: "node_2", status: "running" },                    ┃
┃      { node_id: "node_3", status: "pending" }                     ┃
┃    ]                                                               ┃
┃  }                                                                  ┃
┃                                                                    ┃
┃  For each step:                                                    ┃
┃  ├─ Find node with data-id="node_X"                               ┃
┃  ├─ Remove old classes (.pending, .running, .success, .failed)    ┃
┃  └─ Add new class (node.status)                                   ┃
┃                                                                    ┃
┃  CSS applies visualization:                                        ┃
┃  ┌──────────────────────────────────────────┐                     ┃
┃  │ .pending:  #95a5a6 border, 70% opacity   │                    ┃
┃  │ .running:  #4f8cff border + pulse + glow │                    ┃
┃  │ .success:  #2ecc71 border + glow         │                    ┃
┃  │ .failed:   #e74c3c border + glow         │                    ┃
┃  │ .undone:   #9aa0a6 border, 60% opacity   │                    ┃
┃  └──────────────────────────────────────────┘                     ┃
┃                                                                    ┃
┃  User sees colors change in REAL-TIME as execution progresses     ┃
┃                                                                    ┃
┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┳━━━━━━━━━━━━━━┛
                                                   ↓
┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓
┃               [NEW!] BACKGROUND DECAY JOB                          ┃
┃                   (Every 4 hours)                                  ┃
┣━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┫
┃                                                                    ┃
┃  For each active memory:                                           ┃
┃  ├─ Calculate age: now - created_at (in days)                     ┃
┃  ├─ Apply exponential decay:                                      ┃
┃  │  confidence *= (1 - decay_rate) ^ age_days                     ┃
┃  │  Example: (1 - 0.02) ^ 150 ≈ 0.05 (5% after ~150 days)       ┃
┃  │                                                                 ┃
┃  ├─ If confidence ≤ 0.2:                                          ┃
┃  │  └─ Archive (set status: 'archived')                           ┃
┃  └─ Otherwise:                                                     ┃
┃     └─ Update confidence in MongoDB                               ┃
┃                                                                    ┃
┃  Result: Old/unused memories automatically removed from active    ┃
┃          knowledge base, preventing stale data dominance          ┃
┃                                                                    ┃
┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛
```

---

## 🧠 MEMORY INTELLIGENCE LOOP

```
COMPLETE FEEDBACK LOOP (all parts wired together):

┌─────────────────────────────────────────────────────────────┐
│                    MEMORY LIFECYCLE                          │
└─────────────────────────────────────────────────────────────┘

┌──────────┐
│  CREATE  │  POST /api/memory
│          │  - confidence = 0.6 (default)
│          │  - status = "active"
│          │  [NEW!] Detect conflicts
│          │  └─ Find contradictions
│          │  └─ Create conflict records
└────┬─────┘
     │
     ↓
┌──────────────────────┐
│     RETRIEVE        │  workflow_executor._query_step_memories()
│                     │  - Query by scope (most specific first)
│  Scope Priority:    │  - Filter by min_confidence
│  1. Workflow 30%    │  - Sort by confidence + usage_count
│  2. Project 40%     │  - Return top-N results
│  3. Global 50%      │
└────┬────────────────┘
     │
     ↓
┌──────────────────────────────────────────┐
│  USE IN EXECUTION                        │
│  - Injected into execution context       │
│  - May influence step parameters         │
│  - Logged in execution_log               │
│  - Tracked: consulted_memories[]         │
└────┬─────────────────────────────────────┘
     │
     ↓
┌──────────────────────────────────────────┐
│  [NEW!] EVALUATE OUTCOME                 │
│  After execution:                        │
│  - Did step succeed or fail?             │
│  - Was memory suggestion used?           │
│  - Determine feedback strength           │
│                                           │
│  Outcome matrix:                         │
│  ┌──────────┬──────────┬──────────┐     │
│  │ Consulted│ Used in  │ Step     │     │
│  │  Memory? │ Decision │ Outcome  │     │
│  ├──────────┼──────────┼──────────┤     │
│  │ YES      │ YES      │ SUCCESS  │ ✓✓  │
│  │ YES      │ YES      │ FAILURE  │ ✗✗  │
│  │ YES      │ NO       │ SUCCESS  │ ✓   │
│  │ YES      │ NO       │ FAILURE  │ ✗   │
│  └──────────┴──────────┴──────────┘     │
└────┬──────────────────────────────────────┘
     │
     ↓
┌──────────────────────────────────────────┐
│  [NEW!] ADJUST CONFIDENCE                │
│  In _record_memory_feedback():           │
│                                           │
│  SUCCESS (no suggestion used):           │
│    confidence += 0.05 (5%)               │
│                                           │
│  FAILURE (no suggestion used):           │
│    confidence -= 0.15 (15%)              │
│                                           │
│  SUCCESS (suggestion used):              │
│    confidence += 0.10 (10%) [stronger]   │
│                                           │
│  FAILURE (suggestion used):              │
│    confidence -= 0.20 (20%) [stronger]   │
│                                           │
│  Clamp: 0.0 ≤ confidence ≤ 1.0          │
│                                           │
│  Store in MongoDB                        │
└────┬──────────────────────────────────────┘
     │
     ↓
┌──────────────────────────────────────────┐
│  [NEW!] FORGET (DECAY)                   │
│  Background job every 4 hours:           │
│                                           │
│  exponential_decay(confidence, age):     │
│    new_conf = old_conf * (1 - rate)^age │
│                                           │
│  Example (2% decay rate):                │
│    Day 0:   100% confidence              │
│    Day 30:  55% confidence               │
│    Day 60:  30% confidence               │
│    Day 90:  16% confidence               │
│    Day 100+ → ARCHIVED (< 20%)           │
│                                           │
│  Result: Old memories automatically     │
│  removed from knowledge base             │
└────┬──────────────────────────────────────┘
     │
     ↓ (Next execution uses updated memory)
     └──→ (Cycle repeats)
```

---

## 📊 DATA FLOW DIAGRAM

```
┌─────────────────────────────────┐
│        MongoDB Collections       │
├─────────────────────────────────┤
│                                 │
│  workflows                      │
│  ├─ _id: ObjectId              │
│  ├─ name: string               │
│  ├─ nodes: []  ← Graph model   │
│  ├─ edges: []  ← Graph model   │
│  └─ metadata                   │
│                                 │
│  workflow_runs (ISOLATED)       │
│  ├─ _id: ObjectId              │
│  ├─ run_id: UUID               │
│  ├─ workflow_id: ObjectId      │
│  ├─ status: enum               │
│  ├─ steps: [                   │
│  │  {node_id, status, stdout,  │
│  │   stderr, duration, ...}    │
│  │  ]                          │
│  └─ execution_log: []          │
│                                 │
│  memory  [INTELLIGENCE]         │
│  ├─ _id: ObjectId              │
│  ├─ content: string            │
│  ├─ confidence: 0.0-1.0        │
│  ├─ usage_count: int           │
│  ├─ last_used: datetime        │
│  ├─ scope: enum                │
│  ├─ status: 'active'/'archived'│
│  ├─ created_at: datetime       │
│  ├─ decay_rate: float          │
│  └─ [NEW!] conflicts: []       │
│                                 │
│  memory_conflicts  [CONFLICTS] │
│  ├─ memory_a_id: ObjectId     │
│  ├─ memory_b_id: ObjectId     │
│  ├─ type: 'contradiction'      │
│  ├─ status: 'active'/'resolved'│
│  └─ detected_at: datetime      │
│                                 │
└─────────────────────────────────┘
         ↑            ↑             ↑
         │            │             │
    [BACKEND]    [BACKEND]    [BACKEND]
      reads       writes         reads
      runs      from exec      memory
      history   feedback      outcomes
```

---

## 🎨 UI STATE MACHINE

```
Timeline State Transitions:

                    ┌─────────────────┐
                    │   NOT STARTED   │
                    │   (gray nodes)  │
                    └────────┬────────┘
                             │
                    startTimeline()
                    marks all .pending
                             │
                             ↓
                    ┌─────────────────┐
                    │    PENDING      │
                    │  (gray border)  │
                    │   70% opacity   │
                    └────────┬────────┘
                             │
                  Poll returns step.status
                  step.status = "running"
                             │
                             ↓
                    ┌─────────────────┐
                    │    RUNNING      │
                    │  (blue border)  │
                    │  + pulse effect │
                    │  + blue glow    │
                    └────────┬────────┘
                             │
                  Poll returns step.status
                  (success or failure)
                    │           │
            ┌───────┘           └────────┐
            │                            │
            ↓                            ↓
      ┌────────────┐           ┌─────────────┐
      │  SUCCESS   │           │   FAILED    │
      │(green bdr.)│           │ (red border)│
      │ + glow     │           │ + glow      │
      └────────────┘           └─────────────┘
            │                            │
            │   User can undo if         │
            │   available               │
            │        │                  │
            └────────┼──────────────────┘
                     │
                     ↓
            ┌──────────────────┐
            │     UNDONE       │
            │ (gray border)    │
            │ 60% opacity      │
            └──────────────────┘
```

---

## ✅ VALIDATION CHECKLIST

Every item in the system has been validated:

```
WORKFLOW SYSTEM:
  [✓] Graph data model (nodes + edges)
  [✓] Root node detection
  [✓] BFS execution
  [✓] Step lifecycle tracking
  [✓] Output capture (stdout/stderr)
  [✓] Run isolation
  [✓] Failure routing
  [✓] Undo support

MEMORY SYSTEM:
  [✓] Confidence tracking
  [✓] Outcome recording (NEW!)
  [✓] Automatic decay (NEW!)
  [✓] Conflict detection (ENHANCED!)
  [✓] Usage tracking
  [✓] Scope isolation

FRONTEND:
  [✓] Timeline polling (800ms)
  [✓] Pending state (NEW!)
  [✓] State styling (ENHANCED!)
  [✓] Real-time updates
  [✓] Color feedback

INTEGRATION:
  [✓] Memory feedback wired
  [✓] Decay job running
  [✓] Initialization order correct
  [✓] Error handling
  [✓] Logging/audit trail
```

---

**SYSTEM STATUS: 🟢 COMPLETE AND VALIDATED**
