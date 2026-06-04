from dataclasses import dataclass, field
from typing import Literal, Any, Callable, Awaitable

PolicyAction  = Literal["allow", "block", "require_approval"]
AuditDecision = Literal["allowed", "blocked", "pending", "approved", "denied"]


@dataclass
class PolicyRule:
    name:      str
    action:    PolicyAction
    tool:      str
    condition: str | None = None
    reason:    str | None = None


@dataclass
class PolicyConfig:
    rules: list[PolicyRule]


@dataclass
class PolicyDecision:
    decision: PolicyAction
    rule:     PolicyRule
    reason:   str


@dataclass
class AuditEntry:
    timestamp:   str
    tool_name:   str
    params:      dict[str, Any]
    decision:    AuditDecision
    reason:      str
    id:          int | None = None
    rule_matched: str | None = None
    duration_ms: int | None = None


@dataclass
class ToolInterceptorOptions:
    policy_path: str
    db_path:     str = "./agentguard-audit.db"
    on_approval: Callable[[str, dict[str, Any]], Awaitable[bool]] | None = None
