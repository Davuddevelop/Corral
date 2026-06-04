import * as readline from 'node:readline';

export class ApprovalHandler {
  /**
   * Pauses execution and asks a human whether to allow a tool call.
   * Prints the tool name and parameters clearly so the human can make
   * an informed decision. Returns true for approval, false to deny.
   *
   * Note: In tests, inject an `onApproval` function into ToolInterceptor
   * instead of using this class — it avoids blocking on stdin.
   */
  async prompt(
    toolName: string,
    params: Record<string, unknown>,
  ): Promise<boolean> {
    const paramsStr = JSON.stringify(params, null, 2)
      .split('\n')
      .map((line, i) => (i === 0 ? line : `  ${line}`))
      .join('\n');

    console.log('\n' + '─'.repeat(50));
    console.log('  ⚠️  APPROVAL REQUIRED');
    console.log('─'.repeat(50));
    console.log(`  Tool:   ${toolName}`);
    console.log(`  Params: ${paramsStr}`);
    console.log('─'.repeat(50));

    const answer = await this.ask('  Approve this tool call? (y/n): ');

    console.log('─'.repeat(50) + '\n');

    return answer.trim().toLowerCase() === 'y' ||
           answer.trim().toLowerCase() === 'yes';
  }

  private ask(question: string): Promise<string> {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    return new Promise((resolve) => {
      rl.question(question, (answer) => {
        rl.close();
        resolve(answer);
      });
    });
  }
}
