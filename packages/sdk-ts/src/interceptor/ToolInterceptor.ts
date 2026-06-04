import { ApprovalHandler } from '../approval/ApprovalHandler.js';
import { AuditLogger } from '../audit/AuditLogger.js';
import { PolicyEngine } from '../policy/PolicyEngine.js';
import type {
  AuditEntry,
  ApprovalFn,
  ToolInterceptorOptions,
} from '../policy/types.js';
import { ApprovalDeniedError, PolicyViolationError } from '../errors.js';

export class ToolInterceptor {
  private policyEngine: PolicyEngine;
  private auditLogger: AuditLogger;
  private approvalFn: ApprovalFn;

  constructor(options: ToolInterceptorOptions) {
    this.policyEngine = new PolicyEngine(options.policyPath);
    this.auditLogger = new AuditLogger(options.dbPath ?? './agentguard-audit.db');

    // Use injected approval function (for tests) or the real CLI prompt
    this.approvalFn =
      options.onApproval ?? new ApprovalHandler().prompt.bind(new ApprovalHandler());
  }

  /**
   * The main method. Call this instead of calling your tool directly.
   *
   * It checks the policy, handles approval if needed, runs the tool,
   * and logs everything to the audit log.
   *
   * @param toolName - name of the tool (e.g. "send_email")
   * @param params   - the tool's input parameters
   * @param toolFn   - the actual tool function to run if approved
   * @returns the tool's return value (same as calling toolFn directly)
   * @throws PolicyViolationError if the policy blocks the call
   * @throws ApprovalDeniedError if a human denies the approval request
   */
  async processToolCall<T>(
    toolName: string,
    params: Record<string, unknown>,
    toolFn: (params: Record<string, unknown>) => Promise<T>,
  ): Promise<T> {
    const now = () => new Date().toISOString();
    const { decision, rule, reason } = this.policyEngine.evaluate(
      toolName,
      params,
    );

    // --- BLOCK ---
    if (decision === 'block') {
      this.auditLogger.log({
        timestamp:   now(),
        toolName,
        params,
        decision:    'blocked',
        reason,
        ruleMatched: rule.name,
      });
      throw new PolicyViolationError(toolName, reason, rule.name);
    }

    // --- REQUIRE APPROVAL ---
    if (decision === 'require_approval') {
      // Log that we're waiting for a human
      this.auditLogger.log({
        timestamp:   now(),
        toolName,
        params,
        decision:    'pending',
        reason,
        ruleMatched: rule.name,
      });

      const approved = await this.approvalFn(toolName, params);

      if (!approved) {
        this.auditLogger.log({
          timestamp:   now(),
          toolName,
          params,
          decision:    'denied',
          reason:      'Human denied the approval request',
          ruleMatched: rule.name,
        });
        throw new ApprovalDeniedError(toolName, rule.name);
      }

      // Human approved — fall through to execute the tool below
    }

    // --- EXECUTE (allow or approval granted) ---
    const start = Date.now();
    const result = await toolFn(params);
    const durationMs = Date.now() - start;

    this.auditLogger.log({
      timestamp:   now(),
      toolName,
      params,
      decision:    decision === 'require_approval' ? 'approved' : 'allowed',
      reason,
      ruleMatched: rule.name,
      durationMs,
    });

    return result;
  }

  /** Returns recent audit log entries (newest first). */
  getAuditEntries(limit = 50): AuditEntry[] {
    return this.auditLogger.getEntries({ limit });
  }

  /** Closes the database connection. Call when your agent finishes. */
  close(): void {
    this.auditLogger.close();
  }
}
