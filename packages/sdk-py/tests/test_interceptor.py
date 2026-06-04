import os
import tempfile
import pytest
from unittest.mock import AsyncMock
from agentguard.interceptor import ToolInterceptor
from agentguard.errors import ApprovalDeniedError, PolicyViolationError
from agentguard.types import ToolInterceptorOptions

POLICY_YAML = """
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
"""


@pytest.fixture
def policy_file():
    f = tempfile.NamedTemporaryFile(
        mode="w", suffix=".yaml", delete=False, encoding="utf-8"
    )
    f.write(POLICY_YAML)
    f.close()
    yield f.name
    os.unlink(f.name)


def make_guard(policy_file, on_approval=None):
    return ToolInterceptor(
        ToolInterceptorOptions(
            policy_path=policy_file,
            db_path=":memory:",
            on_approval=on_approval,
        )
    )


mock_tool = AsyncMock(return_value={"success": True})


@pytest.fixture(autouse=True)
def reset_mock():
    mock_tool.reset_mock()


class TestToolInterceptor:
    @pytest.mark.asyncio
    async def test_allowed_call_returns_result(self, policy_file):
        guard = make_guard(policy_file)
        result = await guard.process_tool_call("read_db", {"table": "users"}, mock_tool)
        assert result == {"success": True}
        mock_tool.assert_called_once_with({"table": "users"})
        guard.close()

    @pytest.mark.asyncio
    async def test_allowed_call_logs_allowed(self, policy_file):
        guard = make_guard(policy_file)
        await guard.process_tool_call("read_db", {}, mock_tool)
        entries = guard.get_audit_entries()
        assert len(entries) == 1
        assert entries[0].decision == "allowed"
        guard.close()

    @pytest.mark.asyncio
    async def test_blocked_call_raises(self, policy_file):
        guard = make_guard(policy_file)
        with pytest.raises(PolicyViolationError) as exc_info:
            await guard.process_tool_call("delete_record", {"id": 1}, mock_tool)
        assert exc_info.value.tool_name == "delete_record"
        mock_tool.assert_not_called()
        guard.close()

    @pytest.mark.asyncio
    async def test_blocked_call_logs_blocked(self, policy_file):
        guard = make_guard(policy_file)
        with pytest.raises(PolicyViolationError):
            await guard.process_tool_call("delete_record", {}, mock_tool)
        entries = guard.get_audit_entries()
        assert entries[0].decision == "blocked"
        guard.close()

    @pytest.mark.asyncio
    async def test_approval_granted(self, policy_file):
        guard = make_guard(policy_file, on_approval=AsyncMock(return_value=True))
        result = await guard.process_tool_call("process_payment", {"amount": 1000}, mock_tool)
        assert result == {"success": True}
        guard.close()

    @pytest.mark.asyncio
    async def test_approval_creates_two_entries(self, policy_file):
        guard = make_guard(policy_file, on_approval=AsyncMock(return_value=True))
        await guard.process_tool_call("process_payment", {"amount": 1000}, mock_tool)
        entries = list(reversed(guard.get_audit_entries()))
        assert len(entries) == 2
        assert entries[0].decision == "pending"
        assert entries[1].decision == "approved"
        guard.close()

    @pytest.mark.asyncio
    async def test_approval_denied_raises(self, policy_file):
        guard = make_guard(policy_file, on_approval=AsyncMock(return_value=False))
        with pytest.raises(ApprovalDeniedError):
            await guard.process_tool_call("process_payment", {"amount": 1000}, mock_tool)
        mock_tool.assert_not_called()
        guard.close()

    @pytest.mark.asyncio
    async def test_denial_creates_two_entries(self, policy_file):
        guard = make_guard(policy_file, on_approval=AsyncMock(return_value=False))
        with pytest.raises(ApprovalDeniedError):
            await guard.process_tool_call("process_payment", {"amount": 1000}, mock_tool)
        entries = list(reversed(guard.get_audit_entries()))
        assert entries[0].decision == "pending"
        assert entries[1].decision == "denied"
        guard.close()

    @pytest.mark.asyncio
    async def test_small_payment_allowed_without_approval(self, policy_file):
        guard = make_guard(policy_file)
        result = await guard.process_tool_call("process_payment", {"amount": 100}, mock_tool)
        assert result == {"success": True}
        guard.close()
