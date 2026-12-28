import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FIREBASE, RAIZ, ambiente } from './comum.mjs';

/**
 * Roda os testes contra emuladores próprios, em outras portas e outro projeto,
 * para não mexer nos dados de desenvolvimento.
 *   npm run test:integracao -- ocorrencias    (só um arquivo)
 */
const portas = { auth: 9209, functions: 5211, firestore: 8288, storage: 9219, hosting: 5155 };
const config = JSON.parse(readFileSync(join(RAIZ, 'firebase.json'), 'utf8'));
config.functions.forEach((f) => delete f.predeploy);
config.hosting.public = '.teste-hosting';
config.emulators = {
  ...Object.fromEntries(Object.entries(portas).map(([k, port]) => [k, { port }])),
  ui: { enabled: false },
  hub: { port: 4441 },
  logging: { port: 4541 },
  singleProjectMode: true,
};
const arquivo = join(RAIZ, 'firebase.teste.json');
writeFileSync(arquivo, JSON.stringify(config));
mkdirSync(join(RAIZ, '.teste-hosting'), { recursive: true });
copyFileSync(join(RAIZ, 'index.html'), join(RAIZ, '.teste-hosting/index.html'));

// O emulador do Storage usa sempre a mesma pasta temporária e a apaga ao sair. Sem uma só dos testes,
// eles derrubariam as fotos do ambiente de desenvolvimento aberto ao mesmo tempo.
const temporaria = mkdtempSync(join(tmpdir(), 'cidade-alerta-teste-'));
const env = {
  ...ambiente(),
  URL_PUBLICA: `http://127.0.0.1:${portas.hosting}`,
  CI: '1',
  TEMP: temporaria,
  TMP: temporaria,
  TMPDIR: temporaria,
};
const build = spawn(process.execPath, ['build.mjs'], { cwd: join(RAIZ, 'functions'), env, stdio: 'inherit' });
build.on('exit', (c) => {
  if (c) process.exit(c);
  const vitest = `node ${JSON.stringify(join(RAIZ, 'node_modules/vitest/vitest.mjs'))} run --project integracao ${process.argv.slice(2).join(' ')}`;
  const p = spawn(
    process.execPath,
    [FIREBASE, 'emulators:exec', '--config', arquivo, '--project', 'demo-cidade-alerta-teste', vitest],
    { cwd: RAIZ, env, stdio: 'inherit' },
  );
  p.on('exit', (codigo) => {
    if (existsSync(arquivo)) rmSync(arquivo);
    rmSync(join(RAIZ, '.teste-hosting'), { recursive: true, force: true });
    try {
      rmSync(temporaria, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Um programa ainda segura um arquivo: a pasta é temporária e pode ficar
    }
    process.exit(codigo ?? 1);
  });
});
