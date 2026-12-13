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

/** Never quotes the key itself. Avoid "payment" / "balance": the analyze handler reads them as a funding problem. */
export const INVALID_PRIVATE_KEY_HINT =
  "Invalid wallet private key (WALLET_PRIVATE_KEY, PRIVATE_KEY or TAG_PER_TRACK_PRIVATE_KEY): expected '0x' followed by 64 hex characters (66 characters in all). " +
  "Fix the key in your MCP configuration, or use a Studio API key (TAG_PER_TRACK_API_KEY).";

/** Returned by a refused tool call. */
export const INVALID_PRIVATE_KEY_MESSAGE = `${INVALID_PRIVATE_KEY_HINT} No request was sent and nothing was charged.`;

export const MISSING_AUTH_MESSAGE =
  "Error: No authentication configured for Tag-per-Track. Please define either TAG_PER_TRACK_API_KEY (from https://tag-per-track.cloud) or WALLET_PRIVATE_KEY in your MCP configuration.";

export type UsableAuth = Exclude<AuthMode, { type: 'NONE' }>;

export type AuthCheck =
  | { ok: true; auth: UsableAuth }
  | { ok: false; reason: 'missing' | 'invalid_private_key'; message: string };

/**
 * Says whether the configured account can pay for an analysis. A malformed private key is refused
 * here, before any request, instead of failing at signing time after the first call to the API.
 */
export function checkAuth(auth: AuthMode = resolveAuthMode()): AuthCheck {
  if (auth.type === 'NONE') {
    return { ok: false, reason: 'missing', message: MISSING_AUTH_MESSAGE };
  }
  if (auth.type === 'PRIVATE_KEY' && !isValidPrivateKey(auth.privateKey)) {
    return { ok: false, reason: 'invalid_private_key', message: INVALID_PRIVATE_KEY_MESSAGE };
  }
  return { ok: true, auth };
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
