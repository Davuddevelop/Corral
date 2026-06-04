class PolicyViolationError(Exception):
    def __init__(self, tool_name: str, reason: str, rule_name: str) -> None:
        super().__init__(
            f'Tool "{tool_name}" was blocked by policy rule "{rule_name}": {reason}'
        )
        self.tool_name = tool_name
        self.reason = reason
        self.rule_name = rule_name


class ApprovalDeniedError(Exception):
    def __init__(self, tool_name: str, rule_name: str) -> None:
        super().__init__(
            f'Tool "{tool_name}" was denied by human approval (rule: "{rule_name}")'
        )
        self.tool_name = tool_name
        self.rule_name = rule_name
