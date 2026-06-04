import json
import sqlite3
from datetime import datetime, timezone
from typing import Any
from .types import AuditDecision, AuditEntry


class AuditLogger:
    """
    Writes every tool call decision to a SQLite database.
    Pass ':memory:' as db_path for an in-memory database (useful in tests).
    """

    def __init__(self, db_path: str = "./agentguard-audit.db") -> None:
        self._conn = sqlite3.connect(db_path)
        self._conn.row_factory = sqlite3.Row
        self._create_table()

    def _create_table(self) -> None:
        self._conn.executescript("""
            CREATE TABLE IF NOT EXISTS audit_log (
                id           INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp    TEXT    NOT NULL,
                tool_name    TEXT    NOT NULL,
                params       TEXT    NOT NULL,
                decision     TEXT    NOT NULL,
                reason       TEXT    NOT NULL,
                rule_matched TEXT,
                duration_ms  INTEGER
            );
            CREATE INDEX IF NOT EXISTS idx_timestamp ON audit_log(timestamp);
            CREATE INDEX IF NOT EXISTS idx_tool_name  ON audit_log(tool_name);
            CREATE INDEX IF NOT EXISTS idx_decision   ON audit_log(decision);
        """)
        self._conn.commit()

    def log(self, entry: AuditEntry) -> AuditEntry:
        cur = self._conn.execute(
            """
            INSERT INTO audit_log
              (timestamp, tool_name, params, decision, reason, rule_matched, duration_ms)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                entry.timestamp,
                entry.tool_name,
                json.dumps(entry.params),
                entry.decision,
                entry.reason,
                entry.rule_matched,
                entry.duration_ms,
            ),
        )
        self._conn.commit()
        entry.id = cur.lastrowid
        return entry

    def get_entries(
        self,
        limit: int = 50,
        offset: int = 0,
        decision: AuditDecision | None = None,
    ) -> list[AuditEntry]:
        if decision:
            rows = self._conn.execute(
                "SELECT * FROM audit_log WHERE decision = ? ORDER BY id DESC LIMIT ? OFFSET ?",
                (decision, limit, offset),
            ).fetchall()
        else:
            rows = self._conn.execute(
                "SELECT * FROM audit_log ORDER BY id DESC LIMIT ? OFFSET ?",
                (limit, offset),
            ).fetchall()

        return [self._row_to_entry(row) for row in rows]

    def get_stats(self) -> dict[str, int]:
        rows = self._conn.execute(
            "SELECT decision, COUNT(*) as count FROM audit_log GROUP BY decision"
        ).fetchall()

        stats: dict[str, int] = {
            "total": 0, "allowed": 0, "blocked": 0,
            "pending": 0, "approved": 0, "denied": 0,
        }
        for row in rows:
            stats[row["decision"]] = row["count"]
            stats["total"] += row["count"]
        return stats

    def close(self) -> None:
        self._conn.close()

    @staticmethod
    def _row_to_entry(row: sqlite3.Row) -> AuditEntry:
        return AuditEntry(
            id=row["id"],
            timestamp=row["timestamp"],
            tool_name=row["tool_name"],
            params=json.loads(row["params"]),
            decision=row["decision"],
            reason=row["reason"],
            rule_matched=row["rule_matched"],
            duration_ms=row["duration_ms"],
        )
