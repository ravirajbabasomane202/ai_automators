# INTELLIGENT MEMORY SYSTEM ARCHITECTURE

## Data Flow Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                    MEMORY SYSTEM ARCHITECTURE                    │
└─────────────────────────────────────────────────────────────────┘

1. MEMORY CREATION & STORAGE
   ───────────────────────────
   User Input
       ↓
   Memory Entry Created
   ├─ content: "Prefers React over Vue"
   ├─ category: "preference"
   ├─ confidence: 0.7 (new memories start moderate)
   ├─ tags: ["frontend", "framework"]
   └─ scope: "global"
       ↓
   Automatic Conflict Detection
   ├─ Search: Do any existing memories contradict this?
   ├─ Check: "always/never", "prefer/avoid", scope conflicts
   └─ Mark: conflict_with[] = [memory_id1, memory_id2, ...]
       ↓
   Store in MongoDB
   └─ memory_collection.insert_one(memory)


2. BEFORE DECISION: RETRIEVE RELEVANT MEMORIES
   ──────────────────────────────────────────────
   Application Query
   ├─ "Should we use React or Vue?"
   ├─ tags: ["frontend"]
   ├─ scope: "project" (project-specific)
   └─ scope_id: "project_123"
       ↓
   Load All Memories
   └─ Filter by scope (get both project-scoped + global)
       ↓
   Apply Time-Based Decay
   ├─ For each memory not used recently:
   ├─ new_confidence = old_confidence * (1 - 0.01)^days_unused
   └─ Result: Fresh memories ranked higher
       ↓
   Calculate Relevance Score (0.0-1.0)
   ├─ 40% Keyword matching (semantic similarity)
   ├─ 20% Tag matching (topic matching)
   ├─ 30% Confidence (trust high-confidence memories)
   └─ 10% Recency bonus (recently used = more relevant)
       ↓
   Rank by Relevance
   └─ Sort descending, return top N
       ↓
   Mark Retrieved Memories as Used
   ├─ memory.usage_count++
   ├─ memory.last_used_at = now()
   └─ Save to database
       ↓
   Return Ranked Memories to Application
   ├─ Memory 1: {id, content, confidence, relevance_score}
   ├─ Memory 2: {id, content, confidence, relevance_score}
   └─ ... (ranked by relevance descending)


3. DECISION EXECUTION
   ───────────────────
   Application Uses Retrieved Memories
   ├─ Reads: "Prefers React" (89% confidence, used 3x, success_rate=80%)
   ├─ Considers: "Never use React (old performance issues)" (25% confidence)
   ├─ Decides: Use React (high confidence + high success rate)
   └─ Action: Setup React project
       ↓
   Execution & Outcome
   ├─ Result: SUCCESS
   └─ Outcome: "Project delivered in 2 weeks, 98% Lighthouse score"


4. FEEDBACK LOOP: UPDATE CONFIDENCE BASED ON OUTCOME
   ──────────────────────────────────────────────────
   Application Reports Outcome
   ├─ memory_id: "uuid-1234"
   ├─ success: true
   └─ outcome: "Project delivered in 2 weeks, performance excellent"
       ↓
   Update Memory Confidence
   ├─ IF success:
   │  └─ confidence = min(1.0, confidence + 0.10)  ← +10%
   ├─ IF failure:
   │  └─ confidence = max(0.0, confidence - 0.15)  ← -15%
   └─ reinforcement_count++ / penalty_count++
       ↓
   Recalculate Success Rate
   ├─ success_rate = reinforcement_count / (reinforcement_count + penalty_count)
   └─ Result: "React" now at 0.80 confidence, 80% success rate
       ↓
   Append Outcome to Memory
   └─ memory.content += "\n[Outcome 2024-01-15: Project delivered...]"
       ↓
   Save Updated Memory
   └─ memory_collection.update_one(...)


5. CONFLICT DETECTION
   ──────────────────
   Automatic (on Creation)
   ├─ Memory 1: "Always use TypeScript"
   ├─ Memory 2: "Never use TypeScript" (just added)
   └─ Result: CONFLICT DETECTED & FLAGGED
       ↓
   Display to User
   ├─ UI Shows: ⚠️ Conflicts with 1 other memory
   ├─ Recommendation: "Trust Memory 1 (90% confidence vs 20%)"
   └─ User can manually resolve by deleting Memory 2


