import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PolicyEngine } from '../src/policy/PolicyEngine.js';
import { evaluateCondition } from '../src/policy/ConditionEvaluator.js';

// Helper: write a temp policy YAML file and return its path
function writeTempPolicy(rules: object[]): string {
  const file = path.join(os.tmpdir(), `agentguard-test-${Date.now()}.yaml`);
  const lines = ['rules:'];
  for (const rule of rules) {
    const entries = Object.entries(rule);
    entries.forEach(([k, v], i) => {
      const val = typeof v === 'string' ? `"${v}"` : v;
      // YAML list items: first key gets "  - ", remaining keys get "    "
      const prefix = i === 0 ? '  - ' : '    ';
      lines.push(`${prefix}${k}: ${val}`);
    });
  }
  fs.writeFileSync(file, lines.join('\n'));
  return file;
}

// ── ConditionEvaluator ───────────────────────────────────────────────────────

describe('evaluateCondition', () => {
  it('evaluates a simple numeric greater-than', () => {
    expect(evaluateCondition('amount > 500', { amount: 1000 })).toBe(true);
    expect(evaluateCondition('amount > 500', { amount: 100 })).toBe(false);
  });

  it('evaluates less-than, >=, <=', () => {
    expect(evaluateCondition('count < 10', { count: 5 })).toBe(true);
    expect(evaluateCondition('count >= 10', { count: 10 })).toBe(true);
    expect(evaluateCondition('count <= 9', { count: 10 })).toBe(false);
  });

  it('evaluates == and !=', () => {
    expect(evaluateCondition("currency == 'USD'", { currency: 'USD' })).toBe(true);
    expect(evaluateCondition("currency != 'EUR'", { currency: 'USD' })).toBe(true);
    expect(evaluateCondition("currency == 'EUR'", { currency: 'USD' })).toBe(false);
  });

  it('evaluates string.includes()', () => {
    expect(evaluateCondition("to.includes('external')", { to: 'user@external.com' })).toBe(true);
    expect(evaluateCondition("to.includes('external')", { to: 'user@internal.com' })).toBe(false);
  });

  it('evaluates string.startsWith() and endsWith()', () => {
    expect(evaluateCondition("name.startsWith('admin')", { name: 'admin_user' })).toBe(true);
    expect(evaluateCondition("name.endsWith('.com')", { name: 'site.com' })).toBe(true);
  });

  it('evaluates logical AND', () => {
    expect(evaluateCondition("amount > 500 and currency == 'USD'", { amount: 1000, currency: 'USD' })).toBe(true);
    expect(evaluateCondition("amount > 500 and currency == 'USD'", { amount: 100, currency: 'USD' })).toBe(false);
  });

  it('evaluates logical OR', () => {
    expect(evaluateCondition("amount > 500 or currency == 'EUR'", { amount: 100, currency: 'EUR' })).toBe(true);
    expect(evaluateCondition("amount > 500 or currency == 'EUR'", { amount: 100, currency: 'USD' })).toBe(false);
  });

  it('returns false safely when param is missing', () => {
    expect(evaluateCondition("to.includes('external')", {})).toBe(false);
  });

  it('throws on unknown string method', () => {
    expect(() => evaluateCondition("name.toUpperCase()", { name: 'test' })).toThrow('Unknown string method');
  });
});

// ── PolicyEngine ─────────────────────────────────────────────────────────────

describe('PolicyEngine', () => {
  let tempFile: string;

  afterEach(() => {
    if (tempFile && fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
  });

  it('allows a tool matching an allow rule', () => {
    tempFile = writeTempPolicy([
      { name: 'allow-reads', action: 'allow', tool: 'read_db' },
    ]);
    const engine = new PolicyEngine(tempFile);
    const result = engine.evaluate('read_db', {});
    expect(result.decision).toBe('allow');
    expect(result.rule.name).toBe('allow-reads');
  });

  it('blocks a tool matching a block rule', () => {
    tempFile = writeTempPolicy([
      { name: 'block-delete', action: 'block', tool: 'delete_record', reason: 'No deletions' },
    ]);
    const engine = new PolicyEngine(tempFile);
    const result = engine.evaluate('delete_record', {});
    expect(result.decision).toBe('block');
    expect(result.reason).toBe('No deletions');
  });

  it('matches wildcard patterns', () => {
    tempFile = writeTempPolicy([
      { name: 'block-all-deletes', action: 'block', tool: 'delete_*' },
    ]);
    const engine = new PolicyEngine(tempFile);
    expect(engine.evaluate('delete_record', {}).decision).toBe('block');
    expect(engine.evaluate('delete_user', {}).decision).toBe('block');
    // Falls through to the default deny
    expect(engine.evaluate('read_db', {}).decision).toBe('block');
  });

  it('requires approval when condition is met', () => {
    tempFile = writeTempPolicy([
      { name: 'approval-payment', action: 'require_approval', tool: 'process_payment', condition: 'amount > 500' },
    ]);
    const engine = new PolicyEngine(tempFile);
    expect(engine.evaluate('process_payment', { amount: 1000 }).decision).toBe('require_approval');
  });

  it('skips a rule when its condition is not met', () => {
    tempFile = writeTempPolicy([
      { name: 'approval-payment', action: 'require_approval', tool: 'process_payment', condition: 'amount > 500' },
      { name: 'allow-payment',    action: 'allow',            tool: 'process_payment' },
    ]);
    const engine = new PolicyEngine(tempFile);
    // amount 100 fails condition → skips first rule → matches second rule
    expect(engine.evaluate('process_payment', { amount: 100 }).decision).toBe('allow');
  });

  it('uses the first matching rule (order matters)', () => {
    tempFile = writeTempPolicy([
      { name: 'first',  action: 'allow', tool: 'read_db' },
      { name: 'second', action: 'block', tool: 'read_db' },
    ]);
    const engine = new PolicyEngine(tempFile);
    expect(engine.evaluate('read_db', {}).rule.name).toBe('first');
  });

  it('falls back to default block when no rule matches', () => {
    tempFile = writeTempPolicy([
      { name: 'allow-reads', action: 'allow', tool: 'read_db' },
    ]);
    const engine = new PolicyEngine(tempFile);
    const result = engine.evaluate('unknown_tool', {});
    expect(result.decision).toBe('block');
    expect(result.reason).toMatch(/No matching policy/);
  });

  it('throws on a missing policy file', () => {
    expect(() => new PolicyEngine('/nonexistent/path.yaml')).toThrow();
  });

  it('throws on invalid policy structure', () => {
    const badFile = path.join(os.tmpdir(), 'bad-policy.yaml');
    fs.writeFileSync(badFile, 'not_rules: true\n');
    tempFile = badFile;
    expect(() => new PolicyEngine(badFile)).toThrow(/Invalid policy file/);
  });
});
