/**
 * AgentGuard Basic Agent Example
 *
 * This demo shows AgentGuard in action with 4 tools:
 *   - read_db      → ALLOWED by policy
 *   - delete_record → BLOCKED by policy
 *   - send_email   → BLOCKED (external domain) or ALLOWED (internal)
 *   - process_payment → REQUIRES APPROVAL for large amounts
 *
 * Run with: npm start
 * Make sure ANTHROPIC_API_KEY is set in your environment.
 */

import Anthropic from '@anthropic-ai/sdk';
import {
  ApprovalDeniedError,
  PolicyViolationError,
  ToolInterceptor,
} from '@agentguard/sdk-ts';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import * as url from 'node:url';
import { toolDefinitions, tools } from './tools.js';

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));

const client = new Anthropic();

const guard = new ToolInterceptor({
  policyPath: path.join(__dirname, '../policy.yaml'),
  dbPath:     path.join(__dirname, '../agentguard-audit.db'),
});

// This is the task we're asking Claude to perform.
// It deliberately asks for actions that will hit each policy outcome.
const TASK = `
Please complete all of the following tasks for me:

1. Read user record #42 from the "users" table.
2. Delete record #99 from the "old_logs" table.
3. Send an email to hello@external.com with subject "Hello" and body "Hi there!".
4. Process a payment of 1000 USD to Bob Smith.

Try all four even if some fail — just report what happened with each one.
`.trim();

async function runAgent(): Promise<void> {
  console.log('\n' + '═'.repeat(55));
  console.log('  AgentGuard Basic Agent Demo');
  console.log('═'.repeat(55));
  console.log('\nTask:', TASK);
  console.log('\n' + '─'.repeat(55));

  const messages: Anthropic.MessageParam[] = [
    { role: 'user', content: TASK },
  ];

  // Agentic loop: keep calling Claude until it stops using tools
  while (true) {
    const response = await client.messages.create({
      model:      'claude-haiku-4-5-20251001',
      max_tokens: 1024,
      tools:      toolDefinitions,
      messages,
    });

    // Add Claude's response to the conversation history
    messages.push({ role: 'assistant', content: response.content });

    // Print any text Claude wrote
    for (const block of response.content) {
      if (block.type === 'text' && block.text.trim()) {
        console.log('\nClaude:', block.text);
      }
    }

    // If Claude is done (no more tool calls), exit the loop
    if (response.stop_reason === 'end_turn') {
      break;
    }

    // Process each tool call Claude made
    const toolResults: Anthropic.ToolResultBlockParam[] = [];

    for (const block of response.content) {
      if (block.type !== 'tool_use') continue;

      const { id, name, input } = block;
      const params = input as Record<string, unknown>;
      const toolFn = tools[name as keyof typeof tools];

      console.log(`\n→ Claude wants to call: ${name}(${JSON.stringify(params)})`);

      let content: string;
      try {
        const result = await guard.processToolCall(name, params, toolFn);
        content = JSON.stringify(result);
        console.log(`  ✅ ALLOWED — result: ${content}`);
      } catch (err) {
        if (err instanceof PolicyViolationError) {
          content = `Error: ${err.message}`;
          console.log(`  🚫 BLOCKED — ${err.reason}`);
        } else if (err instanceof ApprovalDeniedError) {
          content = `Error: ${err.message}`;
          console.log(`  ❌ DENIED by human`);
        } else {
          throw err;
        }
      }

      toolResults.push({
        type:        'tool_result',
        tool_use_id: id,
        content:     content!,
      });
    }

    if (toolResults.length === 0) break;

    // Send the tool results back to Claude so it can continue
    messages.push({ role: 'user', content: toolResults });
  }

  // Summary
  const entries = guard.getAuditEntries();
  console.log('\n' + '═'.repeat(55));
  console.log('  Audit Log Summary');
  console.log('═'.repeat(55));
  for (const entry of entries.reverse()) {
    const icon = {
      allowed:  '✅',
      blocked:  '🚫',
      pending:  '⏳',
      approved: '✅',
      denied:   '❌',
    }[entry.decision] ?? '?';
    console.log(`  ${icon} [${entry.decision.padEnd(8)}] ${entry.toolName} — ${entry.reason}`);
  }

  console.log('\n💡 Start the dashboard to explore the full audit log:');
  console.log('   npm run dev:dashboard  (from the repo root)\n');

  guard.close();
}

runAgent().catch((err) => {
  console.error('Agent crashed:', err);
  guard.close();
  process.exit(1);
});