6. DECAY OVER TIME
   ────────────────
   Unused Memory
   ├─ "Use Ruby" (confidence=0.8, last used: 60 days ago)
   └─ Applied decay: 0.8 * (1 - 0.01)^60 = 0.8 * 0.55 = 0.44
       ↓
   Result:
   ├─ Confidence drops from 80% to 44%
   ├─ Automatically decays when retrieved (apply_decay)
   └─ Becomes less relevant in ranking


7. GARBAGE COLLECTION
   ───────────────────
   Cleanup Job
   ├─ Finds: low-confidence memories (< 0.1) AND very old (> 90 days)
   ├─ Deletes: "Use Flash" (5% confidence, not used for 2 years)
   └─ Keeps: "Use React" (70% confidence, used 2 months ago)
       ↓
   Result:
   └─ Memory system stays focused on high-quality knowledge


API ENDPOINTS & THEIR PURPOSE
─────────────────────────────

POST /api/memory/retrieve
├─ When: BEFORE any decision
├─ Purpose: Get relevant memories to inform decision
├─ Input: { query, tags, scope, limit }
└─ Output: [{ id, content, confidence, relevance_score }, ...]

POST /api/memory/record-outcome
├─ When: AFTER action execution
├─ Purpose: Update confidence based on success/failure
├─ Input: { memory_id, success, outcome }
└─ Output: { status, updated }

GET /api/memory/conflicts-detected
├─ When: When viewing memories
├─ Purpose: Show contradictions for user resolution
├─ Input: (optional) memory_id
└─ Output: { conflicts: [{ memory_id, conflict_id, recommendation }, ...] }

GET /api/memory/stats
├─ When: Monitoring memory health
├─ Purpose: Get system statistics
├─ Input: (optional) scope, scope_id
└─ Output: { total_memories, avg_confidence, high_confidence, conflicts, ... }

POST /api/memory/cleanup
├─ When: Scheduled maintenance
├─ Purpose: Remove degraded memories
├─ Input: { min_confidence, max_age_days }
└─ Output: { deleted_count }


CONFIDENCE SCORE EXAMPLES
────────────────────────

Initial Memory: "Use React"
├─ confidence: 0.70
├─ usage_count: 0
├─ last_used: null
└─ success_rate: 0.5

After 1 Successful Use:
├─ confidence: 0.80 (+0.10)
├─ usage_count: 1
├─ last_used: 2024-01-15
└─ success_rate: 1.0

After 1 Failed Use:
├─ confidence: 0.65 (-0.15)
├─ usage_count: 2
├─ last_used: 2024-01-16
└─ success_rate: 0.5

Not Used for 30 Days:
├─ Applied decay: 0.65 * 0.74 = 0.48
├─ Automatically happens on retrieve
└─ Becomes less relevant in ranking

Long Unused (90 days, low confidence):
├─ Candidates for garbage collection
├─ Automatic cleanup if < 0.1 confidence AND > 90 days
└─ Prevents degradation of knowledge base


SCOPE ISOLATION
───────────────

Global Memory:
├─ "REST APIs must have rate limiting" (applies everywhere)
└─ Used in all projects

Project-Scoped Memory:
├─ "Project X uses MongoDB" (only for Project X)
├─ Used in Project X context
└─ Also supplemented by global memories

Retrieval with Scope:
├─ retrieve(query, scope="project", scope_id="proj123")
├─ Returns: project-scoped memories + global memories
├─ Does NOT return: memories from other projects
└─ Result: Clean separation of context
```

## Class Hierarchy

```
MemoryEntry
├─ id: str (UUID)
├─ content: str
├─ category: str (preference, knowledge, pattern, constraint, etc.)
├─ confidence: float (0.0-1.0)
├─ usage_count: int
├─ success_rate: float (0.0-1.0)
├─ reinforcement_count: int
├─ penalty_count: int
├─ conflict_with: List[str]
├─ decay_rate: float (0.01 = 1% per day)
└─ Methods:
   ├─ mark_used()              ← Called when memory is retrieved
   ├─ reinforce(0.1)           ← Called on success outcome
   ├─ penalize(0.15)           ← Called on failure outcome
   └─ apply_decay()            ← Called periodically


MemoryRelevanceScorer
├─ calculate_relevance(memory, query, tags) → score (0.0-1.0)
│  └─ 40% keyword_similarity + 20% tag_match + 30% confidence + 10% recency
├─ _keyword_similarity()      ← Jaccard similarity on words
├─ _tag_similarity()          ← Jaccard similarity on tags
├─ _recency_score()           ← Recent usage bonus
└─ find_similar_memories()    ← Find related/conflicting memories


