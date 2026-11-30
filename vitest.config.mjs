import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
    testTimeout: 15000,
    // `expect.poll` waits 1 s by default, sized for this machine; a cold
    // Chromium on the Windows runner took longer to show the consent banner
    // (PR #105, 2026-11-30). Sized for a loaded runner (AIKB/testing.md).
    expect: { poll: { timeout: 10000 } },
    coverage: {
      provider: 'v8',
      include: ['lib/**'],
    },
  },
})
