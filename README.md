# AgentGuard

**A governance layer for AI agents that take real actions.**

AgentGuard sits between your Claude-powered agent and its tools. Every time the agent tries to call a tool — send an email, delete a record, charge a payment — AgentGuard checks it against your policy first. It either allows it, blocks it, or pauses and asks a human.

Think of it as a **bouncer between your AI and the real world.**

```
Your Agent  →  AgentGuard  →  Your Tools
                  ↓
            checks policy.yaml
                  ↓
            allow / block / ask human
```

---

## Why this exists

AI agents are getting powerful enough to take real actions with real consequences. Sending emails to customers. Deleting database records. Processing payments. The models are good at deciding *what* to do — but there's no built-in way for *you* to set limits on what they're allowed to do.

AgentGuard gives you that control. You write a simple YAML policy file. AgentGuard enforces it. Every decision gets logged to SQLite so you have a full audit trail.

---

## Quick start

```bash
npm install @agentguard/sdk-ts
```

Write a `policy.yaml`:

```yaml
rules:
  - name: allow-reads
    action: allow
    tool: read_*

  - name: block-deletes
    action: block
    tool: delete_*
    reason: "Deletions require manual review"

  - name: large-payment-approval
    action: require_approval
    tool: process_payment
    condition: "amount > 500"
    reason: "Payments over $500 need a human to approve"

  - name: default-deny
    action: block
    tool: "*"
    reason: "Not in policy — blocked by default"
```

Wrap your tool calls:

```typescript
import { ToolInterceptor, PolicyViolationError, ApprovalDeniedError } from '@agentguard/sdk-ts';

const guard = new ToolInterceptor({ policyPath: './policy.yaml' });

try {
  const result = await guard.processToolCall(
    'process_payment',
    { amount: 1000, currency: 'USD', recipient: 'Alice' },
    async (params) => paymentAPI.charge(params)
  );
} catch (err) {
  if (err instanceof PolicyViolationError) {
    console.log('Blocked:', err.reason);
  }
  if (err instanceof ApprovalDeniedError) {
    console.log('Human said no.');
  }
}
```

That's it. AgentGuard checks the policy, prompts for approval if needed, runs the tool if approved, and writes everything to `agentguard-audit.db`.

---

## What the output looks like

```
→ Claude wants to call: read_db({"table":"users","id":42})
  ✅ ALLOWED — result: {"id":42,"name":"Alice"}

→ Claude wants to call: delete_record({"table":"logs","id":99})
  🚫 BLOCKED — Deletions require manual review

→ Claude wants to call: process_payment({"amount":1000,"currency":"USD"})

──────────────────────────────────────────────────
  ⚠️  APPROVAL REQUIRED
──────────────────────────────────────────────────
  Tool:   process_payment
  Params: { "amount": 1000, "currency": "USD" }
──────────────────────────────────────────────────
  Approve this tool call? (y/n): y
  ✅ APPROVED — result: {"txId":"tx_abc123","status":"complete"}
```

---

## Policy rules

Each rule has four fields:

| Field | Required | What it does |
|-------|----------|--------------|
| `name` | yes | Identifier shown in logs |
| `action` | yes | `allow`, `block`, or `require_approval` |
| `tool` | yes | Tool name or wildcard pattern (`delete_*`, `*`) |
| `condition` | no | Expression evaluated against tool params |
| `reason` | no | Human-readable message shown in logs |

Rules are evaluated **top-to-bottom**. The first matching rule wins. Always put a `default-deny "*"` rule last.

### Condition expressions

Conditions let a single rule apply only when certain parameters match:

```yaml
condition: "amount > 500"
condition: "amount > 500 and currency == 'USD'"
condition: "to.includes('external.com')"
condition: "name.startsWith('admin')"
```

Supported:
- **Comparisons:** `>` `<` `>=` `<=` `==` `!=`
- **String methods:** `.includes()` `.startsWith()` `.endsWith()`
- **Logical:** `and` `or`

No `eval()` — these are parsed with a hand-written expression engine, so there's zero injection risk.

---

## API reference

### `ToolInterceptor`

```typescript
const guard = new ToolInterceptor({
  policyPath: './policy.yaml',       // required
  dbPath: './agentguard-audit.db',   // optional, default shown
  onApproval: async (tool, params) => true,  // optional — override the CLI prompt
});

// Wrap any tool call
const result = await guard.processToolCall(toolName, params, toolFn);

// Read recent audit log entries
const entries = guard.getAuditEntries(limit?: number);

// Close the database when your agent finishes
guard.close();
```

### `PolicyEngine` (standalone)

```typescript
import { PolicyEngine } from '@agentguard/sdk-ts';

const engine = new PolicyEngine('./policy.yaml');
const { decision, reason, rule } = engine.evaluate('send_email', { to: 'alice@example.com' });
// decision: 'allow' | 'block' | 'require_approval'
```

### `AuditLogger` (standalone)

```typescript
import { AuditLogger } from '@agentguard/sdk-ts';

const logger = new AuditLogger('./agentguard-audit.db');
const entries = logger.getEntries({ limit: 50, decision: 'blocked' });
const stats = logger.getStats();
// { total: 42, allowed: 30, blocked: 8, pending: 2, approved: 1, denied: 1 }
```

---

## Using with Claude

AgentGuard works with the Anthropic SDK's agentic loop:

```typescript
import Anthropic from '@anthropic-ai/sdk';
import { ToolInterceptor, PolicyViolationError } from '@agentguard/sdk-ts';

const client = new Anthropic();
const guard = new ToolInterceptor({ policyPath: './policy.yaml' });

// Inside your tool call handling loop:
for (const block of response.content) {
  if (block.type !== 'tool_use') continue;

  try {
    const result = await guard.processToolCall(
      block.name,
      block.input as Record<string, unknown>,
      (params) => myTools[block.name](params)
    );
    // Send result back to Claude
  } catch (err) {
    if (err instanceof PolicyViolationError) {
      // Tell Claude it was blocked — it can explain to the user
    }
  }
}
```

See [`examples/basic-agent/`](./examples/basic-agent/) for a complete working demo.

---

## Dashboard

Run a local web dashboard to explore the audit log:

```bash
npm run dev:dashboard
```

Then open [http://localhost:5173](http://localhost:5173).

Shows:
- **Audit log** — every tool call with its decision, reason, and duration
- **Policies** — your active rules at a glance
- **Stats** — totals by decision type

---

## Python SDK

A Python port is in [`packages/sdk-py/`](./packages/sdk-py/).

```python
from agentguard import ToolInterceptor, ToolInterceptorOptions
from agentguard.errors import PolicyViolationError

guard = ToolInterceptor(ToolInterceptorOptions(policy_path='./policy.yaml'))

try:
    result = await guard.process_tool_call('send_email', params, email_fn)
except PolicyViolationError as e:
    print(f'Blocked: {e.reason}')
```

---

## Run the example

```bash
git clone https://github.com/Davuddevelop/Corral
cd Corral
npm install
export ANTHROPIC_API_KEY=sk-ant-...
npm run example
```

You'll see an agent try all four actions (read, delete, external email, large payment) and hit each type of policy outcome.

---

## Project structure

```
agentguard/
  packages/
    sdk-ts/          # TypeScript SDK
    sdk-py/          # Python SDK
    dashboard/       # React + Vite audit dashboard
  examples/
    basic-agent/     # Demo agent with 4 tools
```

---

## Contributing

This project is new and open to contributions. If you're building AI agents and find something missing, open an issue — feature requests from real users are the most useful thing right now.

---

## License

MIT
