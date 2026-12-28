import { mkdir } from 'node:fs/promises';
import { pool } from './base/banco';
import { EM_PRODUCAO, config } from './base/config';
import { registrar } from './base/erro';
import { prepararBanco } from './base/esquema';
import { terminarFundo } from './base/fundo';
import { semear } from './cidades/semear';
import { criarApp } from './http';
import { rodarTarefas } from './tarefas/relogio';

let pronto = false;

/** Se o banco ainda não responde, o site abre e avisa que está voltando, em vez de cair e religar sem parar. */
async function preparar(): Promise<void> {
  for (let vez = 1; !pronto; vez++) {
    try {
      await mkdir(config.pastaFotos, { recursive: true });
      await prepararBanco();
      if (await semear()) registrar('info', 'Banco novo: primeira cidade criada');
      pronto = true;
    } catch (erro) {
      registrar('error', 'O banco de dados não respondeu', { vez, erro: String(erro) });
      await new Promise((r) => setTimeout(r, Math.min(30_000, 2000 * vez)));
    }
  }
  registrar('info', 'Cidade InFoco no ar', { endereco: config.urlPublica });
  void rodarTarefas();
  setInterval(() => void rodarTarefas(), 60_000).unref();
}

const app = criarApp({ pastaSite: config.pastaSite, pronto: () => pronto });
const porta = /^\d+$/.test(config.porta) ? Number(config.porta) : config.porta;
const servidor = typeof porta === 'number' && !EM_PRODUCAO ? app.listen(porta, '127.0.0.1') : app.listen(porta);
void preparar();

let saindo = false;
async function sair(): Promise<void> {
  if (saindo) return;
  saindo = true;
  setTimeout(() => process.exit(1), 10_000).unref();
  await new Promise((ok) => {
    servidor.close(ok);
    servidor.closeIdleConnections();
  });
  await terminarFundo();
  await pool.end();
  process.exit(0);
}
process.on('SIGTERM', () => void sair());
process.on('SIGINT', () => void sair());
