import { describe, expect, it, vi } from 'vitest';
import { checkAuth, INVALID_PRIVATE_KEY_MESSAGE, isValidPrivateKey, PRIVATE_KEY_REGEX, resolveAuthMode } from '../src/auth.js';

// Dummy keys: never a real wallet
const VALID_KEY = `0x${'a1'.repeat(32)}`;

describe('private key format', () => {
  it('accepts 0x followed by 64 hex characters, in any case', () => {
    expect(isValidPrivateKey(VALID_KEY)).toBe(true);
    expect(isValidPrivateKey(`0x${'A1'.repeat(32)}`)).toBe(true);
    expect(PRIVATE_KEY_REGEX.test(VALID_KEY)).toBe(true);
  });

  it.each([
    ['empty', ''],
    ['no 0x prefix', 'a1'.repeat(32)],
    ['uppercase 0X prefix', `0X${'a1'.repeat(32)}`],
    ['63 hex characters', `0x${'a1'.repeat(32).slice(1)}`],
    ['65 hex characters', `0x${'a1'.repeat(32)}f`],
    ['a non-hex character', `0x${'a1'.repeat(31)}g1`],
    ['surrounding spaces', ` ${VALID_KEY} `],
    ['a Studio API key', 'tpt_live_0123456789abcdef'],
    ['a wallet address', '0xD33906178569f35EFF2E1665A14b06b455fF531F'],
  ])('rejects a key with %s', (_label, key) => {
    expect(isValidPrivateKey(key)).toBe(false);
  });
});

describe('resolveAuthMode', () => {
  it('returns NONE without any key', () => {
    expect(resolveAuthMode()).toEqual({ type: 'NONE' });
  });

  it('ignores blank values', () => {
    vi.stubEnv('TAG_PER_TRACK_API_KEY', '   ');
    vi.stubEnv('WALLET_PRIVATE_KEY', '  ');
    expect(resolveAuthMode()).toEqual({ type: 'NONE' });
  });

  it('prefers the Studio API key over a wallet, trimmed', () => {
    vi.stubEnv('TAG_PER_TRACK_API_KEY', '  tpt_live_test  ');
    vi.stubEnv('WALLET_PRIVATE_KEY', VALID_KEY);
    expect(resolveAuthMode()).toEqual({ type: 'API_KEY', apiKey: 'tpt_live_test' });
  });

  it('reads WALLET_PRIVATE_KEY first, then the legacy names', () => {
    const other = `0x${'b2'.repeat(32)}`;
    vi.stubEnv('TAG_PER_TRACK_PRIVATE_KEY', other);
    expect(resolveAuthMode()).toEqual({ type: 'PRIVATE_KEY', privateKey: other });

    vi.stubEnv('PRIVATE_KEY', ` ${VALID_KEY} `);
    expect(resolveAuthMode()).toEqual({ type: 'PRIVATE_KEY', privateKey: VALID_KEY });

    vi.stubEnv('WALLET_PRIVATE_KEY', other);
    expect(resolveAuthMode()).toEqual({ type: 'PRIVATE_KEY', privateKey: other });
  });
});

describe('checkAuth', () => {
  it('reports a missing account', () => {
    expect(checkAuth()).toMatchObject({ ok: false, reason: 'missing' });
  });

  it('refuses a malformed private key without quoting it', () => {
    const badKey = '0x1234deadbeef';
    vi.stubEnv('WALLET_PRIVATE_KEY', badKey);
    const check = checkAuth();
    expect(check).toEqual({ ok: false, reason: 'invalid_private_key', message: INVALID_PRIVATE_KEY_MESSAGE });
    expect(INVALID_PRIVATE_KEY_MESSAGE).not.toContain(badKey);
  });

  it('accepts a well-formed private key', () => {
    vi.stubEnv('WALLET_PRIVATE_KEY', VALID_KEY);
    expect(checkAuth()).toEqual({ ok: true, auth: { type: 'PRIVATE_KEY', privateKey: VALID_KEY } });
  });

  it('ignores a malformed private key when a Studio API key is set', () => {
    vi.stubEnv('WALLET_PRIVATE_KEY', 'not-a-key');
    vi.stubEnv('TAG_PER_TRACK_API_KEY', 'tpt_live_test');
    expect(checkAuth()).toEqual({ ok: true, auth: { type: 'API_KEY', apiKey: 'tpt_live_test' } });
  });
});
