/**
 * AgentGuard Dashboard API Server
 *
 * Reads from the SQLite audit database and policy.yaml, and serves them
 * as JSON endpoints that the React frontend consumes.
 *
 * Endpoints:
 *   GET /api/audit?limit=20&offset=0&decision=blocked
 *   GET /api/policies
 *   GET /api/stats
 */

import cors from 'cors';
import express from 'express';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as url from 'node:url';
import Database from 'better-sqlite3';
import * as yaml from 'js-yaml';

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));

const PORT    = parseInt(process.env['PORT']    ?? '3001', 10);
const DB_PATH = process.env['DB_PATH'] ?? path.join(process.cwd(), 'agentguard-audit.db');
// Look for a policy.yaml next to wherever the DB is, or in the examples dir
const POLICY_PATH = process.env['POLICY_PATH'] ?? path.join(
  path.dirname(DB_PATH),
  'policy.yaml',
);

const app = express();
app.use(cors());
app.use(express.json());

// Serve the built React app in production
const clientBuildPath = path.join(__dirname, '../dist/client');
if (fs.existsSync(clientBuildPath)) {
  app.use(express.static(clientBuildPath));
}

function getDb(): Database.Database {
  return new Database(DB_PATH, { readonly: true, fileMustExist: false });
}

// GET /api/audit
app.get('/api/audit', (req, res) => {
  const limit    = Math.min(parseInt(req.query['limit']  as string  ?? '20',  10), 100);
  const offset   = parseInt(req.query['offset'] as string ?? '0',  10);
  const decision = req.query['decision'] as string | undefined;

  const db = getDb();
  try {
    let query = 'SELECT * FROM audit_log';
    const params: (string | number)[] = [];

    if (decision) {
      query += ' WHERE decision = ?';
      params.push(decision);
    }
    query += ' ORDER BY id DESC LIMIT ? OFFSET ?';
    params.push(limit, offset);

    const rows = db.prepare(query).all(...params) as Record<string, unknown>[];

    // Deserialize params JSON and rename snake_case columns to camelCase
    const entries = rows.map((row) => ({
      id:          row['id'],
      timestamp:   row['timestamp'],
      toolName:    row['tool_name'],
      params:      JSON.parse(row['params'] as string),
      decision:    row['decision'],
      reason:      row['reason'],
      ruleMatched: row['rule_matched'] ?? null,
      durationMs:  row['duration_ms']  ?? null,
    }));

    res.json(entries);
  } finally {
    db.close();
  }
});

// GET /api/stats
app.get('/api/stats', (_req, res) => {
  const db = getDb();
  try {
    const rows = db
      .prepare('SELECT decision, COUNT(*) as count FROM audit_log GROUP BY decision')
      .all() as { decision: string; count: number }[];

    const stats: Record<string, number> = {
      total: 0, allowed: 0, blocked: 0, pending: 0, approved: 0, denied: 0,
    };
    for (const row of rows) {
      stats[row.decision] = row.count;
      stats['total'] += row.count;
    }
    res.json(stats);
  } finally {
    db.close();
  }
});

// GET /api/policies
app.get('/api/policies', (_req, res) => {
  if (!fs.existsSync(POLICY_PATH)) {
    res.json({ rules: [], error: `policy.yaml not found at ${POLICY_PATH}` });
    return;
  }
  try {
    const raw = fs.readFileSync(POLICY_PATH, 'utf-8');
    const parsed = yaml.load(raw);
    res.json(parsed);
  } catch (err) {
    res.status(500).json({ error: `Failed to parse policy.yaml: ${(err as Error).message}` });
  }
});

// Fallback: serve index.html for any unmatched route (SPA routing)
app.get('*', (_req, res) => {
  const indexPath = path.join(clientBuildPath, 'index.html');
  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.send('AgentGuard API running. Start the Vite dev server for the UI.');
  }
});

app.listen(PORT, () => {
  console.log(`AgentGuard API → http://localhost:${PORT}`);
  console.log(`Reading DB from: ${DB_PATH}`);
  console.log(`Reading policy:  ${POLICY_PATH}`);
});
