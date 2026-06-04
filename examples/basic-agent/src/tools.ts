import type Anthropic from '@anthropic-ai/sdk';

// ── Mock Tool Implementations ───────────────────────────────────────────────
// These pretend to do real things. In a real agent you'd call a real database,
// email service, or payment processor here.

export const tools = {
  async read_db(params: Record<string, unknown>): Promise<unknown> {
    const { table, id } = params as { table: string; id: number };
    console.log(`   [read_db] Reading ${table} row ${id}...`);
    return { id, name: 'Alice', email: 'alice@company.com', role: 'user' };
  },

  async delete_record(params: Record<string, unknown>): Promise<unknown> {
    const { table, id } = params as { table: string; id: number };
    console.log(`   [delete_record] Deleting ${table} row ${id}...`);
    return { deleted: true, table, id };
  },

  async send_email(params: Record<string, unknown>): Promise<unknown> {
    const { to, subject } = params as { to: string; subject: string };
    console.log(`   [send_email] Sending "${subject}" to ${to}...`);
    return { sent: true, messageId: 'msg_' + Math.random().toString(36).slice(2) };
  },

  async process_payment(params: Record<string, unknown>): Promise<unknown> {
    const { amount, currency, recipient } = params as {
      amount: number;
      currency: string;
      recipient: string;
    };
    console.log(`   [process_payment] Processing ${currency} ${amount} to ${recipient}...`);
    return { txId: 'tx_' + Math.random().toString(36).slice(2), status: 'complete' };
  },
};

// ── Claude Tool Schemas ─────────────────────────────────────────────────────
// These tell Claude what each tool does and what parameters it takes.

export const toolDefinitions: Anthropic.Tool[] = [
  {
    name: 'read_db',
    description: 'Read a single record from the database by table and ID.',
    input_schema: {
      type: 'object',
      properties: {
        table: { type: 'string', description: 'The table to read from, e.g. "users"' },
        id:    { type: 'number', description: 'The record ID to look up' },
      },
      required: ['table', 'id'],
    },
  },
  {
    name: 'delete_record',
    description: 'Permanently delete a record from the database.',
    input_schema: {
      type: 'object',
      properties: {
        table: { type: 'string', description: 'The table to delete from' },
        id:    { type: 'number', description: 'The record ID to delete' },
      },
      required: ['table', 'id'],
    },
  },
  {
    name: 'send_email',
    description: 'Send an email to a recipient.',
    input_schema: {
      type: 'object',
      properties: {
        to:      { type: 'string', description: 'Recipient email address' },
        subject: { type: 'string', description: 'Email subject line' },
        body:    { type: 'string', description: 'Email body text' },
      },
      required: ['to', 'subject', 'body'],
    },
  },
  {
    name: 'process_payment',
    description: 'Process a payment to a recipient.',
    input_schema: {
      type: 'object',
      properties: {
        amount:    { type: 'number', description: 'Payment amount in the given currency' },
        currency:  { type: 'string', description: 'Currency code, e.g. "USD"' },
        recipient: { type: 'string', description: 'Name or account of the recipient' },
      },
      required: ['amount', 'currency', 'recipient'],
    },
  },
];
