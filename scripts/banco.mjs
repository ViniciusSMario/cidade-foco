import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { createConnection } from 'node:net';
import { join, resolve } from 'node:path';
import mysql from 'mysql2/promise';

/** Usa o MySQL que já estiver no computador: o de MYSQLD, o do Laragon ou o do sistema. */
function acharMysqld() {
  if (process.env.MYSQLD) return process.env.MYSQLD;
  const laragon = 'C:/laragon/bin/mysql';
  const versoes = existsSync(laragon) ? readdirSync(laragon).filter((v) => existsSync(join(laragon, v, 'bin/mysqld.exe'))) : [];
  return versoes.length ? join(laragon, versoes.sort().at(-1), 'bin/mysqld.exe') : 'mysqld';
}

const portaAberta = (porta) =>
  new Promise((ok) => {
    const c = createConnection({ port: porta, host: '127.0.0.1' });
    c.once('connect', () => (c.destroy(), ok(true)));
    c.once('error', () => ok(false));
  });

async function desligar(processo, porta) {
  if (processo.exitCode !== null) return;
  const saiu = new Promise((ok) => processo.once('exit', ok));
  try {
    const c = await mysql.createConnection({ host: '127.0.0.1', port: porta, user: 'root', connectTimeout: 3000 });
    c.on('error', () => undefined); // a conexão cai junto com o banco
    await c.query('SHUTDOWN');
  } catch {
    // O Ctrl+C chega a todos os programas da janela: o MySQL já pode estar se desligando sozinho
  }
  const demorou = setTimeout(() => processo.kill(), 15_000);
  await saiu;
  clearTimeout(demorou);
}

/** Fechar a janela no X pode deixar o MySQL vivo. Só o desliga se for o deste projeto, com esta pasta de dados. */
async function encerrarSobra(pasta, porta) {
  const emUso = new Error(`A porta ${porta} está em uso por outro programa. Feche-o e tente de novo.`);
  const c = await mysql.createConnection({ host: '127.0.0.1', port: porta, user: 'root', connectTimeout: 3000 }).catch(() => Promise.reject(emUso));
  c.on('error', () => undefined);
  const [[{ dados }]] = await c.query('SELECT @@datadir dados');
  if (resolve(dados) !== resolve(pasta)) throw emUso;
  await c.query('SHUTDOWN');
  for (let i = 0; i < 50 && (await portaAberta(porta)); i++) await new Promise((r) => setTimeout(r, 200));
}

/**
 * Banco só de desenvolvimento e de testes. Tem pasta de dados própria e só atende este computador,
 * então não mexe nos outros bancos do Laragon.
 */
export async function ligarBanco({ pasta, porta }) {
  if (await portaAberta(porta)) await encerrarSobra(pasta, porta);
  const mysqld = acharMysqld();
  if (!existsSync(join(pasta, 'mysql.ibd'))) {
    mkdirSync(pasta, { recursive: true });
    const r = spawnSync(mysqld, ['--no-defaults', '--initialize-insecure', `--datadir=${pasta}`], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`O MySQL não pôde ser preparado.\n${r.error?.message ?? r.stderr}`);
  }
  const processo = spawn(
    mysqld,
    ['--no-defaults', `--datadir=${pasta}`, `--port=${porta}`, '--bind-address=127.0.0.1', '--mysqlx=OFF', '--skip-log-bin',
      '--performance-schema=OFF', '--innodb-buffer-pool-size=64M', '--innodb-flush-log-at-trx-commit=2', '--console',
      // No Windows o MySQL abre um segundo processo, que ficaria vivo depois de desligar o primeiro
      ...(process.platform === 'win32' ? ['--no-monitor'] : [])],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  let saida = '';
  processo.stderr.on('data', (d) => (saida = (saida + d).slice(-4000)));
  for (let i = 0; i < 150; i++) {
    if (processo.exitCode !== null) throw new Error(`O MySQL não ligou.\n${saida}`);
    if (await portaAberta(porta)) return { processo, desligar: () => desligar(processo, porta) };
    await new Promise((r) => setTimeout(r, 200));
  }
  processo.kill();
  throw new Error(`O MySQL demorou demais para ligar.\n${saida}`);
}
