import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // No test may reach the real API or spend credits: closed local port, no keys.
    env: {
      API_URL: 'http://127.0.0.1:9/api/analyze',
      API_BASE_URL: 'http://127.0.0.1:9/api',
      TAG_PER_TRACK_API_KEY: '',
      WALLET_PRIVATE_KEY: '',
      PRIVATE_KEY: '',
      TAG_PER_TRACK_PRIVATE_KEY: '',
      MAX_SPENDING_USDC: '',
      PLATFORM_WALLET: '',
    },
    unstubEnvs: true,
    restoreMocks: true,
  },
});
