#!/usr/bin/env node

// Must stay the first import: server.ts reads API_URL / API_BASE_URL when it is loaded.
import './env.js';
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { isValidPrivateKey, resolveAuthMode } from './auth.js';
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
      console.error(
        "[Tag-per-Track MCP] Warning: The provided private key does not match the 66-character hex format starting with '0x'."
      );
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
