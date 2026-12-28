import { build, context } from 'esbuild';

/** Junta src/ e ../shared num arquivo só, porque o deploy envia apenas a pasta functions/. */
const opcoes = {
  entryPoints: ['src/index.ts'],
  outfile: 'lib/index.js',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  packages: 'external',
  sourcemap: true,
  alias: { '@shared': '../shared' },
  logLevel: 'info',
};

if (process.argv.includes('--watch')) {
  const ctx = await context(opcoes);
  await ctx.watch();
} else {
  await build(opcoes);
}
