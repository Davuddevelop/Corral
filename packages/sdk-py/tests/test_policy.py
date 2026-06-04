import os
import tempfile
import textwrap
import pytest
from agentguard.condition_evaluator import evaluate_condition
from agentguard.policy_engine import PolicyEngine


def write_policy(rules_yaml: str) -> str:
    """Write a temporary policy.yaml and return its path."""
    f = tempfile.NamedTemporaryFile(
        mode="w", suffix=".yaml", delete=False, encoding="utf-8"
    )
    f.write(f"rules:\n{textwrap.indent(rules_yaml, '  ')}\n")
    f.close()
    return f.name


# ── ConditionEvaluator ────────────────────────────────────────────────────────

class TestEvaluateCondition:
    def test_numeric_greater_than(self):
        assert evaluate_condition("amount > 500", {"amount": 1000}) is True
        assert evaluate_condition("amount > 500", {"amount": 100})  is False

    def test_less_than_and_gte_lte(self):
        assert evaluate_condition("count < 10",  {"count": 5})  is True
        assert evaluate_condition("count >= 10", {"count": 10}) is True
        assert evaluate_condition("count <= 9",  {"count": 10}) is False

    def test_equality(self):
        assert evaluate_condition("currency == 'USD'", {"currency": "USD"}) is True
        assert evaluate_condition("currency != 'EUR'", {"currency": "USD"}) is True
        assert evaluate_condition("currency == 'EUR'", {"currency": "USD"}) is False

    def test_string_includes(self):
        assert evaluate_condition("to.includes('external')", {"to": "user@external.com"}) is True
        assert evaluate_condition("to.includes('external')", {"to": "user@internal.com"}) is False

    def test_string_starts_ends_with(self):
        assert evaluate_condition("name.startsWith('admin')", {"name": "admin_user"}) is True
        assert evaluate_condition("name.endsWith('.com')",    {"name": "site.com"})    is True

    def test_logical_and(self):
        assert evaluate_condition("amount > 500 and currency == 'USD'", {"amount": 1000, "currency": "USD"}) is True
        assert evaluate_condition("amount > 500 and currency == 'USD'", {"amount": 100,  "currency": "USD"}) is False

    def test_logical_or(self):
        assert evaluate_condition("amount > 500 or currency == 'EUR'", {"amount": 100, "currency": "EUR"}) is True
        assert evaluate_condition("amount > 500 or currency == 'EUR'", {"amount": 100, "currency": "USD"}) is False

    def test_missing_param_returns_false(self):
        assert evaluate_condition("to.includes('external')", {}) is False

    def test_unknown_method_raises(self):
        with pytest.raises(ValueError, match="Unknown string method"):
            evaluate_condition("name.toUpperCase()", {"name": "test"})


# ── PolicyEngine ──────────────────────────────────────────────────────────────

class TestPolicyEngine:
    def test_allow_rule(self):
        f = write_policy("- name: allow-reads\n  action: allow\n  tool: read_db")
        try:
            e = PolicyEngine(f)
            assert e.evaluate("read_db", {}).decision == "allow"
        finally:
            os.unlink(f)

    def test_block_rule(self):
        f = write_policy(
            "- name: block-delete\n  action: block\n  tool: delete_record\n  reason: No deletions"
        )
        try:
            e = PolicyEngine(f)
            result = e.evaluate("delete_record", {})
            assert result.decision == "block"
            assert result.reason == "No deletions"
        finally:
            os.unlink(f)

    def test_wildcard_pattern(self):
        f = write_policy("- name: block-all-deletes\n  action: block\n  tool: delete_*")
        try:
            e = PolicyEngine(f)
            assert e.evaluate("delete_record", {}).decision == "block"
            assert e.evaluate("delete_user",   {}).decision == "block"
        finally:
            os.unlink(f)

    def test_condition_met(self):
        f = write_policy(
            "- name: big-payment\n  action: require_approval\n  tool: process_payment\n  condition: \"amount > 500\""
        )
        try:
            e = PolicyEngine(f)
            assert e.evaluate("process_payment", {"amount": 1000}).decision == "require_approval"
        finally:
            os.unlink(f)

    def test_condition_not_met_skips_rule(self):
        f = write_policy(
            "- name: big-payment\n  action: require_approval\n  tool: process_payment\n  condition: \"amount > 500\"\n"
            "- name: small-payment\n  action: allow\n  tool: process_payment"
        )
        try:
            e = PolicyEngine(f)
            assert e.evaluate("process_payment", {"amount": 100}).decision == "allow"
        finally:
            os.unlink(f)

    def test_first_rule_wins(self):
        f = write_policy(
            "- name: first\n  action: allow\n  tool: read_db\n"
            "- name: second\n  action: block\n  tool: read_db"
        )
        try:
            e = PolicyEngine(f)
            assert e.evaluate("read_db", {}).rule.name == "first"
        finally:
            os.unlink(f)

    def test_default_deny_fallback(self):
        f = write_policy("- name: allow-reads\n  action: allow\n  tool: read_db")
        try:
            e = PolicyEngine(f)
            result = e.evaluate("unknown_tool", {})
            assert result.decision == "block"
            assert "No matching" in result.reason
        finally:
            os.unlink(f)

    def test_missing_file_raises(self):
        with pytest.raises(FileNotFoundError):
            PolicyEngine("/nonexistent/path.yaml")

    def test_invalid_yaml_raises(self):
        f = tempfile.NamedTemporaryFile(
            mode="w", suffix=".yaml", delete=False, encoding="utf-8"
        )
        f.write("not_rules: true\n")
        f.close()
        try:
            with pytest.raises(ValueError, match="Invalid policy file"):
                PolicyEngine(f.name)
        finally:
            os.unlink(f.name)
