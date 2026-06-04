import { describe, expect, it, vi } from 'vitest';
import { ApprovalHandler } from '../src/approval/ApprovalHandler.js';

// Mock readline so tests don't block waiting on stdin
vi.mock('node:readline', () => ({
  createInterface: vi.fn(),
}));

async function testApproval(answer: string): Promise<boolean> {
  const readline = await import('node:readline');
  (readline.createInterface as ReturnType<typeof vi.fn>).mockReturnValueOnce({
    question: vi.fn((_prompt: string, cb: (a: string) => void) => cb(answer)),
    close: vi.fn(),
  });

  const handler = new ApprovalHandler();
  return handler.prompt('test_tool', { foo: 'bar' });
}

describe('ApprovalHandler', () => {
  it('returns true when user inputs "y"', async () => {
    expect(await testApproval('y')).toBe(true);
  });

  it('returns true when user inputs "yes"', async () => {
    expect(await testApproval('yes')).toBe(true);
  });

  it('returns true for uppercase "Y"', async () => {
    expect(await testApproval('Y')).toBe(true);
  });

  it('returns false when user inputs "n"', async () => {
    expect(await testApproval('n')).toBe(false);
  });

  it('returns false when user inputs empty string', async () => {
    expect(await testApproval('')).toBe(false);
  });

  it('returns false for any other input', async () => {
    expect(await testApproval('maybe')).toBe(false);
    expect(await testApproval('1')).toBe(false);
  });
});
