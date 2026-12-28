import { existsSync, readdirSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = resolve(fileURLToPath(new URL('..', import.meta.url)));
export const PROJETO_DEMO = 'demo-cidade-alerta';
export const FIREBASE = join(RAIZ, 'node_modules/firebase-tools/lib/bin/firebase.js');

/** Usa o Java portátil de .ferramentas/, se existir; senão, o do sistema (precisa ser 21 ou mais novo). */
export function ambiente() {
  const env = { ...process.env, FIREBASE_CLI_DISABLE_UPDATE_CHECK: '1', FUNCTIONS_DISCOVERY_TIMEOUT: '60' };
  const pasta = join(RAIZ, '.ferramentas/jre');
  const versao = existsSync(pasta) ? readdirSync(pasta)[0] : null;
  if (versao) {
    const chave = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH';
    env.JAVA_HOME = join(pasta, versao);
    env[chave] = join(env.JAVA_HOME, 'bin') + delimiter + env[chave];
  }
  return env;
}
