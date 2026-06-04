"""
Safely evaluates condition strings like:
  "amount > 500"
  "to.includes('external.com')"
  "amount > 500 and currency == 'USD'"

No eval() is used. Hand-written recursive descent parser.
"""

from __future__ import annotations
from typing import Any


# ── Tokenizer ─────────────────────────────────────────────────────────────────

class Token:
    __slots__ = ("type", "value")

    def __init__(self, type_: str, value: Any = None) -> None:
        self.type  = type_
        self.value = value

    def __repr__(self) -> str:
        return f"Token({self.type!r}, {self.value!r})"


def tokenize(text: str) -> list[Token]:
    tokens: list[Token] = []
    i = 0

    while i < len(text):
        ch = text[i]

        if ch in (" ", "\t"):
            i += 1
            continue

        # Single-quoted string
        if ch == "'":
            i += 1
            s = ""
            while i < len(text) and text[i] != "'":
                s += text[i]
                i += 1
            i += 1  # skip closing quote
            tokens.append(Token("string", s))
            continue

        # Number
        if ch.isdigit():
            num = ""
            while i < len(text) and (text[i].isdigit() or text[i] == "."):
                num += text[i]
                i += 1
            tokens.append(Token("number", float(num)))
            continue

        # Identifier or keyword
        if ch.isalpha() or ch == "_":
            word = ""
            while i < len(text) and (text[i].isalnum() or text[i] == "_"):
                word += text[i]
                i += 1
            if word in ("and", "or"):
                tokens.append(Token("logical", word))
            else:
                tokens.append(Token("identifier", word))
            continue

        # Two-character operators
        two = text[i:i+2]
        if two in (">=", "<=", "==", "!="):
            tokens.append(Token("op", two))
            i += 2
            continue

        # Single-character operators
        if ch == ">":   tokens.append(Token("op", ">")); i += 1; continue
        if ch == "<":   tokens.append(Token("op", "<")); i += 1; continue
        if ch == ".":   tokens.append(Token("dot"));     i += 1; continue
        if ch == "(":   tokens.append(Token("lparen"));  i += 1; continue
        if ch == ")":   tokens.append(Token("rparen"));  i += 1; continue

        raise ValueError(f"Unexpected character in condition: {ch!r} at position {i}")

    return tokens


# ── Parser ─────────────────────────────────────────────────────────────────────

class Parser:
    def __init__(self, tokens: list[Token], params: dict[str, Any]) -> None:
        self._tokens = tokens
        self._params = params
        self._pos    = 0

    def _peek(self) -> Token | None:
        return self._tokens[self._pos] if self._pos < len(self._tokens) else None

    def _consume(self) -> Token:
        t = self._tokens[self._pos]
        self._pos += 1
        return t

    def parse(self) -> bool:
        result = self._parse_or()
        if self._pos < len(self._tokens):
            raise ValueError(f"Unexpected token at position {self._pos}")
        return result

    def _parse_or(self) -> bool:
        left = self._parse_and()
        while (t := self._peek()) and t.type == "logical" and t.value == "or":
            self._consume()
            right = self._parse_and()
            left  = left or right
        return left

    def _parse_and(self) -> bool:
        left = self._parse_comparison()
        while (t := self._peek()) and t.type == "logical" and t.value == "and":
            self._consume()
            right = self._parse_comparison()
            left  = left and right
        return left

    def _parse_comparison(self) -> bool:
        left = self._parse_value()
        t    = self._peek()
        if t is None or t.type != "op":
            return bool(left)
        self._consume()
        right = self._parse_value()

        op = t.value
        if op == ">":  return float(left) >  float(right)  # type: ignore[arg-type]
        if op == "<":  return float(left) <  float(right)  # type: ignore[arg-type]
        if op == ">=": return float(left) >= float(right)  # type: ignore[arg-type]
        if op == "<=": return float(left) <= float(right)  # type: ignore[arg-type]
        if op == "==": return left == right
        if op == "!=": return left != right
        raise ValueError(f"Unknown operator: {op!r}")

    def _parse_value(self) -> Any:
        t = self._consume()

        if t.type == "number":     return t.value
        if t.type == "string":     return t.value

        if t.type == "identifier":
            param_val = self._params.get(t.value)

            # Method call: identifier.method(arg)
            if (dot := self._peek()) and dot.type == "dot":
                self._consume()  # eat '.'
                method_tok = self._consume()
                if method_tok.type != "identifier":
                    raise ValueError("Expected method name after '.'")
                self._consume()  # eat '('

                arg: str | None = None
                if (a := self._peek()) and a.type == "string":
                    arg = self._consume().value
                self._consume()  # eat ')'

                if not isinstance(param_val, str):
                    return False

                method = method_tok.value
                if method == "includes":   return arg is not None and arg in param_val
                if method == "startsWith": return arg is not None and param_val.startswith(arg)
                if method == "endsWith":   return arg is not None and param_val.endswith(arg)
                raise ValueError(
                    f"Unknown string method: {method!r}. "
                    "Supported: includes, startsWith, endsWith"
                )

            return param_val

        raise ValueError(f"Unexpected token type: {t.type!r}")


# ── Public API ────────────────────────────────────────────────────────────────

def evaluate_condition(condition: str, params: dict[str, Any]) -> bool:
    """
    Safely evaluates a condition string against tool parameters.

    Examples:
        evaluate_condition("amount > 500", {"amount": 1000})  → True
        evaluate_condition("to.includes('external')", {"to": "user@external.com"})  → True
    """
    tokens = tokenize(condition)
    parser = Parser(tokens, params)
    return parser.parse()
