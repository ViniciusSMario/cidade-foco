import { CATEGORIAS, type CategoriaId, type Gravidade, type SituacaoTerreno } from '@shared/categorias';
import { DIAS_GUARDAR_AUTORIA, contarVotos, perguntaAntecipada, perguntaAposRelato } from '@shared/regras';
import {
  STATUS_ATIVOS,
  type ComId,
  type Foto,
  type Ocorrencia,
  type OcorrenciaAdmin,
  type OrigemMudanca,
  type StatusOcorrencia,
} from '@shared/tipos';
import { aoMudarOcorrencia } from '../avisar/ocorrencia';
import { banco, lista, transacao, type Conexao } from './banco';
import { Erro } from './erro';
import { emSegundoPlano, mudou } from './fundo';

/** Como está no banco, com o que nunca sai do servidor. */
export interface Interna extends ComId<OcorrenciaAdmin> {
  perguntarEm: number;
  autorUid: string | null;
  autorRede: string | null;
  mantida: boolean;
}

interface Linha {
  id: string; cidade_id: string; bairro_id: string; bairro_nome: string; categoria: CategoriaId; descricao: string;
  gravidade: Gravidade | null; situacoes: string; lat: number; lng: number; no_ponto: number; status: StatusOcorrencia; visivel: number;
  relatos: number; votos_resolvido: number; denuncias: number; criada_em: number; atualizada_em: number;
  ultimo_relato_em: number; perguntar_em: number; perguntada_em: number | null; resolvida_em: number | null;
  autor_uid: string | null; autor_rede: string | null; mantida: number;
}

const daLinha = (l: Linha): Interna => ({
  id: l.id,
  cidadeId: l.cidade_id,
  bairroId: l.bairro_id,
  bairroNome: l.bairro_nome,
  categoria: l.categoria,
  descricao: l.descricao,
  gravidade: l.gravidade,
  situacoes: lista<SituacaoTerreno>(l.situacoes),
  local: { lat: l.lat, lng: l.lng },
  noPonto: Boolean(l.no_ponto) || CATEGORIAS[l.categoria].modo === 'local',
  status: l.status,
  visivel: Boolean(l.visivel),
  relatos: l.relatos,
  votosResolvido: l.votos_resolvido,
  fotos: [],
  fotosPendentes: 0,
  criadaEm: l.criada_em,
  atualizadaEm: l.atualizada_em,
  ultimoRelatoEm: l.ultimo_relato_em,
  perguntadaEm: l.perguntada_em,
  resolvidaEm: l.resolvida_em,
  denuncias: l.denuncias,
  perguntarEm: l.perguntar_em,
  autorUid: l.autor_uid,
  autorRede: l.autor_rede,
  mantida: Boolean(l.mantida),
});

/** Busca com as fotos. `onde` continua o comando depois de WHERE. */
export async function buscarOcorrencias(onde: string, valores: unknown[], c: Conexao = banco): Promise<Interna[]> {
  const ocs = (await c.linhas<Linha>(`SELECT * FROM ocorrencias WHERE ${onde}`, valores)).map(daLinha);
  if (!ocs.length) return ocs;
  const porId = new Map(ocs.map((o) => [o.id, o]));
  // As do problema primeiro, e as do conserto no fim
  const fotos = await c.linhas<Omit<Foto, 'depois'> & { depois: number; ocorrencia_id: string; aprovada: number }>(
    'SELECT caminho, largura, altura, depois, ocorrencia_id, aprovada FROM fotos WHERE ocorrencia_id IN (?) ORDER BY depois, em, caminho',
    [ocs.map((o) => o.id)],
  );
  for (const { ocorrencia_id, aprovada, depois, ...foto } of fotos) {
    const o = porId.get(ocorrencia_id)!;
    if (aprovada) o.fotos.push({ ...foto, depois: Boolean(depois) });
    else o.fotosPendentes++;
  }
  return ocs;
}
export const buscarOcorrencia = async (cidadeId: string, id: string, c: Conexao = banco): Promise<Interna | undefined> =>
  (await buscarOcorrencias('id = ? AND cidade_id = ?', [id, cidadeId], c))[0];

