/**
 * ConditionEvaluator — safely evaluates condition strings like:
 *   "amount > 500"
 *   "to.includes('external.com')"
 *   "amount > 500 and currency == 'USD'"
 *
 * No eval() is used. This is a hand-written recursive descent parser.
 * The full set of allowed operations is defined right here in this file.
 *
 * Grammar (top = lowest precedence):
 *   expression = or_expr
 *   or_expr    = and_expr ('or' and_expr)*
 *   and_expr   = comparison ('and' comparison)*
 *   comparison = value (op value)?
 *   value      = number | string | identifier | identifier '.' method '(' string? ')'
 *   op         = '>' | '<' | '>=' | '<=' | '==' | '!='
 */

// --- Tokenizer ---

type Token =
  | { type: 'number'; value: number }
  | { type: 'string'; value: string }
  | { type: 'identifier'; value: string }
  | { type: 'op'; value: string }
  | { type: 'logical'; value: 'and' | 'or' }
  | { type: 'dot' }
  | { type: 'lparen' }
  | { type: 'rparen' };

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    // Skip whitespace
    if (input[i] === ' ' || input[i] === '\t') {
      i++;
      continue;
    }

    // Single-quoted string
    if (input[i] === "'") {
      let str = '';
      i++; // skip opening quote
      while (i < input.length && input[i] !== "'") {
        str += input[i++];
      }
      i++; // skip closing quote
      tokens.push({ type: 'string', value: str });
      continue;
    }

    // Number
    if (/[0-9]/.test(input[i])) {
      let num = '';
      while (i < input.length && /[0-9.]/.test(input[i])) {
        num += input[i++];
      }
      tokens.push({ type: 'number', value: parseFloat(num) });
      continue;
    }

    // Identifier or keyword (and, or)
    if (/[a-zA-Z_]/.test(input[i])) {
      let word = '';
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i])) {
        word += input[i++];
      }
      if (word === 'and' || word === 'or') {
        tokens.push({ type: 'logical', value: word });
      } else {
        tokens.push({ type: 'identifier', value: word });
      }
      continue;
    }

    // Two-character operators: >=, <=, ==, !=
    const twoChar = input.slice(i, i + 2);
    if (['>=', '<=', '==', '!='].includes(twoChar)) {
      tokens.push({ type: 'op', value: twoChar });
      i += 2;
      continue;
    }

    // Single-character operators
    if (input[i] === '>') { tokens.push({ type: 'op', value: '>' }); i++; continue; }
    if (input[i] === '<') { tokens.push({ type: 'op', value: '<' }); i++; continue; }
    if (input[i] === '.') { tokens.push({ type: 'dot' }); i++; continue; }
    if (input[i] === '(') { tokens.push({ type: 'lparen' }); i++; continue; }
    if (input[i] === ')') { tokens.push({ type: 'rparen' }); i++; continue; }

    throw new Error(`Unexpected character in condition: "${input[i]}" at position ${i}`);
  }

  return tokens;
}

// --- Parser ---

class Parser {
  private pos = 0;

  constructor(
    private tokens: Token[],
    private params: Record<string, unknown>,
  ) {}

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private consume(): Token {
    const t = this.tokens[this.pos++];
    if (!t) throw new Error('Unexpected end of condition expression');
    return t;
  }

  parse(): boolean {
    const result = this.parseOr();
    if (this.pos < this.tokens.length) {
      throw new Error(`Unexpected token at position ${this.pos}`);
    }
    return result;
  }

  private parseOr(): boolean {
    let left = this.parseAnd();
    while (this.peek()?.type === 'logical' && (this.peek() as { value: string }).value === 'or') {
      this.consume(); // eat 'or'
      const right = this.parseAnd();
      left = left || right;
    }
    return left;
  }

  private parseAnd(): boolean {
    let left = this.parseComparison();
    while (this.peek()?.type === 'logical' && (this.peek() as { value: string }).value === 'and') {
      this.consume(); // eat 'and'
      const right = this.parseComparison();
      left = left && right;
    }
    return left;
  }

  private parseComparison(): boolean {
    const left = this.parseValue();

    const op = this.peek();
    if (op?.type !== 'op') {
      // No operator — treat as a truthy check
      return Boolean(left);
    }
    this.consume(); // eat operator

    const right = this.parseValue();

    switch (op.value) {
      case '>':  return (left as number) > (right as number);
      case '<':  return (left as number) < (right as number);
      case '>=': return (left as number) >= (right as number);
      case '<=': return (left as number) <= (right as number);
      case '==': return left == right;  // loose equality intentional (5 == '5')
      case '!=': return left != right;
      default: throw new Error(`Unknown operator: ${op.value}`);
    }
  }

  private parseValue(): unknown {
    const t = this.consume();

    if (t.type === 'number') return t.value;
    if (t.type === 'string') return t.value;

    if (t.type === 'identifier') {
      const paramValue = this.params[t.value];

      // Check if this is a method call: identifier.method(arg)
      if (this.peek()?.type === 'dot') {
        this.consume(); // eat '.'
        const methodToken = this.consume();
        if (methodToken.type !== 'identifier') {
          throw new Error(`Expected method name after '.'`);
        }
        this.consume(); // eat '('

        // Optional string argument
        let arg: string | undefined;
        if (this.peek()?.type === 'string') {
          arg = (this.consume() as { value: string }).value;
        }
        this.consume(); // eat ')'

        // Only string methods are supported
        if (typeof paramValue !== 'string') return false;

        switch (methodToken.value) {
          case 'includes':   return arg !== undefined ? paramValue.includes(arg) : false;
          case 'startsWith': return arg !== undefined ? paramValue.startsWith(arg) : false;
          case 'endsWith':   return arg !== undefined ? paramValue.endsWith(arg) : false;
          default:
            throw new Error(`Unknown string method: "${methodToken.value}". Supported: includes, startsWith, endsWith`);
        }
      }

      return paramValue;
    }

    throw new Error(`Unexpected token type: ${t.type}`);
  }
}

// --- Public API ---

/**
 * Safely evaluates a condition string against tool parameters.
 *
 * @param condition - expression like "amount > 500" or "to.includes('external')"
 * @param params    - the tool's input parameters
 * @returns true if the condition matches, false otherwise
 */
export function evaluateCondition(
  condition: string,
  params: Record<string, unknown>,
): boolean {
  const tokens = tokenize(condition);
  const parser = new Parser(tokens, params);
  return parser.parse();
}
