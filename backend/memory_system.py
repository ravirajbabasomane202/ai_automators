"""
INTELLIGENT MEMORY SYSTEM v2 - Real Agent Memory
Replaces cosmetic notes with confidence-tracked, conflict-detecting, 
feedback-loop-driven memory that ACTUALLY gets USED in decision-making.

Key differences from v1:
- Memory is retrieved and INJECTED into planning decisions
- Confidence is 0.0-1.0 and updates based on execution outcomes
- Automatic conflict detection flags contradictory memories
- Unused memories decay over time (prevents stale data)
- Usage feedback loop: execution outcome → confidence update
- Scope isolation: project/workflow specific memories don't pollute global knowledge
"""

from enum import Enum
from datetime import datetime, timedelta
from typing import Dict, List, Tuple, Optional, Any, Set
from dataclasses import dataclass, field
import json
import math
from collections import defaultdict
from difflib import SequenceMatcher
import logging
import uuid

logger = logging.getLogger(__name__)


class MemoryScope(Enum):
    """Memory scope determines applicability"""
    GLOBAL = "global"          # Applies everywhere (e.g., "Python uses indentation")
    PROJECT = "project"        # Project-specific (e.g., "Project X uses Vue")
    WORKFLOW = "workflow"      # Workflow-specific (e.g., "This workflow handles errors with retry")
    SESSION = "session"        # Temporary for current session


class MemoryCategory(Enum):
    """Memory categories for semantic organization"""
    PREFERENCE = "preference"          # "Prefers React over Vue"
    KNOWLEDGE = "knowledge"            # "Flask uses Jinja2 templates"
    PATTERN = "pattern"                # "When doing X, Y usually follows"
    CONSTRAINT = "constraint"          # "API has 100 req/min rate limit"
    DECISION = "decision"              # "Chose A over B because..."
    WORKFLOW = "workflow"              # "Workflow best practice: always validate"
    HISTORY = "history"                # "Last user tried X and failed because Y"
    CONFLICT = "conflict"              # "Contradicts memory Z"


@dataclass
class MemoryEntry:
    """Single memory with COMPLETE lifecycle tracking"""
    id: str
    content: str
    category: str
    scope: str = MemoryScope.GLOBAL.value
    
    # CONFIDENCE TRACKING: 0.0 = completely wrong, 1.0 = absolute certainty
    confidence: float = 0.7  # New memories start at moderate confidence
    
    # USAGE TRACKING: determines relevance scoring
    usage_count: int = 0
    last_used_at: Optional[datetime] = None
    
    # REINFORCEMENT TRACKING: success/failure from past usage
    reinforcement_count: int = 0  # Times it led to success (+10% confidence each)
    penalty_count: int = 0        # Times it led to failure (-15% confidence each)
    success_rate: float = 0.0      # (reinforcement_count / (reinforcement_count + penalty_count))
    
    # METADATA
    tags: List[str] = None
    created_at: datetime = None
    last_updated: Optional[datetime] = None
    decay_rate: float = 0.01  # % confidence lost per day unused
    
    # CONFLICT TRACKING: automatic detection of contradictions
    conflict_with: List[str] = None  # IDs of conflicting memories
    related_memory_ids: List[str] = None  # IDs of related memories
    scope_id: Optional[str] = None  # project_id or workflow_id if scoped

    def __post_init__(self):
        if self.tags is None:
            self.tags = []
        if self.created_at is None:
            self.created_at = datetime.now()
        if self.last_updated is None:
            self.last_updated = datetime.now()
        if self.conflict_with is None:
            self.conflict_with = []
        if self.related_memory_ids is None:
            self.related_memory_ids = []

    def to_dict(self):
        """Serialize to dict for MongoDB storage"""
        return {
            'id': self.id,
            'content': self.content,
            'category': self.category,
            'scope': self.scope,
            'confidence': round(self.confidence, 3),
            'usage_count': self.usage_count,
            'last_used_at': self.last_used_at.isoformat() if self.last_used_at else None,
            'reinforcement_count': self.reinforcement_count,
            'penalty_count': self.penalty_count,
            'success_rate': round(self.success_rate, 3),
            'tags': self.tags,
            'created_at': self.created_at.isoformat(),
            'last_updated': self.last_updated.isoformat() if self.last_updated else None,
            'decay_rate': self.decay_rate,
            'conflict_with': self.conflict_with,
            'related_memory_ids': self.related_memory_ids,
            'scope_id': self.scope_id
        }

    def apply_decay(self):
        """Apply time-based confidence decay for unused memories"""
        if self.last_used_at is None:
            days_unused = (datetime.now() - self.created_at).days
        else:
            days_unused = (datetime.now() - self.last_used_at).days
        
        # Exponential decay: confidence *= (1 - decay_rate) ^ days
        decay_factor = (1.0 - self.decay_rate) ** days_unused
        self.confidence = max(0.0, self.confidence * decay_factor)
        self.last_updated = datetime.now()

    def mark_used(self):
        """Record that this memory was successfully used"""
        self.usage_count += 1
        self.last_used_at = datetime.now()
        self.last_updated = datetime.now()

    def reinforce(self, amount: float = 0.10):
        """INCREASE confidence when memory proves correct (success outcome)"""
        self.confidence = min(1.0, self.confidence + amount)
        self.reinforcement_count += 1
        self._update_success_rate()
        self.last_updated = datetime.now()
        logger.info(f"Memory {self.id} reinforced: conf={self.confidence:.2f}, "
                   f"success_rate={self.success_rate:.1%}")

    def penalize(self, amount: float = 0.15):
        """DECREASE confidence when memory proves wrong (failure outcome)"""
        self.confidence = max(0.0, self.confidence - amount)
        self.penalty_count += 1
        self._update_success_rate()
        self.last_updated = datetime.now()
        logger.info(f"Memory {self.id} penalized: conf={self.confidence:.2f}, "
                   f"success_rate={self.success_rate:.1%}")

    def _update_success_rate(self):
        """Recalculate success rate from reinforcement/penalty counts"""
        total = self.reinforcement_count + self.penalty_count
        if total > 0:
            self.success_rate = self.reinforcement_count / total
        else:
            self.success_rate = 0.5  # Default 50% for new memories


