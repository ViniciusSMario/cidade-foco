import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { FIREBASE, PROJETO_DEMO, RAIZ, ambiente } from './comum.mjs';

/** Sobe os emuladores. Os dados são salvos em .dados-emulador/ ao encerrar com Ctrl+C. */
const dados = join(RAIZ, '.dados-emulador');
const args = [FIREBASE, 'emulators:start', '--project', PROJETO_DEMO, '--export-on-exit', dados];
if (existsSync(join(dados, 'firebase-export-metadata.json'))) args.push('--import', dados);
const p = spawn(process.execPath, args, { cwd: RAIZ, env: ambiente(), stdio: 'inherit' });
process.on('SIGINT', () => undefined); // o Firebase recebe o Ctrl+C e salva antes de sair
p.on('exit', (c) => process.exit(c ?? 0));
