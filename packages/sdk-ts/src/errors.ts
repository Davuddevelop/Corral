/**
 * Thrown when a tool call is blocked by a policy rule.
 * Catch this to handle blocked calls gracefully in your agent.
 */
export class PolicyViolationError extends Error {
  constructor(
    public readonly toolName: string,
    public readonly reason: string,
    public readonly ruleName: string,
  ) {
    super(
      `Tool "${toolName}" was blocked by policy rule "${ruleName}": ${reason}`,
    );
    this.name = 'PolicyViolationError';
  }
}

/**
 * Thrown when a tool call was paused for approval but the human said no.
 * Catch this to handle denied approvals gracefully in your agent.
 */
export class ApprovalDeniedError extends Error {
  constructor(
    public readonly toolName: string,
    public readonly ruleName: string,
  ) {
    super(
      `Tool "${toolName}" was denied by human approval (rule: "${ruleName}")`,
    );
    this.name = 'ApprovalDeniedError';
  }
}