class MemoryRelevanceScorer:
    """MULTI-FACTOR RELEVANCE SCORING for memory retrieval"""

    @staticmethod
    def calculate_relevance(memory: MemoryEntry, query: str,
                          context_tags: Optional[List[str]] = None) -> float:
        """
        Calculate how relevant a memory is to a given query/context
        Score from 0.0 (irrelevant) to 1.0 (perfect match)
        
        FACTORS (weighted):
        - 40% Keyword matching (semantic similarity)
        - 20% Tag matching (semantic tagging)
        - 30% Confidence (how much we trust this memory)
        - 10% Recency bonus (recently used memories are more relevant)
        """
        factors = []
        
        # FACTOR 1: Keyword/semantic matching (40%)
        keyword_score = MemoryRelevanceScorer._keyword_similarity(memory.content, query)
        factors.append(keyword_score * 0.40)
        
        # FACTOR 2: Tag matching (20%)
        tag_score = MemoryRelevanceScorer._tag_similarity(memory.tags, context_tags or [])
        factors.append(tag_score * 0.20)
        
        # FACTOR 3: Confidence weighting (30%)
        # High-confidence memories are MORE relevant
        factors.append(memory.confidence * 0.30)
        
        # FACTOR 4: Recency bonus (10%)
        # Recently used memories are more contextually relevant
        recency_score = MemoryRelevanceScorer._recency_score(memory.last_used_at, memory.usage_count)
        factors.append(recency_score * 0.10)
        
        total_score = sum(factors)
        return min(1.0, max(0.0, total_score))

    @staticmethod
    def _keyword_similarity(content: str, query: str) -> float:
        """Jaccard similarity on keywords"""
        content_words = set(w.lower() for w in content.split() if len(w) > 2)
        query_words = set(w.lower() for w in query.split() if len(w) > 2)
        
        if not (content_words or query_words):
            return 0.0
        
        intersection = len(content_words & query_words)
        union = len(content_words | query_words)
        
        if union == 0:
            return 0.0
        
        return intersection / union

    @staticmethod
    def _tag_similarity(memory_tags: List[str], context_tags: List[str]) -> float:
        """Jaccard similarity on tags"""
        if not memory_tags or not context_tags:
            return 0.0 if context_tags else 0.2  # Small bonus if no filtering
        
        mem_set = set(t.lower() for t in memory_tags)
        ctx_set = set(t.lower() for t in context_tags)
        
        intersection = len(mem_set & ctx_set)
        union = len(mem_set | ctx_set)
        
        if union == 0:
            return 0.0
        
        return intersection / union

    @staticmethod
    def _recency_score(last_used: Optional[datetime], usage_count: int) -> float:
        """Recency + frequency bonus"""
        if last_used is None:
            # Never used: small bonus for high usage count
            return min(0.3, usage_count * 0.02)
        
        days_ago = (datetime.now() - last_used).days
        # Decay over 30 days: 1.0 at day 0, 0.0 at day 30
        recency = max(0.0, 1.0 - (days_ago / 30.0))
        
        # Usage frequency bonus (capped at 0.2)
        frequency = min(0.2, usage_count * 0.01)
        
        return min(1.0, recency + frequency)

    @staticmethod
    def find_similar_memories(memory: MemoryEntry, all_memories: List[MemoryEntry],
                            similarity_threshold: float = 0.6) -> List[Tuple[MemoryEntry, float]]:
        """Find related/conflicting memories"""
        similar = []
        memory_words = set(w.lower() for w in memory.content.split() if len(w) > 2)
        
        for other in all_memories:
            if other.id == memory.id:
                continue
            
            other_words = set(w.lower() for w in other.content.split() if len(w) > 2)
            
            if not (memory_words | other_words):
                similarity = 0.0
            else:
                intersection = len(memory_words & other_words)
                union = len(memory_words | other_words)
                similarity = intersection / union if union > 0 else 0.0
            
            if similarity >= similarity_threshold:
                similar.append((other, similarity))
        
        return sorted(similar, key=lambda x: x[1], reverse=True)


