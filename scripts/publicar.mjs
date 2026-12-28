import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { FIREBASE, RAIZ, ambiente } from './comum.mjs';

/** Confere a configuração antes de publicar: sem ela, o site iria ao ar em branco. */
const ler = (arquivo) => (existsSync(join(RAIZ, arquivo)) ? parseEnv(readFileSync(join(RAIZ, arquivo), 'utf8')) : null);
const site = ler('.env.production');
const funcoes = ler('functions/.env');
const erros = [];

if (!site) erros.push('Falta .env.production (copie de .env.example).');
else {
  const vazias = [
    'VITE_FIREBASE_API_KEY',
    'VITE_FIREBASE_AUTH_DOMAIN',
    'VITE_FIREBASE_PROJECT_ID',
    'VITE_FIREBASE_STORAGE_BUCKET',
    'VITE_FIREBASE_MESSAGING_SENDER_ID',
    'VITE_FIREBASE_APP_ID',
  ].filter((c) => !site[c]);
  if (vazias.length) erros.push(`Preencha em .env.production: ${vazias.join(', ')}.`);
  if (site.VITE_USAR_EMULADOR === 'true') erros.push('VITE_USAR_EMULADOR precisa ser false em .env.production.');
  if (!site.VITE_APPCHECK_CHAVE && funcoes?.APP_CHECK_OBRIGATORIO !== 'false')
    erros.push('Falta VITE_APPCHECK_CHAVE: sem ela, as funções recusam todos os registros.');
  if (!site.VITE_FCM_VAPID) console.warn('Aviso: sem VITE_FCM_VAPID, as notificações ficam desligadas.');
}

if (erros.length) {
  console.error(`Nada foi publicado.\n- ${erros.join('\n- ')}`);
  process.exit(1);
}

const rodar = (args) => {
  const { status } = spawnSync(process.execPath, args, { cwd: RAIZ, env: ambiente(), stdio: 'inherit' });
  if (status) process.exit(status);
};
rodar(['node_modules/typescript/bin/tsc', '-p', 'tsconfig.json']);
rodar(['node_modules/typescript/bin/tsc', '-p', 'tsconfig.sw.json']);
rodar(['node_modules/typescript/bin/tsc', '-p', 'functions/tsconfig.json']);
rodar(['node_modules/vite/bin/vite.js', 'build']);
rodar([FIREBASE, 'deploy', '--project', site.VITE_FIREBASE_PROJECT_ID, ...process.argv.slice(2)]);
