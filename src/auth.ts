/**
 * Authentication mode, resolved lazily from the environment on every call.
 *
 * Priority 1: TAG_PER_TRACK_API_KEY (Studio SaaS credits, zero-crypto)
 * Priority 2: WALLET_PRIVATE_KEY (x402 USDC micro-payments on Base), also read from the
 * legacy PRIVATE_KEY and TAG_PER_TRACK_PRIVATE_KEY names.
 *
 * The private key never leaves the machine: it only signs the x402 payment locally.
 */
export type AuthMode =
  | { type: 'API_KEY'; apiKey: string }
  | { type: 'PRIVATE_KEY'; privateKey: string }
  | { type: 'NONE' };

/** EVM private key: "0x" followed by 64 hex characters. */
export const PRIVATE_KEY_REGEX = /^0x[a-fA-F0-9]{64}$/;

export function isValidPrivateKey(value: string): boolean {
  return PRIVATE_KEY_REGEX.test(value);
}

export function resolveAuthMode(): AuthMode {
  const apiKey = process.env.TAG_PER_TRACK_API_KEY;
  if (apiKey && apiKey.trim()) {
    return { type: 'API_KEY', apiKey: apiKey.trim() };
  }

  const privateKey =
    process.env.WALLET_PRIVATE_KEY ||
    process.env.PRIVATE_KEY ||
    process.env.TAG_PER_TRACK_PRIVATE_KEY;
  if (privateKey && privateKey.trim()) {
    return { type: 'PRIVATE_KEY', privateKey: privateKey.trim() };
  }

  return { type: 'NONE' };
}
