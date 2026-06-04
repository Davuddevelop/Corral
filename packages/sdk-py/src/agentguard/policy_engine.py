import fnmatch
import yaml
from .condition_evaluator import evaluate_condition
from .types import PolicyConfig, PolicyDecision, PolicyRule


class PolicyEngine:
    """
    Loads policy rules from a YAML file and evaluates tool calls against them.
    Rules are checked top-to-bottom; the first match wins.
    """

    def __init__(self, policy_path: str) -> None:
        with open(policy_path, "r", encoding="utf-8") as f:
            data = yaml.safe_load(f)

        if not isinstance(data, dict) or not isinstance(data.get("rules"), list):
            raise ValueError(
                f'Invalid policy file at "{policy_path}": '
                'expected a "rules" list at the top level'
            )

        self._rules: list[PolicyRule] = [
            PolicyRule(
                name=r["name"],
                action=r["action"],
                tool=r["tool"],
                condition=r.get("condition"),
                reason=r.get("reason"),
            )
            for r in data["rules"]
        ]

    def evaluate(self, tool_name: str, params: dict) -> PolicyDecision:
        """Returns the first matching policy decision for the given tool call."""
        for rule in self._rules:
            if not fnmatch.fnmatch(tool_name, rule.tool):
                continue
            if rule.condition:
                try:
                    if not evaluate_condition(rule.condition, params):
                        continue
                except Exception as exc:
                    raise ValueError(
                        f'Error evaluating condition "{rule.condition}" '
                        f'for rule "{rule.name}": {exc}'
                    ) from exc

            return PolicyDecision(
                decision=rule.action,
                rule=rule,
                reason=rule.reason or f'Policy rule "{rule.name}" matched',
            )

        # Defensive fallback
        fallback = PolicyRule(
            name="__default_deny__",
            action="block",
            tool="*",
            reason="No matching policy rule found — blocked by default",
        )
        return PolicyDecision(
            decision="block",
            rule=fallback,
            reason="No matching policy rule found — blocked by default",
        )

    def get_rules(self) -> list[PolicyRule]:
        return list(self._rules)
