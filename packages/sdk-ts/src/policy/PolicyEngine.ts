import * as fs from 'node:fs';
import * as yaml from 'js-yaml';
import { evaluateCondition } from './ConditionEvaluator.js';
import type { PolicyConfig, PolicyDecision, PolicyRule } from './types.js';

export class PolicyEngine {
  private rules: PolicyRule[];

  /**
   * Creates a new PolicyEngine by reading and parsing a policy.yaml file.
   * Throws immediately if the file is missing or the YAML is invalid —
   * this is intentional: you want to catch config errors at startup.
   */
  constructor(policyPath: string) {
    const raw = fs.readFileSync(policyPath, 'utf-8');
    const parsed = yaml.load(raw) as PolicyConfig;

    if (!parsed || !Array.isArray(parsed.rules)) {
      throw new Error(
        `Invalid policy file at "${policyPath}": expected a "rules" array at the top level`,
      );
    }

    this.rules = parsed.rules;
  }

  /**
   * Evaluates a tool call against the loaded policy rules.
   *
   * Rules are checked top-to-bottom. The FIRST matching rule wins.
   * A rule matches when:
   *   1. The tool name matches the rule's tool pattern (exact or wildcard)
   *   2. If the rule has a condition, the condition evaluates to true
   *
   * @returns a PolicyDecision describing what should happen to this tool call
   */
  evaluate(
    toolName: string,
    params: Record<string, unknown>,
  ): PolicyDecision {
    for (const rule of this.rules) {
      if (!this.matchesPattern(toolName, rule.tool)) continue;

      if (rule.condition) {
        try {
          if (!evaluateCondition(rule.condition, params)) continue;
        } catch (err) {
          throw new Error(
            `Error evaluating condition "${rule.condition}" for rule "${rule.name}": ${(err as Error).message}`,
          );
        }
      }

      return {
        decision: rule.action,
        rule,
        reason: rule.reason ?? `Policy rule "${rule.name}" matched`,
      };
    }

    // No rule matched — defensive fallback
    return {
      decision: 'block',
      rule: {
        name: '__default_deny__',
        action: 'block',
        tool: '*',
        reason: 'No matching policy rule found — blocked by default',
      },
      reason: 'No matching policy rule found — blocked by default',
    };
  }

  /**
   * Returns all loaded policy rules (useful for the dashboard API).
   */
  getRules(): PolicyRule[] {
    return [...this.rules];
  }

  /**
   * Checks if a tool name matches a pattern.
   * Supports exact matches and wildcards:
   *   "read_db"  matches only "read_db"
   *   "delete_*" matches "delete_record", "delete_user", etc.
   *   "*"        matches everything
   */
  private matchesPattern(toolName: string, pattern: string): boolean {
    // Escape all regex special chars except *, then replace * with .*
    const regexStr =
      '^' +
      pattern
        .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*') +
      '$';
    return new RegExp(regexStr).test(toolName);
  }
}
