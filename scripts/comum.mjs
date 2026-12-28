import { spawn } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

export const RAIZ = resolve(fileURLToPath(new URL('..', import.meta.url)));
/** Tudo o que o desenvolvimento e os testes gravam fica aqui, fora do Git. */
export const DADOS = join(RAIZ, '.dados');

export const DEV = { site: 5190, servidor: 5111, banco: 3390 };
export const TESTE = { servidor: 5290, banco: 3398 };

/** As mesmas variáveis que a hospedagem recebe, apontando para este computador. */
export const variaveis = (ambiente, portas, extras = {}) => ({
  ...process.env,
  AMBIENTE: ambiente,
  PORT: String(portas.servidor),
  DATABASE_URL: '',
  BANCO_SERVIDOR: '127.0.0.1',
  BANCO_PORTA: String(portas.banco),
  BANCO_USUARIO: 'root',
  BANCO_SENHA: '',
  BANCO_NOME: ambiente === 'teste' ? 'cidade_infoco_teste' : 'cidade_infoco',
  PASTA_FOTOS: join(DADOS, ambiente === 'teste' ? 'fotos-teste' : 'fotos'),
  ...extras,
});

export async function criarBanco(porta, nome, { doZero = false } = {}) {
  const c = await mysql.createConnection({ host: '127.0.0.1', port: porta, user: 'root' });
  if (doZero) await c.query(`DROP DATABASE IF EXISTS \`${nome}\``);
  await c.query(`CREATE DATABASE IF NOT EXISTS \`${nome}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await c.end();
}

export async function esperarServidor(porta, segundos = 40) {
  for (let i = 0; i < segundos * 5; i++) {
    const r = await fetch(`http://127.0.0.1:${porta}/api/saude`).catch(() => null);
    if (r?.ok) return;
    await new Promise((ok) => setTimeout(ok, 200));
  }
  throw new Error('O servidor não ligou a tempo.');
}

export const node = (args, env, opcoes = {}) => spawn(process.execPath, args, { cwd: RAIZ, env, stdio: 'inherit', ...opcoes });
export const terminar = (p) => new Promise((ok) => (p.exitCode === null ? p.once('exit', ok) : ok(p.exitCode)));
