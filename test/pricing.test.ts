import { describe, expect, it, vi } from 'vitest';
import { paymentModeFor, pricingNote } from '../src/pricing.js';
import { resolveAuthMode } from '../src/auth.js';

describe('paymentModeFor', () => {
  it('maps each auth mode to its payment unit', () => {
    expect(paymentModeFor('API_KEY')).toBe('studio_credits');
    expect(paymentModeFor('PRIVATE_KEY')).toBe('x402_usdc');
    expect(paymentModeFor('NONE')).toBe('unconfigured');
  });

  it('follows the key found in the environment', () => {
    expect(paymentModeFor(resolveAuthMode().type)).toBe('unconfigured');

    vi.stubEnv('WALLET_PRIVATE_KEY', `0x${'ab'.repeat(32)}`);
    expect(paymentModeFor(resolveAuthMode().type)).toBe('x402_usdc');

    // The Studio API key wins over a wallet
    vi.stubEnv('TAG_PER_TRACK_API_KEY', 'tpt_live_test');
    expect(paymentModeFor(resolveAuthMode().type)).toBe('studio_credits');
  });
});

describe('pricingNote', () => {
  it('speaks only in studio credits with an API key', () => {
    const note = pricingNote('studio_credits');
    expect(note).toContain('1 studio credit per track');
    expect(note).toContain('2 studio credits with lyrics');
    expect(note).not.toMatch(/USDC|x402/);
  });

  it('speaks only in USDC with a wallet', () => {
    const note = pricingNote('x402_usdc');
    expect(note).toContain('0.15 USDC per track');
    expect(note).toContain('0.25 USDC with lyrics');
    expect(note).toContain('x402');
    expect(note).not.toContain('studio credit');
  });

  it('names both ways to pay when nothing is configured', () => {
    const note = pricingNote('unconfigured');
    expect(note).toContain('1 studio credit per track');
    expect(note).toContain('TAG_PER_TRACK_API_KEY');
    expect(note).toContain('0.15 USDC');
    expect(note).toContain('WALLET_PRIVATE_KEY');
  });
});
