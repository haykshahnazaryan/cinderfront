import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@cf\/shared\/(.*)$/, replacement: at('./shared/src/') + '$1' },
      { find: /^@cf\/maps\/(.*)$/, replacement: at('./maps/src/') + '$1' },
      { find: '@cf/maps', replacement: at('./maps/src/index.ts') },
      { find: '@cf/weapons', replacement: at('./weapons/src/index.ts') },
      { find: '@cf/characters', replacement: at('./characters/src/index.ts') },
      { find: '@cf/audio', replacement: at('./audio/src/index.ts') },
    ],
  },
  test: { include: ['tests/unit/**/*.test.ts'], testTimeout: 120_000, hookTimeout: 60_000 },
});