class ConflictDetector:
    """AUTOMATIC CONFLICT DETECTION - flags contradictory memories"""

    @staticmethod
    def detect_conflicts(memory: MemoryEntry, all_memories: List[MemoryEntry]) -> List[str]:
        """
        Find memories that contradict the given memory
        
        Detects:
        - Direct contradictions ("always" vs "never")
        - Preference conflicts ("prefers A" vs "prefers B")
        - Scope conflicts (global contradicts project-specific)
        """
        conflicts = []
        memory_lower = memory.content.lower()
        
        for other in all_memories:
            if other.id == memory.id:
                continue
            
            # Check for direct contradiction
            if ConflictDetector._is_contradictory(memory_lower, other.content.lower()):
                conflicts.append(other.id)
            
            # Check for preference conflict (same topic, different preference)
            elif ConflictDetector._is_preference_conflict(memory, other):
                conflicts.append(other.id)
            
            # Check for scope conflict (global vs project-specific on same topic)
            elif ConflictDetector._is_scope_conflict(memory, other):
                conflicts.append(other.id)
        
        return conflicts

    @staticmethod
    def _is_contradictory(content1: str, content2: str) -> bool:
        """Check if two memory contents directly contradict"""
        contradiction_pairs = [
            ('always', 'never'),
            ('must', 'never must'),
            ('required', 'optional'),
            ('prefer', 'avoid'),
            ('use', 'dont use'),
            ('yes', 'no'),
            ('should', 'must not'),
        ]
        
        for pos, neg in contradiction_pairs:
            if pos in content1 and neg in content2:
                return True
            if neg in content1 and pos in content2:
                return True
        
        return False

    @staticmethod
    def _is_preference_conflict(memory1: MemoryEntry, memory2: MemoryEntry) -> bool:
        """Check if two preferences contradict"""
        if (memory1.category != MemoryCategory.PREFERENCE.value or
            memory2.category != MemoryCategory.PREFERENCE.value):
            return False
        
        # Same topic but different preference
        similarity = SequenceMatcher(None, memory1.content.lower(), memory2.content.lower()).ratio()
        # High textual similarity (>0.5) but different conclusion = conflict
        return similarity > 0.5 and memory1.content != memory2.content

    @staticmethod
    def _is_scope_conflict(memory1: MemoryEntry, memory2: MemoryEntry) -> bool:
        """Check if scope creates conflict (different scope, same topic)"""
        if memory1.scope == memory2.scope:
            return False
        
        similarity = SequenceMatcher(None, memory1.content.lower(), memory2.content.lower()).ratio()
        
        # Very similar content in different scopes = potential conflict
        if similarity > 0.6:
            # Global memory contradicts project-specific memory
            if (memory1.scope == MemoryScope.GLOBAL.value and
                memory2.scope == MemoryScope.PROJECT.value):
                return True
            if (memory2.scope == MemoryScope.GLOBAL.value and
                memory1.scope == MemoryScope.PROJECT.value):
                return True
        
        return False


