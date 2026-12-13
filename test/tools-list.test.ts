import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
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

describe('tools/call with a malformed private key', () => {
  const BAD_KEY = '0x1234deadbeef';
  let demoFolder: string;

  beforeAll(() => {
    demoFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'tpt-mcp-test-'));
    // Not real audio: a dry run only lists the files, it never decodes nor uploads them
    fs.writeFileSync(path.join(demoFolder, 'Some Artist - Some Title.mp3'), Buffer.alloc(16));
  });

  afterAll(() => {
    fs.rmSync(demoFolder, { recursive: true, force: true });
  });

  const errorText = (result: Awaited<ReturnType<typeof client.callTool>>) =>
    (result.content as Array<{ type: string; text: string }>)[0].text;

  it.each([
    ['analyze_audio', { fileUrl: 'https://example.invalid/a.mp3' }],
    ['analyze_audio_with_lyrics', { fileUrl: 'https://example.invalid/a.mp3' }],
    ['analyze_audio_batch', { fileUrls: ['https://example.invalid/a.mp3', 'https://example.invalid/b.mp3'] }],
    ['triage_demo_folder', { folderPath: '<tmp>' }],
    ['triage_demo_folder', { folderPath: '<tmp>', dryRun: true }],
  ])('%s %j is refused before any request', async (name, args) => {
    vi.stubEnv('WALLET_PRIVATE_KEY', BAD_KEY);
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const callArgs = { ...args, ...('folderPath' in args ? { folderPath: demoFolder } : {}) };

    const result = await client.callTool({ name, arguments: callArgs });

    expect(result.isError).toBe(true);
    expect(errorText(result)).toMatch(/Invalid wallet private key/);
    expect(errorText(result)).not.toContain(BAD_KEY);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('still lets a dry run through when no account is configured', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const result = await client.callTool({
      name: 'triage_demo_folder',
      arguments: { folderPath: demoFolder, dryRun: true, lookupArtists: false },
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.isError).toBeFalsy();
    expect(JSON.parse((result.content as Array<{ text: string }>)[0].text)).toMatchObject({ totalFiles: 1, analyzed: 0 });
  });
});