/** Campo por campo, de propósito: coluna nova no banco não vai parar no site sem alguém decidir. */
export const publica = (o: Interna): ComId<Ocorrencia> => ({
  id: o.id, cidadeId: o.cidadeId, bairroId: o.bairroId, bairroNome: o.bairroNome, categoria: o.categoria,
  descricao: o.descricao, gravidade: o.gravidade, situacoes: o.situacoes, local: o.local, noPonto: o.noPonto, status: o.status,
  visivel: o.visivel, relatos: o.relatos, votosResolvido: o.votosResolvido, fotos: o.fotos, fotosPendentes: o.fotosPendentes,
  criadaEm: o.criadaEm, atualizadaEm: o.atualizadaEm, ultimoRelatoEm: o.ultimoRelatoEm, perguntadaEm: o.perguntadaEm,
  resolvidaEm: o.resolvidaEm,
});
export const paraAdmin = (o: Interna): ComId<OcorrenciaAdmin> => ({ ...publica(o), denuncias: o.denuncias });

export const indisponivel = () => new Erro('nao-encontrado', 'Esta ocorrência não está mais disponível.');
export const jaFechada = () => new Erro('fora-de-hora', 'Esta ocorrência já foi fechada. Se o problema voltou, registre de novo.');

/** Trava o relato, muda e só então avisa quem precisa saber. Toda mudança em um relato passa por aqui. */
export async function alterar<T>(
  cidadeId: string,
  id: string,
  f: (tx: Conexao, oc: Interna) => Promise<T>,
): Promise<{ r: T; oc: Interna }> {
  const { r, antes, depois } = await transacao(async (tx) => {
    await tx.uma('SELECT id FROM ocorrencias WHERE id = ? FOR UPDATE', [id]);
    const antes = await buscarOcorrencia(cidadeId, id, tx);
    if (!antes) throw new Erro('nao-encontrado', 'Ocorrência não encontrada.');
    const r = await f(tx, antes);
    return { r, antes, depois: (await buscarOcorrencia(cidadeId, id, tx))! };
  });
  mudou(cidadeId);
  emSegundoPlano('avisos do relato', () => aoMudarOcorrencia(antes, depois));
  return { r, oc: depois };
}

export const prazoDosDados = (agora: number) => agora + DIAS_GUARDAR_AUTORIA * 86_400_000;

export const anotarHistorico = (tx: Conexao, id: string, de: StatusOcorrencia | null, para: StatusOcorrencia, origem: OrigemMudanca, nota = '') =>
  tx.mudar('INSERT INTO historico (ocorrencia_id, de, para, origem, nota, em) VALUES (?, ?, ?, ?, ?, ?)', [id, de, para, origem, nota, Date.now()]);

/** Muda o status, registra no histórico e agenda a limpeza da autoria. */
export async function mudarStatus(tx: Conexao, oc: Interna, para: StatusOcorrencia, origem: OrigemMudanca, nota = ''): Promise<void> {
  const agora = Date.now();
  const fechou = !STATUS_ATIVOS.includes(para);
  await tx.mudar('UPDATE ocorrencias SET status = ?, atualizada_em = ?, resolvida_em = ?, apagar_autoria_em = ? WHERE id = ?', [
    para, agora, para === 'resolvida' ? agora : null, fechou ? prazoDosDados(agora) : null, oc.id,
  ]);
  if (fechou) {
    // De que rede veio cada voto só serve enquanto o relato está aberto
    await tx.mudar('UPDATE ocorrencias SET autor_rede = NULL, mantida = 0 WHERE id = ?', [oc.id]);
    await tx.mudar('UPDATE confirmacoes SET rede = NULL WHERE ocorrencia_id = ?', [oc.id]);
    await tx.mudar('UPDATE denuncias SET rede = NULL WHERE ocorrencia_id = ?', [oc.id]);
  }
  await anotarHistorico(tx, oc.id, oc.status, para, origem, nota);
}

