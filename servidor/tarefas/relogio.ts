import { horaDePerguntar } from '@shared/regras';
import { banco } from '../base/banco';
import { registrar } from '../base/erro';
import { apagarVencidos, encerrarParadas } from './limpeza';
import { perguntarParadas } from './perguntas';

const MINUTO = 60_000;
const TAREFAS: { nome: string; cada: number; fazer: () => Promise<unknown> }[] = [
  // O que venceu à noite espera até as 8h
  { nome: 'perguntar', cada: 15 * MINUTO, fazer: async () => horaDePerguntar(Date.now()) && perguntarParadas() },
  { nome: 'encerrar', cada: 60 * MINUTO, fazer: () => encerrarParadas() },
  { nome: 'apagar-vencidos', cada: 60 * MINUTO, fazer: () => apagarVencidos() },
];

let rodando = false;
/**
 * Roda o que já passou da hora. O horário fica no banco: se a hospedagem desligar o site por falta de visitas, as tarefas
 * atrasadas rodam assim que ele religar, e dois processos nunca fazem a mesma.
 */
export async function rodarTarefas(): Promise<void> {
  if (rodando) return;
  rodando = true;
  try {
    for (const t of TAREFAS) {
      const agora = Date.now();
      await banco.mudar('INSERT IGNORE INTO tarefas (nome, proxima_em) VALUES (?, 0)', [t.nome]);
      const minha = await banco.mudar('UPDATE tarefas SET proxima_em = ? WHERE nome = ? AND proxima_em <= ?', [agora + t.cada, t.nome, agora]);
      if (minha) await t.fazer().catch((erro) => registrar('error', `Falha na tarefa ${t.nome}`, { erro: String(erro) }));
    }
  } catch (erro) {
    registrar('error', 'Tarefas não rodaram', { erro: String(erro) });
  } finally {
    rodando = false;
  }
}
