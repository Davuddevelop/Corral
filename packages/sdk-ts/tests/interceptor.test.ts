import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToolInterceptor } from '../src/interceptor/ToolInterceptor.js';
import { ApprovalDeniedError, PolicyViolationError } from '../src/errors.js';

// Write a standard test policy file used across all interceptor tests
function writeTestPolicy(): string {
  const file = path.join(os.tmpdir(), `interceptor-test-${Date.now()}.yaml`);
  fs.writeFileSync(file, `
rules:
  - name: allow-reads
    action: allow
    tool: read_*

  - name: block-deletes
    action: block
    tool: delete_*
    reason: "Deletions are not permitted"

  - name: require-approval-large-payment
    action: require_approval
    tool: process_payment
    condition: "amount > 500"
    reason: "Large payments require human approval"

  - name: allow-small-payment
    action: allow
    tool: process_payment

  - name: default-deny
    action: block
    tool: "*"
    reason: "No matching policy"
`);
  return file;
}

describe('ToolInterceptor', () => {
  let policyFile: string;
  let guard: ToolInterceptor;

  // A simple mock tool that resolves with a result object
  const mockTool = vi.fn().mockResolvedValue({ success: true });

  beforeEach(() => {
    policyFile = writeTestPolicy();
    mockTool.mockClear();
  });

  afterEach(() => {
    guard?.close();
    if (fs.existsSync(policyFile)) fs.unlinkSync(policyFile);
  });

  const makeGuard = (onApproval?: (tool: string, params: Record<string, unknown>) => Promise<boolean>) =>
    new ToolInterceptor({
      policyPath: policyFile,
      dbPath: ':memory:',
      onApproval,
    });

  // ── Allowed calls ────────────────────────────────────────────────────────

  it('executes the tool and returns its result when policy allows', async () => {
    guard = makeGuard();
    const result = await guard.processToolCall('read_db', { table: 'users' }, mockTool);
    expect(result).toEqual({ success: true });
    expect(mockTool).toHaveBeenCalledWith({ table: 'users' });
  });

  it('logs an "allowed" entry after successful execution', async () => {
    guard = makeGuard();
    await guard.processToolCall('read_db', { table: 'users' }, mockTool);

    const entries = guard.getAuditEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0].decision).toBe('allowed');
    expect(entries[0].toolName).toBe('read_db');
  });

  it('records durationMs for allowed calls', async () => {
    guard = makeGuard();
    await guard.processToolCall('read_db', {}, mockTool);

    const [entry] = guard.getAuditEntries();
    expect(entry.durationMs).toBeDefined();
    expect(entry.durationMs).toBeGreaterThanOrEqual(0);
  });

  // ── Blocked calls ────────────────────────────────────────────────────────

  it('throws PolicyViolationError when policy blocks the call', async () => {
    guard = makeGuard();
    await expect(
      guard.processToolCall('delete_record', { id: 1 }, mockTool)
    ).rejects.toThrow(PolicyViolationError);
    expect(mockTool).not.toHaveBeenCalled();
  });

  it('includes the tool name and reason in PolicyViolationError', async () => {
    guard = makeGuard();
    try {
      await guard.processToolCall('delete_record', {}, mockTool);
    } catch (err) {
      expect(err).toBeInstanceOf(PolicyViolationError);
      const e = err as PolicyViolationError;
      expect(e.toolName).toBe('delete_record');
      expect(e.reason).toBe('Deletions are not permitted');
    }
  });

  it('logs a "blocked" entry before throwing', async () => {
    guard = makeGuard();
    await expect(
      guard.processToolCall('delete_record', {}, mockTool)
    ).rejects.toThrow();

    const entries = guard.getAuditEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0].decision).toBe('blocked');
  });

  it('does not set durationMs for blocked calls', async () => {
    guard = makeGuard();
    await expect(guard.processToolCall('delete_record', {}, mockTool)).rejects.toThrow();

    const [entry] = guard.getAuditEntries();
    expect(entry.durationMs).toBeUndefined();
  });

  // ── Approval flow ────────────────────────────────────────────────────────

  it('calls onApproval for require_approval rules', async () => {
    const onApproval = vi.fn().mockResolvedValue(true);
    guard = makeGuard(onApproval);
    await guard.processToolCall('process_payment', { amount: 1000 }, mockTool);
    expect(onApproval).toHaveBeenCalledWith('process_payment', { amount: 1000 });
  });

  it('executes the tool and logs "approved" when human approves', async () => {
    guard = makeGuard(async () => true);
    const result = await guard.processToolCall('process_payment', { amount: 1000 }, mockTool);

    expect(result).toEqual({ success: true });
    expect(mockTool).toHaveBeenCalled();

    const entries = guard.getAuditEntries();
    const decisions = entries.map((e) => e.decision);
    expect(decisions).toContain('approved');
  });

  it('creates two audit entries for the approval flow (pending then approved)', async () => {
    guard = makeGuard(async () => true);
    await guard.processToolCall('process_payment', { amount: 1000 }, mockTool);

    // getAuditEntries returns newest first, so reverse to get chronological order
    const entries = guard.getAuditEntries().reverse();
    expect(entries).toHaveLength(2);
    expect(entries[0].decision).toBe('pending');
    expect(entries[1].decision).toBe('approved');
  });

  it('throws ApprovalDeniedError and logs "denied" when human denies', async () => {
    guard = makeGuard(async () => false);
    await expect(
      guard.processToolCall('process_payment', { amount: 1000 }, mockTool)
    ).rejects.toThrow(ApprovalDeniedError);

    expect(mockTool).not.toHaveBeenCalled();

    const entries = guard.getAuditEntries();
    const decisions = entries.map((e) => e.decision);
    expect(decisions).toContain('denied');
  });

  it('creates two audit entries for the denial flow (pending then denied)', async () => {
    guard = makeGuard(async () => false);
    await expect(
      guard.processToolCall('process_payment', { amount: 1000 }, mockTool)
    ).rejects.toThrow();

    const entries = guard.getAuditEntries().reverse();
    expect(entries).toHaveLength(2);
    expect(entries[0].decision).toBe('pending');
    expect(entries[1].decision).toBe('denied');
  });

  it('allows a small payment without approval (condition not met)', async () => {
    guard = makeGuard();
    await expect(
      guard.processToolCall('process_payment', { amount: 100 }, mockTool)
    ).resolves.toEqual({ success: true });
  });
});