class MemoryManager:
    """MAIN INTELLIGENCE INTERFACE - retrieves and manages memory"""

    def __init__(self, mongo_db):
        """Initialize with MongoDB database"""
        self.db = mongo_db
        self.memory_collection = mongo_db.memory
        self.scorer = MemoryRelevanceScorer()

    def create_memory(self, content: str, category: str,
                     scope: str = MemoryScope.GLOBAL.value,
                     tags: Optional[List[str]] = None,
                     scope_id: Optional[str] = None,
                     confidence: float = 0.7) -> Dict:
        """
        Create a new memory with AUTOMATIC CONFLICT DETECTION
        
        This is where NEW knowledge enters the system. The system automatically
        detects contradictions with existing memories.
        """
        memory_id = str(uuid.uuid4())
        
        memory = MemoryEntry(
            id=memory_id,
            content=content,
            category=category,
            scope=scope,
            tags=tags or [],
            scope_id=scope_id,
            confidence=confidence
        )
        
        # AUTOMATIC CONFLICT DETECTION
        all_memories = self._load_all_memories()
        conflicts = ConflictDetector.detect_conflicts(memory, all_memories)
        memory.conflict_with = conflicts
        
        # Find related memories
        similar = self.scorer.find_similar_memories(memory, all_memories, 0.5)
        memory.related_memory_ids = [m.id for m, _ in similar[:5]]
        
        # Persist to database
        self.memory_collection.insert_one(memory.to_dict())
        
        if conflicts:
            logger.warning(f"Memory {memory_id} has {len(conflicts)} conflicts detected")
        
        return memory.to_dict()

    def retrieve_memories(self, query: str,
                         scope: Optional[str] = None,
                         scope_id: Optional[str] = None,
                         context_tags: Optional[List[str]] = None,
                         min_confidence: float = 0.3,
                         top_k: int = 10) -> List[Tuple[Dict, float]]:
        """
        RETRIEVE RELEVANT MEMORIES FOR DECISION-MAKING
        
        This is how memory gets USED. Before making any decision:
        1. Call this with query about the decision
        2. Get back ranked list of relevant memories
        3. Inject these into decision-making process
        4. After decision completes, call record_memory_usage to update confidence
        
        Returns:
            List of (memory_dict, relevance_score) tuples, highest relevance first
        """
        # Load all memories and apply decay
        all_memories = self._load_all_memories()
        
        for memory in all_memories:
            memory.apply_decay()
        
        # Filter by scope if specified
        if scope:
            all_memories = [m for m in all_memories if m.scope == scope]
        
        if scope_id:
            # Include both project-scoped AND global memories
            all_memories = [m for m in all_memories
                          if m.scope_id == scope_id or m.scope == MemoryScope.GLOBAL.value]
        
        # Filter by minimum confidence
        all_memories = [m for m in all_memories if m.confidence >= min_confidence]
        
        # SCORE AND RANK by relevance
        scored = []
        for memory in all_memories:
            relevance = self.scorer.calculate_relevance(memory, query, context_tags)
            scored.append((memory, relevance))
        
        # Sort by relevance (highest first)
        scored.sort(key=lambda x: x[1], reverse=True)
        
        # Mark these memories as used
        for memory, _ in scored[:top_k]:
            memory.mark_used()
            self._save_memory(memory)
        
        # Return as dicts with relevance scores
        return [(m.to_dict(), score) for m, score in scored[:top_k]]

    def record_memory_usage(self, memory_id: str, success: bool,
                           outcome: Optional[str] = None) -> bool:
        """
        FEEDBACK LOOP: Update memory confidence based on execution outcome
        
        This CLOSES THE LOOP:
        1. Memory was retrieved and used in decision
        2. Decision was executed
        3. Outcome was success or failure
        4. Now update memory confidence accordingly
        
        Args:
            memory_id: ID of memory that was used
            success: Whether decision based on this memory succeeded
            outcome: Optional description of what happened
        
        Returns:
            True if updated, False if not found
        """
        memory = self._get_memory(memory_id)
        if not memory:
            logger.warning(f"Memory {memory_id} not found for outcome recording")
            return False
        
        # UPDATE CONFIDENCE based on outcome
        old_confidence = memory.confidence
        if success:
            memory.reinforce(0.10)  # +10% on success
            logger.info(
                f"💚 Memory {memory_id}: REINFORCED (success) → confidence {old_confidence:.2%} → {memory.confidence:.2%} "
                f"(+{memory.confidence - old_confidence:.2%})"
            )
        else:
            memory.penalize(0.15)   # -15% on failure
            logger.warning(
                f"💔 Memory {memory_id}: PENALIZED (failure) → confidence {old_confidence:.2%} → {memory.confidence:.2%} "
                f"({memory.confidence - old_confidence:+.2%})"
            )
        
        # Mark as used
        memory.mark_used()
        
        # Append outcome to memory content
        if outcome:
            timestamp = datetime.now().strftime("%Y-%m-%d %H:%M")
            memory.content += f"\n[Outcome {timestamp}: {outcome}]"
        
        # Persist update
        self._save_memory(memory)
        
        return True

    def get_memory_conflicts(self, memory_id: Optional[str] = None) -> List[Dict]:
        """Get list of conflicting memories"""
        all_memories = self._load_all_memories()
        conflicts = []
        
        memories_to_check = [self._get_memory(memory_id)] if memory_id else all_memories
        
        for memory in memories_to_check:
            if not memory or not memory.conflict_with:
                continue
            
            for conflict_id in memory.conflict_with:
                conflicting = self._get_memory(conflict_id)
                if not conflicting:
                    continue
                
                # Recommend which to trust based on confidence
                if memory.confidence > conflicting.confidence:
                    recommendation = f"Prefer {memory.id} ({memory.confidence:.1%} vs {conflicting.confidence:.1%})"
                elif conflicting.confidence > memory.confidence:
                    recommendation = f"Prefer {conflict_id} ({conflicting.confidence:.1%} vs {memory.confidence:.1%})"
                else:
                    recommendation = "Manual resolution needed (equal confidence)"
                
                conflicts.append({
                    'memory_id': memory.id,
                    'memory_content': memory.content[:80],
                    'conflict_id': conflict_id,
                    'conflict_content': conflicting.content[:80],
                    'memory_confidence': round(memory.confidence, 3),
                    'conflict_confidence': round(conflicting.confidence, 3),
                    'memory_usage': memory.usage_count,
                    'conflict_usage': conflicting.usage_count,
                    'recommendation': recommendation
                })
        
        return conflicts

    def get_memory_stats(self, scope: Optional[str] = None,
                        scope_id: Optional[str] = None) -> Dict[str, Any]:
        """Get memory system statistics"""
        all_memories = self._load_all_memories()
        
        if scope:
            all_memories = [m for m in all_memories if m.scope == scope]
        
        if scope_id:
            all_memories = [m for m in all_memories 
                           if m.scope_id == scope_id or m.scope == MemoryScope.GLOBAL.value]
        
        if not all_memories:
            return {
                'total_memories': 0,
                'by_category': {},
                'by_scope': {},
                'avg_confidence': 0.0,
                'total_usage': 0,
                'conflicts': 0,
                'high_confidence': 0,
                'low_confidence': 0
            }
        
        # Calculate stats
        by_category = defaultdict(int)
        by_scope = defaultdict(int)
        total_conflicts = 0
        high_conf = 0
        low_conf = 0
        
        for m in all_memories:
            by_category[m.category] += 1
            by_scope[m.scope] += 1
            total_conflicts += len(m.conflict_with)
            if m.confidence > 0.8:
                high_conf += 1
            elif m.confidence < 0.4:
                low_conf += 1
        
        avg_confidence = sum(m.confidence for m in all_memories) / len(all_memories)
        total_usage = sum(m.usage_count for m in all_memories)
        
        return {
            'total_memories': len(all_memories),
            'by_category': dict(by_category),
            'by_scope': dict(by_scope),
            'avg_confidence': round(avg_confidence, 3),
            'total_usage': total_usage,
            'conflicts': total_conflicts,
            'high_confidence': high_conf,
            'low_confidence': low_conf
        }

    def garbage_collect(self, min_confidence: float = 0.1,
                       max_age_days: int = 90) -> int:
        """
        CLEANUP: Remove low-quality and very old memories
        
        Deletes:
        - Memories with confidence < min_confidence AND older than max_age_days
        - Memories with confidence < 0.01 (garbage)
        """
        all_memories = self._load_all_memories()
        deleted_count = 0
        
        cutoff_date = datetime.now() - timedelta(days=max_age_days)
        
        for memory in all_memories:
            age_days = (datetime.now() - memory.created_at).days
            
            should_delete = (
                (memory.confidence < min_confidence and age_days > max_age_days) or
                memory.confidence < 0.01
            )
            
            if should_delete:
                self.memory_collection.delete_one({'id': memory.id})
                deleted_count += 1
                logger.info(f"Garbage collected: {memory.id} (conf={memory.confidence:.2f})")
        
        return deleted_count

    def resolve_conflict(self, memory_id1: str, memory_id2: str, winner_id: str):
        """Resolve a conflict by marking one memory as trusted"""
        loser_id = memory_id2 if winner_id == memory_id1 else memory_id1
        
        winner = self._get_memory(winner_id)
        loser = self._get_memory(loser_id)
        
        if winner and loser:
            winner.reinforce(0.15)  # Extra boost for conflict resolution
            loser.penalize(0.20)     # Extra penalty
            
            self._save_memory(winner)
            self._save_memory(loser)
            
            logger.info(f"Resolved conflict: {winner_id} wins over {loser_id}")

    # ===== PRIVATE HELPERS =====

    def _load_all_memories(self) -> List[MemoryEntry]:
        """Load all memories from database"""
        try:
            docs = list(self.memory_collection.find({}))
            return [self._dict_to_memory(doc) for doc in docs]
        except Exception as e:
            logger.error(f"Error loading memories: {e}")
            return []

    def _get_memory(self, memory_id: str) -> Optional[MemoryEntry]:
        """Get single memory by ID"""
        try:
            doc = self.memory_collection.find_one({'id': memory_id})
            return self._dict_to_memory(doc) if doc else None
        except Exception as e:
            logger.error(f"Error getting memory {memory_id}: {e}")
            return None

    def _save_memory(self, memory: MemoryEntry):
        """Persist memory to database"""
        try:
            self.memory_collection.update_one(
                {'id': memory.id},
                {'$set': memory.to_dict()},
                upsert=True
            )
        except Exception as e:
            logger.error(f"Error saving memory {memory.id}: {e}")

    @staticmethod
    def _dict_to_memory(doc: Dict) -> MemoryEntry:
        """Convert MongoDB document to MemoryEntry"""
        if not doc:
            return None
        
        memory = MemoryEntry(
            id=doc.get('id', ''),
            content=doc.get('content', ''),
            category=doc.get('category', MemoryCategory.KNOWLEDGE.value),
            scope=doc.get('scope', MemoryScope.GLOBAL.value),
            tags=doc.get('tags', []),
            scope_id=doc.get('scope_id'),
            conflict_with=doc.get('conflict_with', []),
            related_memory_ids=doc.get('related_memory_ids', [])
        )
        
        memory.confidence = doc.get('confidence') or 0.7
        memory.usage_count = doc.get('usage_count') or 0
        memory.reinforcement_count = doc.get('reinforcement_count') or 0
        memory.penalty_count = doc.get('penalty_count') or 0
        memory.success_rate = doc.get('success_rate') or 0.5
        memory.decay_rate = doc.get('decay_rate') or 0.01
        
        if doc.get('created_at'):
            if isinstance(doc['created_at'], str):
                memory.created_at = datetime.fromisoformat(doc['created_at'])
            else:
                memory.created_at = doc['created_at']
        
        if doc.get('last_used_at'):
            if isinstance(doc['last_used_at'], str):
                memory.last_used_at = datetime.fromisoformat(doc['last_used_at'])
            else:
                memory.last_used_at = doc['last_used_at']
        
        return memory
