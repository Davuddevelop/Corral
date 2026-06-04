import time
from datetime import datetime, timezone
from typing import Any, Callable, Awaitable, TypeVar

from .approval_handler import ApprovalHandler
from .audit_logger import AuditLogger
from .errors import ApprovalDeniedError, PolicyViolationError
from .policy_engine import PolicyEngine
from .types import AuditEntry, ToolInterceptorOptions

T = TypeVar("T")


class ToolInterceptor:
    """
    The main AgentGuard class.

    Call process_tool_call() instead of calling your tool directly.
    It checks the policy, handles approval if needed, runs the tool,
    and logs everything to the audit log.
    """

    def __init__(self, options: ToolInterceptorOptions) -> None:
        self._policy   = PolicyEngine(options.policy_path)
        self._logger   = AuditLogger(options.db_path)
        self._approval = options.on_approval or ApprovalHandler().prompt

    async def process_tool_call(
        self,
        tool_name: str,
        params: dict[str, Any],
        tool_fn: Callable[[dict[str, Any]], Awaitable[T]],
    ) -> T:
        now    = lambda: datetime.now(timezone.utc).isoformat()
        result = self._policy.evaluate(tool_name, params)

        # ── BLOCK ─────────────────────────────────────────────────────────────
        if result.decision == "block":
            self._logger.log(AuditEntry(
                timestamp=now(), tool_name=tool_name, params=params,
                decision="blocked", reason=result.reason,
                rule_matched=result.rule.name,
            ))
            raise PolicyViolationError(tool_name, result.reason, result.rule.name)

        # ── REQUIRE APPROVAL ──────────────────────────────────────────────────
        if result.decision == "require_approval":
            self._logger.log(AuditEntry(
                timestamp=now(), tool_name=tool_name, params=params,
                decision="pending", reason=result.reason,
                rule_matched=result.rule.name,
            ))
            approved = await self._approval(tool_name, params)
            if not approved:
                self._logger.log(AuditEntry(
                    timestamp=now(), tool_name=tool_name, params=params,
                    decision="denied", reason="Human denied the approval request",
                    rule_matched=result.rule.name,
                ))
                raise ApprovalDeniedError(tool_name, result.rule.name)
            # Fall through to execute

        # ── EXECUTE ───────────────────────────────────────────────────────────
        start_ms   = time.monotonic_ns() // 1_000_000
        outcome    = await tool_fn(params)
        duration   = (time.monotonic_ns() // 1_000_000) - start_ms

        self._logger.log(AuditEntry(
            timestamp=now(), tool_name=tool_name, params=params,
            decision="approved" if result.decision == "require_approval" else "allowed",
            reason=result.reason, rule_matched=result.rule.name,
            duration_ms=duration,
        ))
        return outcome

    def get_audit_entries(self, limit: int = 50) -> list[AuditEntry]:
        return self._logger.get_entries(limit=limit)

    def close(self) -> None:
        self._logger.close()
