# AgentGuard — Developer Reference

## What this project does
AgentGuard is a governance middleware library. It sits between a Claude-powered
AI agent and its tools. Every tool call passes through AgentGuard first — it
checks a policy rulebook and either allows, blocks, or pauses for human approval.

## Package structure
- `packages/sdk-ts/`   — TypeScript SDK (primary)
- `packages/sdk-py/`   — Python SDK (lower priority)
- `packages/dashboard/` — React+Vite local audit dashboard
- `examples/basic-agent/` — Demo with 4 mock tools

## Key commands
```
npm install                    # install all workspaces
npm run build                  # build all packages
npm test                       # run all tests
npm run dev:dashboard          # start dashboard (UI + API server)
npm run example                # run the basic-agent demo
```

## Architecture
Data flow: Agent → ToolInterceptor → PolicyEngine → (AuditLogger + ApprovalHandler) → Tool

## Gotchas
- `better-sqlite3` requires native compilation; prebuild-install handles Node 22 automatically
- vitest.config.ts uses `pool: 'forks'` — required for native module compatibility
- `ApprovalHandler` uses readline; inject `onApproval` in tests to bypass it
- Tailwind v4 uses CSS-first config: `@import "tailwindcss"` in CSS, no tailwind.config.js
- Policy rules are evaluated top-to-bottom; first match wins
- Always put the `default-deny "*"` rule last in policy.yaml
- Use `.js` extensions in TypeScript imports (required for Node16 module resolution)
