import { randomBytes } from 'node:crypto';
import { CATEGORIAS } from '@shared/categorias';
import { DIAS_CHAVE_PERGUNTA, perguntaSeguinte } from '@shared/regras';
import { plural } from '@shared/texto';
import { STATUS_ATIVOS, type Aparelho } from '@shared/tipos';
import { resumoDaChave } from '../acoes/moradores';
import { entregar, esquecerInscricoes, type Entregar } from '../base/avisos';
import { banco } from '../base/banco';
import { registrar } from '../base/erro';
import { alterar, type Interna } from '../base/ocorrencias';

const HORA = 3_600_000;

/** Marca a rodada antes de enviar: se a tarefa rodar duas vezes, a segunda não encontra nada a fazer. */
async function abrirRodada(cidadeId: string, id: string, agora: number): Promise<Interna | null> {
  const { r } = await alterar(cidadeId, id, async (tx, oc) => {
    // Alguém pode ter relatado, fechado ou ocultado entre a busca e agora
    if (!oc.visivel || !STATUS_ATIVOS.includes(oc.status) || oc.perguntarEm > agora) return null;
    const cat = CATEGORIAS[oc.categoria];
    // Prestes a encerrar por prazo: a resposta chegaria com o relato já fechado
    const vencida = agora - oc.ultimoRelatoEm >= cat.horasSemRelato * HORA;
    const vaiEncerrar = vencida && (oc.status === 'aberta' || cat.modo === 'interrupcao');
    await tx.mudar('UPDATE ocorrencias SET perguntar_em = ?, perguntada_em = ? WHERE id = ?', [
      perguntaSeguinte(oc.categoria, oc.ultimoRelatoEm, agora), vaiEncerrar ? oc.perguntadaEm : agora, id,
    ]);
    return vaiEncerrar ? null : oc;
  });
  return r;
}

async function perguntar(cidadeId: string, id: string, agora: number, enviar: Entregar): Promise<number> {
  const oc = await abrirRodada(cidadeId, id, agora);
  if (!oc) return 0;
  const cat = CATEGORIAS[oc.categoria];
  const pessoas = await banco.linhas<Aparelho & { uid: string }>(
    `SELECT i.uid, i.endpoint, i.p256dh, i.auth FROM confirmacoes c JOIN inscricoes i ON i.uid = c.uid AND i.cidade_id = ?
     WHERE c.ocorrencia_id = ? AND c.relatou = 1 AND c.resolvido = 0 AND i.perguntas = 1`,
    [cidadeId, id],
  );
  if (!pessoas.length) return 0;

  const dizem = oc.votosResolvido
    ? `${plural(oc.votosResolvido, 'pessoa já disse', 'pessoas já disseram')} que sim.`
    : 'Sua resposta atualiza o mapa.';
  const comum = {
    titulo: cat.pergunta,
    corpo: `${cat.problema}, ${oc.bairroNome}. ${dizem}`,
    caminho: `/${cidadeId}/ocorrencia/${id}`,
    etiqueta: `${id}_pergunta`,
    sim: cat.acaoResolvido,
    nao: 'Ainda não',
  };
  const comChave = pessoas.map((p) => ({ ...p, chave: randomBytes(32).toString('base64url') }));
  const expira = agora + DIAS_CHAVE_PERGUNTA * 24 * HORA;
  await banco.mudar('INSERT INTO perguntas (hash, cidade_id, ocorrencia_id, uid, expira_em) VALUES ?', [
    comChave.map((p) => [resumoDaChave(p.chave), cidadeId, id, p.uid, expira]),
  ]);
  const sumiram = await enviar(
    comChave.map((p) => ({ aparelho: p, dados: { ...comum, chave: p.chave }, validade: Math.min(cat.perguntarAposH, 72) * 3600 })),
  );
  await esquecerInscricoes(cidadeId, pessoas.filter((_, i) => sumiram[i]).map((p) => p.uid));
  return pessoas.length;
}

/**
 * Pergunta "já voltou?" a quem relatou e ainda não disse que acabou. Ninguém precisa conferir relato por relato:
 * a resposta fecha a ocorrência ou renova o prazo dela.
 */
export async function perguntarParadas(agora = Date.now(), enviar: Entregar = entregar): Promise<{ ocorrencias: number; pessoas: number }> {
  const vencidas = await banco.linhas<{ id: string; cidade_id: string }>(
    'SELECT id, cidade_id FROM ocorrencias WHERE visivel = 1 AND status IN (?) AND perguntar_em <= ? ORDER BY perguntar_em LIMIT 100',
    [STATUS_ATIVOS, agora],
  );
  let pessoas = 0;
  for (const v of vencidas)
    // Uma ocorrência com problema não pode calar as outras
    pessoas += await perguntar(v.cidade_id, v.id, agora, enviar).catch((erro) => {
      registrar('error', 'Falha ao perguntar', { ocorrencia: v.id, erro: String(erro) });
      return 0;
    });
  return { ocorrencias: vencidas.length, pessoas };
}
