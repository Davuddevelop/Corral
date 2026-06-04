import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuditLogger } from '../src/audit/AuditLogger.js';
import type { AuditEntry } from '../src/policy/types.js';

describe('AuditLogger', () => {
  let logger: AuditLogger;

  beforeEach(() => {
    // ':memory:' gives us a fresh in-memory database every test — no file cleanup needed
    logger = new AuditLogger(':memory:');
  });

  afterEach(() => {
    logger.close();
  });

  const makeEntry = (overrides: Partial<AuditEntry> = {}): Omit<AuditEntry, 'id'> => ({
    timestamp:   new Date().toISOString(),
    toolName:    'read_db',
    params:      { table: 'users', id: 42 },
    decision:    'allowed',
    reason:      'Policy rule "allow-reads" matched',
    ruleMatched: 'allow-reads',
    ...overrides,
  });

  it('logs an entry and returns it with an auto-assigned id', () => {
    const entry = logger.log(makeEntry());
    expect(entry.id).toBeDefined();
    expect(typeof entry.id).toBe('number');
    expect(entry.toolName).toBe('read_db');
  });

  it('ids increment for each logged entry', () => {
    const a = logger.log(makeEntry());
    const b = logger.log(makeEntry());
    expect(b.id!).toBeGreaterThan(a.id!);
  });

  it('logs different decision types', () => {
    logger.log(makeEntry({ decision: 'allowed' }));
    logger.log(makeEntry({ decision: 'blocked' }));
    logger.log(makeEntry({ decision: 'pending' }));

    const entries = logger.getEntries();
    const decisions = entries.map((e) => e.decision);
    expect(decisions).toContain('allowed');
    expect(decisions).toContain('blocked');
    expect(decisions).toContain('pending');
  });

  it('serializes and deserializes params correctly', () => {
    const params = { table: 'payments', amount: 1000, currency: 'USD' };
    logger.log(makeEntry({ params }));

    const [retrieved] = logger.getEntries({ limit: 1 });
    expect(retrieved.params).toEqual(params);
  });

  it('preserves the timestamp', () => {
    const timestamp = '2024-06-04T12:00:00.000Z';
    logger.log(makeEntry({ timestamp }));

    const [entry] = logger.getEntries({ limit: 1 });
    expect(entry.timestamp).toBe(timestamp);
  });

  it('stores durationMs when provided', () => {
    logger.log(makeEntry({ durationMs: 42 }));
    const [entry] = logger.getEntries({ limit: 1 });
    expect(entry.durationMs).toBe(42);
  });

  it('returns undefined for durationMs when not provided', () => {
    logger.log(makeEntry({ durationMs: undefined }));
    const [entry] = logger.getEntries({ limit: 1 });
    expect(entry.durationMs).toBeUndefined();
  });

  it('respects the limit option', () => {
    for (let i = 0; i < 5; i++) logger.log(makeEntry());
    const entries = logger.getEntries({ limit: 3 });
    expect(entries).toHaveLength(3);
  });

  it('filters by decision type', () => {
    logger.log(makeEntry({ decision: 'allowed' }));
    logger.log(makeEntry({ decision: 'blocked' }));
    logger.log(makeEntry({ decision: 'blocked' }));

    const blocked = logger.getEntries({ decision: 'blocked' });
    expect(blocked).toHaveLength(2);
    expect(blocked.every((e) => e.decision === 'blocked')).toBe(true);
  });

  it('returns correct stats', () => {
    logger.log(makeEntry({ decision: 'allowed' }));
    logger.log(makeEntry({ decision: 'allowed' }));
    logger.log(makeEntry({ decision: 'blocked' }));
    logger.log(makeEntry({ decision: 'pending' }));
    logger.log(makeEntry({ decision: 'approved' }));

    const stats = logger.getStats();
    expect(stats['total']).toBe(5);
    expect(stats['allowed']).toBe(2);
    expect(stats['blocked']).toBe(1);
    expect(stats['pending']).toBe(1);
    expect(stats['approved']).toBe(1);
    expect(stats['denied']).toBe(0);
  });
});
