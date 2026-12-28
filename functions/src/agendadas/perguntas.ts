import { createHash, randomBytes } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import type { TokenMessage } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions/v2';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { CATEGORIAS } from '@shared/categorias';
import { DIAS_CHAVE_PERGUNTA, horaDePerguntar, perguntaSeguinte } from '@shared/regras';
import { plural } from '@shared/texto';
import { STATUS_ATIVOS, type Inscricao, type Ocorrencia } from '@shared/tipos';
import { enviarAosAparelhos } from '../base/avisos';
import { REGIAO, db } from '../base/firebase';
import { refs } from '../base/refs';

const HORA = 3_600_000;

/** No banco fica só o resumo da chave: quem ler o banco não consegue responder por ninguém. */
export const hashDaChave = (chave: string) => createHash('sha256').update(chave).digest('hex');

/** Devolve, na ordem, quais aparelhos não existem mais. */
type Enviar = (mensagens: TokenMessage[]) => Promise<boolean[]>;

const emLotes = <T>(l: T[], n: number) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));

/** Marca a rodada antes de enviar: se a tarefa rodar duas vezes, a segunda não encontra nada a fazer. */
const abrirRodada = (cidadeId: string, id: string, agora: number) =>
  db.runTransaction(async (tx) => {
    const ref = refs.ocorrencia(cidadeId, id);
    const oc = (await tx.get(ref)).data();
    // Alguém pode ter relatado, fechado ou ocultado entre a busca e agora
    if (!oc || !oc.visivel || !STATUS_ATIVOS.includes(oc.status) || oc.perguntarEm.toMillis() > agora) return null;
    const perguntarEm = Timestamp.fromMillis(perguntaSeguinte(oc.categoria, oc.ultimoRelatoEm.toMillis(), agora));
    // Prestes a encerrar por prazo: a resposta chegaria com o relato já fechado
    const vencida = agora - oc.ultimoRelatoEm.toMillis() >= CATEGORIAS[oc.categoria].horasSemRelato * HORA;
    const vaiEncerrar = vencida && (oc.status === 'aberta' || CATEGORIAS[oc.categoria].modo === 'interrupcao');
    tx.update(ref, vaiEncerrar ? { perguntarEm } : { perguntarEm, perguntadaEm: Timestamp.fromMillis(agora) });
    return vaiEncerrar ? null : oc;
  });

async function perguntar(cidadeId: string, id: string, agora: number, enviar: Enviar): Promise<number> {
  const oc = await abrirRodada(cidadeId, id, agora);
  if (!oc) return 0;
  const cat = CATEGORIAS[oc.categoria];

  const semResposta = await refs
    .confirmacoes(cidadeId, id)
    .where('relatou', '==', true)
    .where('resolvido', '==', false)
    .select()
    .get();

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
  const ttl = String(Math.min(cat.perguntarAposH, 72) * 3600);
  const expiraEm = Timestamp.fromMillis(agora + DIAS_CHAVE_PERGUNTA * 24 * HORA);

  let total = 0;
  for (const lote of emLotes(semResposta.docs, 400)) {
    const inscricoes = await db.getAll(...lote.map((d) => refs.inscricao(cidadeId, d.id) as FirebaseFirestore.DocumentReference));
    const querem = inscricoes.filter((d) => d.exists && (d.data() as Inscricao).perguntas !== false);
    if (!querem.length) continue;

    const gravar = db.batch();
    const mensagens = querem.map((d): TokenMessage => {
      const chave = randomBytes(32).toString('base64url');
      gravar.set(refs.pergunta(hashDaChave(chave)), { cidadeId, ocorrenciaId: id, uid: d.id, expiraEm });
      return {
        token: (d.data() as Inscricao).token,
        data: { ...comum, chave },
        webpush: { headers: { TTL: ttl, Urgency: 'high' } },
      };
    });
    await gravar.commit();

    const sumiram = await enviar(mensagens);
    await Promise.all(querem.filter((_, i) => sumiram[i]).map((d) => d.ref.delete()));
    total += mensagens.length;
  }
  return total;
}

/**
 * Pergunta "já voltou?" a quem relatou e ainda não disse que acabou. Ninguém precisa conferir relato por relato:
 * a resposta fecha a ocorrência ou renova o prazo dela.
 */
export async function perguntarParadas(agora = Date.now(), enviar: Enviar = enviarAosAparelhos): Promise<{ ocorrencias: number; pessoas: number }> {
  const vencidas = await db
    .collectionGroup('ocorrencias')
    .where('visivel', '==', true)
    .where('status', 'in', STATUS_ATIVOS)
    .where('perguntarEm', '<=', Timestamp.fromMillis(agora))
    .orderBy('perguntarEm')
    .limit(100)
    .get();
  let pessoas = 0;
  for (const d of vencidas.docs) {
    const { cidadeId } = d.data() as Ocorrencia;
    // Uma ocorrência com problema não pode calar as outras
    pessoas += await perguntar(cidadeId, d.id, agora, enviar).catch((erro) => {
      logger.error('Falha ao perguntar', { cidadeId, ocorrencia: d.id, erro: String(erro) });
      return 0;
    });
  }
  return { ocorrencias: vencidas.size, pessoas };
}

export const perguntarSeAcabou = onSchedule(
  { schedule: 'every 15 minutes', region: REGIAO, timeZone: 'America/Sao_Paulo', maxInstances: 1, timeoutSeconds: 300 },
  async () => {
    if (!horaDePerguntar(Date.now())) return; // o que venceu à noite espera até as 8h
    const r = await perguntarParadas();
    if (r.ocorrencias) logger.info('Perguntas enviadas', r);
  },
);