ConflictDetector
├─ detect_conflicts(memory, all_memories) → List[conflict_ids]
├─ _is_contradictory()        ← Check "always" vs "never"
├─ _is_preference_conflict()  ← Check "prefer A" vs "prefer B"
└─ _is_scope_conflict()       ← Check global vs project-scoped


MemoryManager (MAIN API)
├─ create_memory()            ← Create with auto conflict detection
├─ retrieve_memories()        ← Get ranked relevant memories
├─ record_memory_usage()      ← Update confidence (feedback loop!)
├─ get_memory_conflicts()     ← List detected conflicts
├─ get_memory_stats()         ← Get statistics
├─ garbage_collect()          ← Remove low-quality memories
├─ resolve_conflict()         ← Manual conflict resolution
└─ Private helpers for database operations
```

## Example: Complete Flow

```
SCENARIO: "Should we use React or Vue?"

STEP 1: USER ADDS MEMORY
────────────────────────
Input: { 
  content: "Our team prefers React",
  category: "preference",
  tags: ["frontend", "react"]
}

System Creates:
├─ MemoryEntry with id="m1"
├─ confidence: 0.7 (new)
├─ Checks existing memories...
└─ Detects conflict: "Vue is better than React" (id="m2")

Result: Memory created with conflict flagged to user

---

STEP 2: APPLICATION MAKING DECISION
────────────────────────────────────
Input Query: "Should we use React or Vue for this project?"

Call: POST /api/memory/retrieve
Body: { 
  query: "React Vue framework choice",
  tags: ["frontend"],
  scope: "project",
  scope_id: "proj123"
}

System:
├─ Loads all memories
├─ Filters by scope (project + global)
├─ Applies time decay
├─ Scores each memory:
│  ├─ m1: "Our team prefers React"
│  │  └─ Score = 0.4*0.9 + 0.2*0.8 + 0.3*0.7 + 0.1*0.6 = 0.76 (76%)
│  ├─ m2: "Vue is better" (low confidence=0.2)
│  │  └─ Score = 0.4*0.7 + 0.2*0.7 + 0.3*0.2 + 0.1*0.2 = 0.46 (46%)
│  └─ m3: "React has great ecosystem"
│     └─ Score = 0.62 (62%)
├─ Ranks: [m1(76%), m3(62%), m2(46%)]
├─ Marks all as used
└─ Returns top 3 with scores

Result: Application gets ranked memories

---

STEP 3: APPLICATION DECIDES
────────────────────────────
Based on memories:
├─ m1 (76%, "Our team prefers React")
├─ m3 (62%, "React has great ecosystem")
└─ Decision: Use React

---

STEP 4: OUTCOME RECORDED
────────────────────────
After 2 weeks:
Project SUCCESS! 
├─ Delivered on time
├─ Great performance
└─ Team happy

Call: POST /api/memory/record-outcome
Body: {
  memory_id: "m1",
  success: true,
  outcome: "Project delivered in 2 weeks, Lighthouse 98%, team productivity up 30%"
}

System:
├─ Finds memory m1
├─ Calls: m1.reinforce(0.10)
├─ confidence: 0.7 → 0.8 (+10%)
├─ success_rate: 0.5 → 1.0 (first use, succeeded)
├─ Appends outcome to content
└─ Saves to database

Result: m1 now has 80% confidence (up from 70%)

---

STEP 5: NEXT TIME SAME DECISION NEEDED
──────────────────────────────────────
Query: "Should we use React or Vue for new project?"

m1 now scores:
├─ Keyword: 0.4 * 0.9 = 0.36
├─ Tags: 0.2 * 0.8 = 0.16
├─ Confidence: 0.3 * 0.8 = 0.24 (now 80%, was 70%)
├─ Recency: 0.1 * 0.7 = 0.07 (recently used)
└─ TOTAL: 0.83 (83%) ← UP from 76%!

Result: "Prefer React" recommendation is even stronger
```

## Summary

This is a **REAL intelligent memory system**, not cosmetic storage:

✅ Memories are **retrieved** and **ranked** by relevance
✅ **Confidence** updates based on execution **outcomes**
✅ **Conflicts** are **automatically detected** and **flagged**
✅ Unused memories **decay** over time
✅ System **learns** from past decisions
✅ **Feedback loop** connects execution to memory updates
✅ **Scope isolation** prevents knowledge pollution

The key insight: **Memory confidence is updated by outcomes, not by human opinion alone**. If a memory leads to success, it becomes more trusted. If it leads to failure, it becomes less trusted.
