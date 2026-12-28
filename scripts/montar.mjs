import { build, context } from 'esbuild';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RAIZ } from './comum.mjs';

/**
 * Junta o servidor em um arquivo só. Formato CommonJS porque algumas hospedagens carregam o arquivo inicial com require().
 */
const opcoes = {
  absWorkingDir: RAIZ,
  entryPoints: ['servidor/index.ts'],
  outfile: join(RAIZ, 'pronto/servidor.cjs'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  packages: 'external',
  alias: { '@shared': './shared' },
  define: { 'import.meta.url': 'enderecoDoArquivo' },
  banner: { js: "const enderecoDoArquivo = require('node:url').pathToFileURL(__filename).href;" },
  logLevel: 'info',
};

/** Monta de novo a cada mudança no código. */
export async function vigiar(aoMontar) {
  const c = await context({ ...opcoes, logLevel: 'warning', plugins: [{ name: 'aviso', setup: (b) => b.onEnd((r) => void (r.errors.length || aoMontar())) }] });
  await c.watch();
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await build(opcoes);
