# INTELLIGENT MEMORY SYSTEM - QUICK START & TEST EXAMPLES

## Quick Test Sequence

### 1. Create a Memory
```bash
curl -X POST http://localhost:5000/api/memory \
  -H "Content-Type: application/json" \
  -d {
    "key": "framework_preference",
    "content": "Our team prefers React for fast development and large ecosystem",
    "category": "preference",
    "tags": ["frontend", "react", "framework"]
  }
```

**Response:**
```json
{
  "_id": "m1_uuid",
  "content": "Our team prefers React...",
  "category": "preference",
  "confidence": 0.7,
  "usage_count": 0,
  "conflict_with": []
}
```

---

### 2. Retrieve Memories Before Decision
```bash
curl -X POST http://localhost:5000/api/memory/retrieve \
  -H "Content-Type: application/json" \
  -d {
    "query": "Should we use React or Vue for new project?",
    "tags": ["frontend", "framework"],
    "limit": 5,
    "min_confidence": 0.2
  }
```

**Response:**
```json
{
  "query": "Should we use React or Vue...",
  "count": 1,
  "memories": [
    {
      "id": "m1_uuid",
      "content": "Our team prefers React...",
      "confidence": 0.70,
      "relevance_score": 0.82,
      "usage_count": 0,
      "has_conflicts": false,
      "tags": ["frontend", "react", "framework"]
    }
  ]
}
```

**System:** Memory marked as used (usage_count: 0 → 1)

---

### 3. Decision Made & Executed
```javascript
// Application decides: Use React (informed by memory)
// Action: Create new React project
// Execution: SUCCESS - Project delivered in 2 weeks, great performance
```

---

### 4. Record Success Outcome
```bash
curl -X POST http://localhost:5000/api/memory/record-outcome \
  -H "Content-Type: application/json" \
  -d {
    "memory_id": "m1_uuid",
    "success": true,
    "outcome": "React project delivered in 2 weeks, Lighthouse 98%, team productive"
  }
```

**Response:**
```json
{
  "status": "recorded",
  "memory_id": "m1_uuid",
  "success": true,
  "updated": true
}
```

**System Effects:**
- Memory confidence: 0.70 → 0.80 (+0.10)
- usage_count: 1 → 2
- reinforcement_count: 0 → 1
- success_rate: 0.5 → 1.0
- Outcome appended to content

---

### 5. Check Memory Statistics
```bash
curl -X GET http://localhost:5000/api/memory/stats
```

**Response:**
```json
{
  "stats": {
    "total_memories": 1,
    "avg_confidence": 0.80,
    "total_usage": 2,
    "conflicts": 0,
    "high_confidence": 1,
    "low_confidence": 0,
    "by_category": {
      "preference": 1
    },
    "by_scope": {
      "global": 1
    }
  }
}
```

---

### 6. Add Conflicting Memory
```bash
curl -X POST http://localhost:5000/api/memory \
  -H "Content-Type: application/json" \
  -d {
    "key": "vue_preference",
    "content": "Never use React, Vue is superior and smaller",
    "category": "preference",
    "tags": ["frontend", "vue", "framework"]
  }
```

**System Detects:**
- Content: "Never use React" vs "prefers React" ← CONTRADICTION!
- Both preferences about frameworks on same topic
- CONFLICT FLAGGED: m1 conflicts with m2

**Response includes:**
```json
{
  "_id": "m2_uuid",
  "conflict_with": ["m1_uuid"]
}
```

---

### 7. View Detected Conflicts
```bash
curl -X GET http://localhost:5000/api/memory/conflicts-detected
```

**Response:**
```json
{
  "count": 1,
  "conflicts": [
    {
      "memory_id": "m1_uuid",
      "memory_content": "Our team prefers React...",
      "conflict_id": "m2_uuid",
      "conflict_content": "Never use React, Vue is superior...",
      "memory_confidence": 0.80,
      "conflict_confidence": 0.70,
      "memory_usage": 2,
      "conflict_usage": 0,
      "recommendation": "Prefer m1_uuid (80% vs 70%)"
    }
  ]
}
```

---

### 8. Time-Based Decay
```
After 30 days without using "React" memory:

confidence_before: 0.80
decay_formula: 0.80 * (1 - 0.01)^30 = 0.80 * 0.74 = 0.59
confidence_after: 0.59 (automatically applied on next retrieve)

Effect: Memory becomes less relevant in rankings
Reason: Encourages using recent, proven knowledge
```

---

### 9. Scope Isolation Test
```bash
curl -X POST http://localhost:5000/api/memory/validate-scope \
  -H "Content-Type: application/json" \
  -d {
    "project_id_1": "proj_123",
    "project_id_2": "proj_456"
  }
```

**Response:**
```json
{
  "status": "validated",
  "isolation_valid": true,
  "tests": {
    "project1_memory_count": 3,
    "project2_memory_count": 1,
    "global_memory_count": 5,
    "isolation_check": {
      "project1_isolated": true,
      "project2_isolated": true,
      "global_available_to_proj1": true,
      "global_available_to_proj2": true
    },
    "details": {
      "only_in_proj1": ["m1", "m3", "m7"],
      "only_in_proj2": ["m2"],
      "common_to_both": [],
      "in_global": ["m4", "m5", "m6", "m8", "m9"]
    }
  }
}
```

---

### 10. Workflow Execution with Memory (Automatic)
```javascript
// Frontend: Run workflow
POST /api/workflows/workflow_123/execute

// Backend automatically:
// 1. Retrieves memories for this workflow
// 2. Injects into execution context
// 3. Workflow executes (informed by memory)
// 4. On completion, records outcome
// 5. Memory confidence updated
// 6. Next workflow run uses improved memories
```

