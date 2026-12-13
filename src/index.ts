#!/usr/bin/env node

// Must stay the first import: server.ts reads API_URL / API_BASE_URL when it is loaded.
import './env.js';
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { INVALID_PRIVATE_KEY_HINT, isValidPrivateKey, resolveAuthMode } from './auth.js';
import { server, packageVersion } from './server.js';

export { resolveAuthMode, type AuthMode } from './auth.js';

function logAuthMode(): void {
  const auth = resolveAuthMode();
  if (auth.type === 'API_KEY') {
    console.error(
      "[Tag-per-Track MCP] Authenticated via Studio API Key (TAG_PER_TRACK_API_KEY). x402 on-chain wallet signing disabled."
    );
  } else if (auth.type === 'PRIVATE_KEY') {
    if (!isValidPrivateKey(auth.privateKey)) {
      // The server still starts (tools stay discoverable), but every paid call is refused with this message
      console.error(`[Tag-per-Track MCP] Error: ${INVALID_PRIVATE_KEY_HINT} Paid tools will refuse every call until it is fixed.`);
    } else {
      console.error(
        "[Tag-per-Track MCP] Authenticated via EVM Wallet (x402 USDC micro-payments on Base)."
      );
    }
  } else {
    console.error(
      "[Tag-per-Track MCP] Notice: Server started without authentication. Tools discovery is active; monetized analysis tools will require TAG_PER_TRACK_API_KEY or WALLET_PRIVATE_KEY when invoked."
    );
  }
}

async function main() {
  logAuthMode();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`[Tag-per-Track MCP] Server started on stdio (v${packageVersion})`);
}

main().catch(error => {
  console.error("[Tag-per-Track MCP] Fatal error:", error);
  process.exit(1);
});
