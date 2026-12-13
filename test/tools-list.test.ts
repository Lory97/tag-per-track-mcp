import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/ajv';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { server } from '../src/server.js';

// Written out on purpose instead of imported from server.ts: a change of hint must break this test.
const PAID = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true };
const EXPECTED_HINTS: Record<string, typeof PAID> = {
  analyze_audio: PAID,
  analyze_audio_with_lyrics: PAID,
  analyze_audio_batch: PAID,
  triage_demo_folder: PAID,
  lookup_artist_stats: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
};

const client = new Client({ name: 'tools-list-test', version: '0.0.0' });

async function listTools(): Promise<Tool[]> {
  // The client parses the answer with the SDK's ListToolsResultSchema: annotations are type-checked too
  return (await client.listTools()).tools;
}

beforeAll(async () => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
});

afterAll(async () => {
  await client.close();
});

describe('tools/list', () => {
  it('returns the 5 tools', async () => {
    const tools = await listTools();
    expect(tools.map(t => t.name).sort()).toEqual(Object.keys(EXPECTED_HINTS).sort());
  });

  it('gives every tool a title and the four behaviour hints', async () => {
    for (const tool of await listTools()) {
      const { title, ...hints } = tool.annotations ?? {};
      expect(typeof title, `${tool.name} title`).toBe('string');
      expect(title!.trim().length, `${tool.name} title`).toBeGreaterThan(0);
      expect(hints, `${tool.name} hints`).toEqual(EXPECTED_HINTS[tool.name]);
    }
  });

  it('gives every tool a valid JSON Schema of type object', async () => {
    const validator = new AjvJsonSchemaValidator();
    for (const tool of await listTools()) {
      expect(tool.inputSchema.type, tool.name).toBe('object');
      // Compiling checks the schema against the JSON Schema meta-schema
      expect(() => validator.getValidator(tool.inputSchema as never), tool.name).not.toThrow();
    }
  });

  it('enforces the required arguments', async () => {
    const validator = new AjvJsonSchemaValidator();
    const schemaOf = async (name: string) => (await listTools()).find(t => t.name === name)!.inputSchema as never;

    const triage = validator.getValidator(await schemaOf('triage_demo_folder'));
    expect(triage({ folderPath: '/tmp/demos', dryRun: true }).valid).toBe(true);
    expect(triage({ dryRun: true }).valid).toBe(false);

    const lookup = validator.getValidator(await schemaOf('lookup_artist_stats'));
    expect(lookup({ artist_name: 'Some Artist' }).valid).toBe(true);
    expect(lookup({}).valid).toBe(false);

    const analyze = validator.getValidator(await schemaOf('analyze_audio'));
    expect(analyze({ filePath: '/tmp/a.mp3', audioType: 'instrumental' }).valid).toBe(true);
    expect(analyze({ filePath: '/tmp/a.mp3', audioType: 'spoken' }).valid).toBe(false);
  });

  it('states prices in the unit of the configured account', async () => {
    const describeAnalyze = async () => (await listTools()).find(t => t.name === 'analyze_audio')!.description!;

    vi.stubEnv('TAG_PER_TRACK_API_KEY', 'tpt_live_test');
    const withApiKey = await describeAnalyze();
    expect(withApiKey).toContain('studio credit');
    expect(withApiKey).not.toContain('USDC');

    vi.stubEnv('TAG_PER_TRACK_API_KEY', '');
    vi.stubEnv('WALLET_PRIVATE_KEY', `0x${'ab'.repeat(32)}`);
    const withWallet = await describeAnalyze();
    expect(withWallet).toContain('USDC');
    expect(withWallet).not.toContain('studio credit');

    vi.stubEnv('WALLET_PRIVATE_KEY', '');
    const unconfigured = await describeAnalyze();
    expect(unconfigured).toContain('TAG_PER_TRACK_API_KEY');
    expect(unconfigured).toContain('WALLET_PRIVATE_KEY');
  });
});
