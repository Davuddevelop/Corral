import Database from 'better-sqlite3';
import type { AuditDecision, AuditEntry } from '../policy/types.js';

export class AuditLogger {
  private db: Database.Database;

  /**
   * Opens (or creates) a SQLite database and sets up the audit_log table.
   * Pass ':memory:' for an in-memory database — useful in tests.
   */
  constructor(dbPath: string = './agentguard-audit.db') {
    this.db = new Database(dbPath);
    this.createTable();
  }

  private createTable(): void {
    this.db.exec(`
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
    `);
  }

  /**
   * Writes one entry to the audit log and returns it with its assigned id.
   */
  log(entry: Omit<AuditEntry, 'id'>): AuditEntry {
    const stmt = this.db.prepare(`
      INSERT INTO audit_log
        (timestamp, tool_name, params, decision, reason, rule_matched, duration_ms)
      VALUES
        (@timestamp, @toolName, @params, @decision, @reason, @ruleMatched, @durationMs)
    `);

    const result = stmt.run({
      timestamp:   entry.timestamp,
      toolName:    entry.toolName,
      params:      JSON.stringify(entry.params),
      decision:    entry.decision,
      reason:      entry.reason,
      ruleMatched: entry.ruleMatched ?? null,
      durationMs:  entry.durationMs ?? null,
    });

    return { ...entry, id: Number(result.lastInsertRowid) };
  }

  /**
   * Retrieves audit log entries, newest first.
   */
  getEntries(options: {
    limit?: number;
    offset?: number;
    decision?: AuditDecision;
  } = {}): AuditEntry[] {
    const { limit = 50, offset = 0, decision } = options;

    let query = 'SELECT * FROM audit_log';
    const params: (string | number)[] = [];

    if (decision) {
      query += ' WHERE decision = ?';
      params.push(decision);
    }

    query += ' ORDER BY id DESC LIMIT ? OFFSET ?';
    params.push(limit, offset);

    const rows = this.db.prepare(query).all(...params) as Record<string, unknown>[];
    return rows.map(this.rowToEntry);
  }

  /**
   * Returns total counts broken down by decision type.
   */
  getStats(): Record<string, number> {
    const rows = this.db
      .prepare('SELECT decision, COUNT(*) as count FROM audit_log GROUP BY decision')
      .all() as { decision: string; count: number }[];

    const stats: Record<string, number> = {
      total: 0,
      allowed: 0,
      blocked: 0,
      pending: 0,
      approved: 0,
      denied: 0,
    };

    for (const row of rows) {
      stats[row.decision] = row.count;
      stats['total'] += row.count;
    }

    return stats;
  }

  /** Closes the database connection. Call this when your agent finishes. */
  close(): void {
    this.db.close();
  }

  private rowToEntry(row: Record<string, unknown>): AuditEntry {
    return {
      id:          row['id'] as number,
      timestamp:   row['timestamp'] as string,
      toolName:    row['tool_name'] as string,
      params:      JSON.parse(row['params'] as string) as Record<string, unknown>,
      decision:    row['decision'] as AuditDecision,
      reason:      row['reason'] as string,
      ruleMatched: (row['rule_matched'] as string | null) ?? undefined,
      durationMs:  (row['duration_ms'] as number | null) ?? undefined,
    };
  }
}
