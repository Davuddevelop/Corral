// Main classes
export { ToolInterceptor } from './interceptor/ToolInterceptor.js';
export { PolicyEngine } from './policy/PolicyEngine.js';
export { AuditLogger } from './audit/AuditLogger.js';
export { ApprovalHandler } from './approval/ApprovalHandler.js';
export { evaluateCondition } from './policy/ConditionEvaluator.js';

// Custom errors
export { PolicyViolationError, ApprovalDeniedError } from './errors.js';

// TypeScript types
export type {
  PolicyAction,
  PolicyRule,
  PolicyConfig,
  PolicyDecision,
  AuditEntry,
  AuditDecision,
  ToolInterceptorOptions,
  ApprovalFn,
} from './policy/types.js';
