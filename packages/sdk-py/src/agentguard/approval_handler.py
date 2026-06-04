import json
from typing import Any


class ApprovalHandler:
    """
    Pauses execution and asks a human whether to allow a tool call.
    Uses input() — which blocks until the user types something.

    In tests, inject an on_approval function into ToolInterceptor to bypass this.
    """

    async def prompt(self, tool_name: str, params: dict[str, Any]) -> bool:
        params_str = json.dumps(params, indent=2)
        sep = "─" * 50
        print(f"\n{sep}")
        print("  ⚠️  APPROVAL REQUIRED")
        print(sep)
        print(f"  Tool:   {tool_name}")
        print(f"  Params: {params_str}")
        print(sep)

        answer = input("  Approve this tool call? (y/n): ").strip().lower()
        print(sep + "\n")

        return answer in ("y", "yes")