interface Voto {
  cidadeId: string;
  ocorrenciaId: string;
  uid: string;
  /** De codigoDaRede. */
  rede: string;
}
interface Minha {
  autor: number;
  relatou: number;
  resolvido: number;
}
const minhaDe = (tx: Conexao, v: Voto) =>
  tx.uma<Minha>('SELECT autor, relatou, resolvido FROM confirmacoes WHERE ocorrencia_id = ? AND uid = ?', [v.ocorrenciaId, v.uid]);

async function votosDe(tx: Conexao, id: string, relatos: number) {
  const votos = await tx.linhas<{ rede: string | null; relatou: number }>(
    'SELECT rede, relatou FROM confirmacoes WHERE ocorrencia_id = ? AND resolvido = 1',
    [id],
  );
  return contarVotos(votos.map((v) => ({ rede: v.rede ?? '', relatou: Boolean(v.relatou) })), relatos);
}

/** Soma o relato de mais um morador. Cada pessoa conta uma vez só; quem repete que continua renova o prazo. */
export async function somarRelato(v: Voto) {
  return alterar(v.cidadeId, v.ocorrenciaId, async (tx, oc) => {
    if (!STATUS_ATIVOS.includes(oc.status)) throw jaFechada(); // fechou enquanto este relato chegava
    const antes = await minhaDe(tx, v);
    const agora = Date.now();
    await tx.mudar(
      `INSERT INTO confirmacoes (ocorrencia_id, uid, autor, relatou, resolvido, rede, em, apagar_em) VALUES (?, ?, 0, 1, 0, NULL, ?, ?)
       ON DUPLICATE KEY UPDATE relatou = 1, resolvido = 0, rede = NULL, em = VALUES(em), apagar_em = VALUES(apagar_em)`,
      [v.ocorrenciaId, v.uid, agora, prazoDosDados(agora)],
    );
    const votos = antes?.resolvido ? (await votosDe(tx, oc.id, oc.relatos)).contam : oc.votosResolvido;
    await tx.mudar(
      'UPDATE ocorrencias SET relatos = ?, votos_resolvido = ?, atualizada_em = ?, ultimo_relato_em = ?, perguntar_em = ? WHERE id = ?',
      [oc.relatos + (antes?.relatou ? 0 : 1), votos, agora, agora, perguntaAposRelato(oc, agora), oc.id],
    );
    return { jaTinhaRelatado: Boolean(antes?.relatou && !antes.resolvido) };
  });
}

/** Registra o "foi resolvido" e fecha a ocorrência quando há gente suficiente dizendo o mesmo. */
export async function votarResolvido(v: Voto) {
  return alterar(v.cidadeId, v.ocorrenciaId, async (tx, oc) => {
    if (!STATUS_ATIVOS.includes(oc.status)) return { faltam: 0 }; // outro vizinho fechou enquanto este voto chegava
    const mudou = !(await minhaDe(tx, v))?.resolvido;
    const agora = Date.now();
    if (mudou)
      await tx.mudar(
        `INSERT INTO confirmacoes (ocorrencia_id, uid, autor, relatou, resolvido, rede, em, apagar_em) VALUES (?, ?, 0, 0, 1, ?, ?, ?)
         ON DUPLICATE KEY UPDATE resolvido = 1, rede = VALUES(rede), em = VALUES(em), apagar_em = VALUES(apagar_em)`,
        [v.ocorrenciaId, v.uid, v.rede, agora, prazoDosDados(agora)],
      );
    const { contam, faltam } = await votosDe(tx, oc.id, oc.relatos);
    if (!mudou) return { faltam };
    // Alguém disse que acabou: em vez de esperar os outros lembrarem, o sistema pergunta a eles na próxima rodada
    const quando = Math.min(perguntaAntecipada(oc, oc.perguntadaEm, agora), oc.perguntarEm);
    await tx.mudar('UPDATE ocorrencias SET votos_resolvido = ?, atualizada_em = ?, perguntar_em = ? WHERE id = ?', [contam, agora, quando, oc.id]);
    if (faltam === 0) await mudarStatus(tx, oc, 'resolvida', 'moradores');
    return { faltam };
  });
}
