import { describe, expect, it, vi } from 'vitest';
import { INVALID_PRIVATE_KEY_MESSAGE } from '../src/auth.js';
import {
  analyzeAudio,
  APPROVED_USDC_CONTRACTS,
  assertApprovedAsset,
  assertPinnedRecipient,
  assertWithinSpendingCap,
  buildTrackHints,
  getMaxSpendingCap,
  isAccountLevelFailure,
  PINNED_PLATFORM_WALLET,
} from '../src/x402.js';

const BASE_USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const OTHER_ADDRESS = '0x000000000000000000000000000000000000dEaD';

describe('buildTrackHints', () => {
  it('returns nothing for a bare source', () => {
    expect(buildTrackHints({ filePath: '/tmp/a.mp3' })).toEqual({});
  });

  it('trims artist and title and drops blank ones', () => {
    expect(buildTrackHints({ artist: '  Some Artist ', trackTitle: ' Some Title  ' }))
      .toEqual({ artist: 'Some Artist', trackTitle: 'Some Title' });
    expect(buildTrackHints({ artist: '   ', trackTitle: '' })).toEqual({});
  });

  it("sends only an explicit audio type, never 'auto'", () => {
    expect(buildTrackHints({ audioType: 'auto' })).toEqual({});
    expect(buildTrackHints({ audioType: 'vocal' })).toEqual({ audioType: 'vocal' });
    expect(buildTrackHints({ audioType: 'instrumental' })).toEqual({ audioType: 'instrumental' });
  });
});

describe('pinned payment terms', () => {
  it('accepts the pinned platform wallet, whatever its case', () => {
    expect(() => assertPinnedRecipient(PINNED_PLATFORM_WALLET)).not.toThrow();
    expect(() => assertPinnedRecipient(PINNED_PLATFORM_WALLET.toLowerCase())).not.toThrow();
  });

  it('refuses any other payTo address', () => {
    expect(() => assertPinnedRecipient(OTHER_ADDRESS)).toThrow(/Divergent receiving wallet address/);
    expect(() => assertPinnedRecipient('')).toThrow(/Divergent receiving wallet address/);
  });

  it('follows PLATFORM_WALLET when it is set', () => {
    vi.stubEnv('PLATFORM_WALLET', OTHER_ADDRESS);
    expect(() => assertPinnedRecipient(OTHER_ADDRESS)).not.toThrow();
    expect(() => assertPinnedRecipient(PINNED_PLATFORM_WALLET)).toThrow(/Divergent receiving wallet address/);
  });

  it('accepts only the approved USDC contracts', () => {
    expect(APPROVED_USDC_CONTRACTS.has(BASE_USDC.toLowerCase())).toBe(true);
    expect(() => assertApprovedAsset(BASE_USDC)).not.toThrow();
    expect(() => assertApprovedAsset(OTHER_ADDRESS)).toThrow(/Unrecognized asset contract/);
  });
});

describe('MAX_SPENDING_USDC cap', () => {
  const DEFAULT_CAP = 500_000n; // 0.50 USDC, 6 decimals

  it('defaults to 0.50 USDC', () => {
    expect(getMaxSpendingCap()).toBe(DEFAULT_CAP);
  });

  it('reads a positive amount in USDC', () => {
    vi.stubEnv('MAX_SPENDING_USDC', '2');
    expect(getMaxSpendingCap()).toBe(2_000_000n);
    vi.stubEnv('MAX_SPENDING_USDC', '0.25');
    expect(getMaxSpendingCap()).toBe(250_000n);
  });

  it.each(['abc', '0', '-1', 'NaN', 'Infinity', '-Infinity'])(
    'falls back to the default for %s',
    (value) => {
      vi.stubEnv('MAX_SPENDING_USDC', value);
      expect(getMaxSpendingCap()).toBe(DEFAULT_CAP);
    }
  );

  it('lets through a payment up to the cap and refuses one above it', () => {
    expect(() => assertWithinSpendingCap(150_000n)).not.toThrow(); // 0.15 USDC, one track
    expect(() => assertWithinSpendingCap(250_000n)).not.toThrow(); // 0.25 USDC, with lyrics
    expect(() => assertWithinSpendingCap(DEFAULT_CAP)).not.toThrow();
    expect(() => assertWithinSpendingCap(DEFAULT_CAP + 1n)).toThrow(/\[Security Guard\]/);
  });

  it('applies a lower configured cap', () => {
    vi.stubEnv('MAX_SPENDING_USDC', '0.10');
    expect(() => assertWithinSpendingCap(100_000n)).not.toThrow();
    expect(() => assertWithinSpendingCap(150_000n)).toThrow(/exceeds your maximum spending limit of 0\.1000 USDC/);
  });

  it('keeps the default cap when the configured value is invalid', () => {
    vi.stubEnv('MAX_SPENDING_USDC', 'abc');
    expect(() => assertWithinSpendingCap(1_000_000n)).toThrow(/maximum spending limit of 0\.5000 USDC/);
  });
});

describe('malformed private key', () => {
  const OFFLINE_API = 'http://127.0.0.1:9/api/analyze';

  it('is refused before any request', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    await expect(
      analyzeAudio({ fileUrl: 'https://example.invalid/a.mp3' }, { type: 'PRIVATE_KEY', privateKey: '0x1234' }, OFFLINE_API)
    ).rejects.toThrow(/Invalid wallet private key/);
    await expect(analyzeAudio('https://example.invalid/a.mp3', 'not-a-key', OFFLINE_API))
      .rejects.toThrow(/Invalid wallet private key/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('stops a batch at the first track', () => {
    expect(isAccountLevelFailure(INVALID_PRIVATE_KEY_MESSAGE)).toBe(true);
  });
});
