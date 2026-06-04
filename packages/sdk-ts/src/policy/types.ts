/** The three things AgentGuard can do with a tool call */
export type PolicyAction = 'allow' | 'block' | 'require_approval';

/** The five states an audit log entry can have */
export type AuditDecision =
  | 'allowed'    // tool ran and succeeded
  | 'blocked'    // policy said no, tool never ran
  | 'pending'    // waiting for human approval
  | 'approved'   // human said yes, tool ran
  | 'denied';    // human said no, tool never ran

/** One rule loaded from policy.yaml */
export interface PolicyRule {
  name: string;
  action: PolicyAction;
  tool: string;       // exact tool name or wildcard, e.g. "delete_*" or "*"
  condition?: string; // optional expression evaluated against tool params
  reason?: string;    // human-readable explanation shown in logs + dashboard
}

/** The top-level structure of a policy.yaml file */
export interface PolicyConfig {
  rules: PolicyRule[];
}

/** What PolicyEngine.evaluate() returns */
export interface PolicyDecision {
  decision: PolicyAction;
  rule: PolicyRule;  // the rule that matched
  reason: string;    // copy of rule.reason (or a default message)
}

/** One row in the SQLite audit_log table */
export interface AuditEntry {
  id?: number;                      // auto-assigned by SQLite
  timestamp: string;                // ISO 8601, e.g. "2024-01-15T10:30:00.000Z"
  toolName: string;
  params: Record<string, unknown>;  // stored as JSON in SQLite
  decision: AuditDecision;
  reason: string;
  ruleMatched?: string;             // name of the matched PolicyRule
  durationMs?: number;              // wall-clock ms; only set when the tool actually ran
}

/** Options passed to ToolInterceptor's constructor */
export interface ToolInterceptorOptions {
  policyPath: string;        // path to your policy.yaml file
  dbPath?: string;           // SQLite file path (default: './agentguard-audit.db')
  onApproval?: ApprovalFn;  // inject a custom approval handler (great for tests)
}

/** Signature for a custom approval handler */
export type ApprovalFn = (
  toolName: string,
  params: Record<string, unknown>
) => Promise<boolean>;
