import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const pasta = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const resolve = { alias: { '@shared': pasta('./shared'), '@': pasta('./src') } };

export default defineConfig({
  test: {
    projects: [
      { resolve, test: { name: 'unidade', include: ['testes/unidade/**/*.test.ts'] } },
      { resolve, test: { name: 'integracao', include: ['testes/integracao/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 90_000 } },
    ],
  },
});