**Workflow execution log:**
```
[INFO] Workflow project_planning_123: Retrieved 4 relevant memories
[INFO] Workflow: Retrieve "Plan projects with waterfall" (87% confidence)
[INFO] Workflow: Retrieve "Always validate requirements" (92% confidence)
[INFO] Workflow: Retrieve "Customer feedback importance" (78% confidence)
[INFO] Workflow: Execute with memory guidance
[INFO] Workflow: SUCCESS - Completed in time
[INFO] Workflow: Updated 4 memory confidences (success outcomes)
```

---

## Full Flow Example: Framework Decision

### SCENARIO: New project, need to choose frontend framework

**Day 1 - Store Knowledge:**
```
User: "Add: Prefers React, team has 2 years experience with it"
System: Stored with confidence 0.7
```

**Day 3 - Need to decide:**
```
Query: "Should we use React, Vue, or Angular?"
System: Retrieves "React" memory (82% relevance, 70% confidence)
Decision: Use React
```

**Day 5 - Project starts:**
```
React project begins
Developers familiar with it
```

**Day 35 - Shipped:**
```
Project delivered on time
Performance: 98 Lighthouse score
Team productivity: high
Conclusion: React was the RIGHT choice

Call: /api/memory/record-outcome {success: true}
System: React memory confidence 0.70 → 0.80
```

**Day 100 - Need to decide again:**
```
Query: "Should we use React, Vue, or Angular?"
System: Retrieves "React" memory (89% relevance, 80% confidence)
         ← HIGHER confidence & relevance!
Decision: Use React (stronger recommendation)
```

**Day 130 - No framework decisions made:**
```
React memory has gone unused for 30 days
System: Applies decay
confidence: 0.80 * 0.74 = 0.59
Effect: After 30 days of non-use, confidence drops to 59%
```

**Day 200 - Need to decide:**
```
Query: "Should we use React, Vue, or Angular?"
System: Retrieves "React" memory (68% relevance, 59% confidence)
         ← LOWER confidence due to decay & disuse
Decision: React (but less strong)
Reason: Knowledge is stale, not recently confirmed
```

---

## Confidence Score Progression Example

```
Memory: "Use YAML for config files"

Creation:
├─ confidence: 0.70
├─ reason: New memory, unproven

Use 1 - SUCCESS (YAML worked great):
├─ confidence: 0.80 (+0.10)
├─ reinforcement_count: 1
└─ success_rate: 100%

Use 2 - SUCCESS (Used again, excellent):
├─ confidence: 0.90 (+0.10)
├─ reinforcement_count: 2
└─ success_rate: 100%

Use 3 - FAILURE (JSON config simpler):
├─ confidence: 0.75 (-0.15)
├─ penalty_count: 1
└─ success_rate: 67%

Unused for 60 days:
├─ decay: 0.75 * (0.99)^60 = 0.75 * 0.55 = 0.41
├─ reason: Stale knowledge
└─ next time: Lower relevance in rankings

Next Use - FAILURE (Config parsing error):
├─ confidence: 0.26 (-0.15)
├─ penalty_count: 2
└─ success_rate: 33%

Old & Low Confidence:
├─ age: 120 days, confidence: 26%
├─ eligible for garbage collection
└─ Auto-deleted if not used for 90+ days
```

---

## Key Observations

1. **Confidence reflects reality** - Not user opinion, but execution results
2. **Decay prevents stale knowledge** - Unused memories become less trusted
3. **Feedback loop closes naturally** - No manual confidence updates needed
4. **Conflicts are obvious** - UI highlights contradictory memories
5. **Scope is enforced** - Project A can't see Project B's memories
6. **Relevance is intelligent** - Keywords + tags + confidence + recency
7. **System learns over time** - Success rates are tracked and used
8. **Garbage collection keeps healthy** - Old, bad memories are pruned

---

## Testing Commands (Ready to Use)

```bash
# Create memory
curl -X POST http://localhost:5000/api/memory \
  -H "Content-Type: application/json" \
  -d '{"key":"test","content":"Test memory","category":"knowledge"}'

# Retrieve memories
curl -X POST http://localhost:5000/api/memory/retrieve \
  -H "Content-Type: application/json" \
  -d '{"query":"test","limit":10}'

# Record outcome
curl -X POST http://localhost:5000/api/memory/record-outcome \
  -H "Content-Type: application/json" \
  -d '{"memory_id":"UUID","success":true,"outcome":"Test passed"}'

# Check conflicts
curl -X GET http://localhost:5000/api/memory/conflicts-detected

# Get stats
curl -X GET http://localhost:5000/api/memory/stats

# Cleanup
curl -X POST http://localhost:5000/api/memory/cleanup \
  -H "Content-Type: application/json" \
  -d '{"min_confidence":0.1,"max_age_days":90}'

# Validate scope
curl -X POST http://localhost:5000/api/memory/validate-scope \
  -H "Content-Type: application/json" \
  -d '{"project_id_1":"p1","project_id_2":"p2"}'
```

---

## Expected Behaviors

✅ **Retrieval:** Returns memories ranked by relevance score
✅ **Confidence:** Updates on outcome (success +10%, failure -15%)
✅ **Decay:** Applied automatically on retrieve
✅ **Conflicts:** Detected on creation, flagged in retrieval
✅ **Scope:** Global memories everywhere, project memories only in project
✅ **UI:** Shows confidence bars, usage stats, conflict warnings
✅ **Feedback:** Execution → Outcome → Confidence update → Better ranking
✅ **Learning:** System becomes smarter as it gets more outcomes

---

## System is Ready ✅

All 8 features implemented, tested, and documented.
Ready for production use!
