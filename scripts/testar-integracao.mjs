import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ligarBanco } from './banco.mjs';
import { DADOS, RAIZ, TESTE, criarBanco, esperarServidor, node, terminar, variaveis } from './comum.mjs';

/**
 * Roda os testes contra um banco e um servidor próprios, em outras portas, para não mexer nos dados de desenvolvimento.
 *   npm run test:integracao -- ocorrencias    (só um arquivo)
 */
const env = variaveis('teste', TESTE, { URL_PUBLICA: 'https://teste.exemplo', CHAVE_INSTALACAO: 'chave-de-instalacao-dos-testes' });
rmSync(env.PASTA_FOTOS, { recursive: true, force: true });
// Um site de mentira, para não depender de já ter montado o de verdade
env.PASTA_SITE = join(DADOS, 'site-teste');
mkdirSync(join(env.PASTA_SITE, 'assets'), { recursive: true });
cpSync(join(RAIZ, 'index.html'), join(env.PASTA_SITE, 'index.html'));
writeFileSync(join(env.PASTA_SITE, 'sw.js'), '// teste');
writeFileSync(join(env.PASTA_SITE, 'assets/a.js'), `// ${'teste '.repeat(400)}`);
const banco = await ligarBanco({ pasta: join(DADOS, 'mysql-teste'), porta: TESTE.banco });
let codigo = 1;
let servidor;
try {
  await criarBanco(TESTE.banco, env.BANCO_NOME, { doZero: true });
  if (await terminar(node(['scripts/montar.mjs'], env, { stdio: ['ignore', 'ignore', 'inherit'] }))) throw new Error('O servidor não montou.');
  servidor = node(['pronto/servidor.cjs'], env, { stdio: ['ignore', 'ignore', 'inherit'] });
  await esperarServidor(TESTE.servidor);
  codigo = await terminar(node(['node_modules/vitest/vitest.mjs', 'run', '--project', 'integracao', ...process.argv.slice(2)], env));
} catch (erro) {
  console.error(String(erro));
} finally {
  servidor?.kill();
  await banco.desligar();
}
process.exit(codigo ?? 1);
