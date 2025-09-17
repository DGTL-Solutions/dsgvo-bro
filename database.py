"""
SQLite Database Management for Text Redaction Mappings
"""
import sqlite3
import json
import uuid
from datetime import datetime, timedelta
from typing import List, Dict, Optional
import logging
from contextlib import contextmanager

log = logging.getLogger("database")

DB_PATH = "redaction_mappings.db"
SESSION_EXPIRY_HOURS = 24  # Sessions expire after 24 hours

class MappingDatabase:
    def __init__(self, db_path: str = DB_PATH):
        self.db_path = db_path
        self._init_db()

    def _init_db(self):
        """Initialize database tables"""
        with self._get_connection() as conn:
            cursor = conn.cursor()

            # Sessions table
            cursor.execute('''
                CREATE TABLE IF NOT EXISTS sessions (
                    session_id TEXT PRIMARY KEY,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    last_accessed TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    metadata TEXT
                )
            ''')

            # Mappings table
            cursor.execute('''
                CREATE TABLE IF NOT EXISTS mappings (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    session_id TEXT NOT NULL,
                    placeholder TEXT NOT NULL,
                    original TEXT NOT NULL,
                    entity_type TEXT NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (session_id) REFERENCES sessions(session_id) ON DELETE CASCADE,
                    UNIQUE(session_id, placeholder)
                )
            ''')

            # Create indices for better performance
            cursor.execute('''
                CREATE INDEX IF NOT EXISTS idx_mappings_session
                ON mappings(session_id)
            ''')

            cursor.execute('''
                CREATE INDEX IF NOT EXISTS idx_mappings_placeholder
                ON mappings(session_id, placeholder)
            ''')

            cursor.execute('''
                CREATE INDEX IF NOT EXISTS idx_sessions_last_accessed
                ON sessions(last_accessed)
            ''')

            conn.commit()

    @contextmanager
    def _get_connection(self):
        """Context manager for database connections"""
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        try:
            yield conn
        finally:
            conn.close()

    def create_session(self, metadata: Optional[Dict] = None) -> str:
        """Create a new session and return its ID"""
        session_id = str(uuid.uuid4())

        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute('''
                INSERT INTO sessions (session_id, metadata)
                VALUES (?, ?)
            ''', (session_id, json.dumps(metadata or {})))
            conn.commit()

        log.info(f"Created new session: {session_id}")
        return session_id

    def save_mappings(self, session_id: str, mappings: List[Dict]) -> None:
        """Save mappings for a session"""
        with self._get_connection() as conn:
            cursor = conn.cursor()

            # Update session last_accessed
            cursor.execute('''
                UPDATE sessions
                SET last_accessed = CURRENT_TIMESTAMP
                WHERE session_id = ?
            ''', (session_id,))

            # Insert mappings (replace if exists)
            for mapping in mappings:
                cursor.execute('''
                    INSERT OR REPLACE INTO mappings
                    (session_id, placeholder, original, entity_type)
                    VALUES (?, ?, ?, ?)
                ''', (
                    session_id,
                    mapping['placeholder'],
                    mapping['original'],
                    mapping['type']
                ))

            conn.commit()

        log.info(f"Saved {len(mappings)} mappings for session {session_id}")

    def get_mappings(self, session_id: str) -> List[Dict]:
        """Get all mappings for a session"""
        with self._get_connection() as conn:
            cursor = conn.cursor()

            # Update session last_accessed
            cursor.execute('''
                UPDATE sessions
                SET last_accessed = CURRENT_TIMESTAMP
                WHERE session_id = ?
            ''', (session_id,))
            conn.commit()

            # Get mappings
            cursor.execute('''
                SELECT placeholder, original, entity_type
                FROM mappings
                WHERE session_id = ?
                ORDER BY id
            ''', (session_id,))

            mappings = []
            for row in cursor.fetchall():
                mappings.append({
                    'placeholder': row['placeholder'],
                    'original': row['original'],
                    'type': row['entity_type']
                })

            return mappings

    def get_mapping_by_placeholder(self, session_id: str, placeholder: str) -> Optional[str]:
        """Get original value for a specific placeholder"""
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute('''
                SELECT original
                FROM mappings
                WHERE session_id = ? AND placeholder = ?
            ''', (session_id, placeholder))

            row = cursor.fetchone()
            return row['original'] if row else None

    def session_exists(self, session_id: str) -> bool:
        """Check if a session exists"""
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute('''
                SELECT 1 FROM sessions WHERE session_id = ?
            ''', (session_id,))
            return cursor.fetchone() is not None

    def cleanup_old_sessions(self, hours: int = SESSION_EXPIRY_HOURS) -> int:
        """Delete sessions older than specified hours"""
        expiry_time = datetime.now() - timedelta(hours=hours)

        with self._get_connection() as conn:
            cursor = conn.cursor()

            # First get count of sessions to be deleted
            cursor.execute('''
                SELECT COUNT(*) as count
                FROM sessions
                WHERE last_accessed < ?
            ''', (expiry_time,))
            count = cursor.fetchone()['count']

            # Delete old sessions (mappings will cascade)
            cursor.execute('''
                DELETE FROM sessions
                WHERE last_accessed < ?
            ''', (expiry_time,))

            conn.commit()

        if count > 0:
            log.info(f"Cleaned up {count} expired sessions")

        return count

    def get_session_stats(self, session_id: str) -> Optional[Dict]:
        """Get statistics for a session"""
        with self._get_connection() as conn:
            cursor = conn.cursor()

            cursor.execute('''
                SELECT
                    s.created_at,
                    s.last_accessed,
                    s.metadata,
                    COUNT(m.id) as mapping_count,
                    COUNT(DISTINCT m.entity_type) as unique_types
                FROM sessions s
                LEFT JOIN mappings m ON s.session_id = m.session_id
                WHERE s.session_id = ?
                GROUP BY s.session_id
            ''', (session_id,))

            row = cursor.fetchone()
            if row:
                return {
                    'session_id': session_id,
                    'created_at': row['created_at'],
                    'last_accessed': row['last_accessed'],
                    'metadata': json.loads(row['metadata'] or '{}'),
                    'mapping_count': row['mapping_count'],
                    'unique_types': row['unique_types']
                }
            return None

    def clear_session_mappings(self, session_id: str) -> None:
        """Clear all mappings for a session but keep the session"""
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute('''
                DELETE FROM mappings WHERE session_id = ?
            ''', (session_id,))
            conn.commit()

        log.info(f"Cleared mappings for session {session_id}")

# Global database instance
db = MappingDatabase()