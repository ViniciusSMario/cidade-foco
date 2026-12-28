import { FieldValue, Timestamp, type Transaction } from 'firebase-admin/firestore';
import type { CategoriaId } from '@shared/categorias';
import { DIAS_GUARDAR_AUTORIA, contarVotos, perguntaAntecipada, perguntaAposRelato } from '@shared/regras';
import { STATUS_ATIVOS, type Ocorrencia, type OrigemMudanca, type StatusOcorrencia } from '@shared/tipos';
import { db } from './firebase';
import { refs } from './refs';

/** O Firestore apaga sozinho o documento quando chega a data em `apagarEm`. */
export const prazoDosDados = (agora: Timestamp) => Timestamp.fromMillis(agora.toMillis() + DIAS_GUARDAR_AUTORIA * 86_400_000);

const FECHADOS: StatusOcorrencia[] = ['resolvida', 'encerrada'];

/** Muda o status, registra no histórico e agenda a limpeza da autoria. */
export function mudarStatus(
  tx: Transaction,
  p: {
    cidadeId: string;
    ocorrenciaId: string;
    de: StatusOcorrencia;
    para: StatusOcorrencia;
    origem: OrigemMudanca;
    nota?: string;
    extras?: Record<string, unknown>;
  },
): void {
  const agora = Timestamp.now();
  const fechou = FECHADOS.includes(p.para);
  tx.update(refs.ocorrencia(p.cidadeId, p.ocorrenciaId), {
    ...p.extras,
    status: p.para,
    atualizadaEm: agora,
    resolvidaEm: p.para === 'resolvida' ? agora : null,
  });
  tx.set(refs.historico(p.cidadeId, p.ocorrenciaId).doc(), {
    de: p.de,
    para: p.para,
    origem: p.origem,
    nota: p.nota ?? '',
    em: agora,
  });
  tx.set(
    refs.autoria(p.cidadeId, p.ocorrenciaId),
    { apagarEm: fechou ? prazoDosDados(agora) : null },
    { merge: true },
  );
  if (fechou) tx.delete(refs.votos(p.cidadeId, p.ocorrenciaId));
}

interface Voto {
  cidadeId: string;
  ocorrenciaId: string;
  categoria: CategoriaId;
  uid: string;
  /** De codigoDaRede. */
  rede: string;
}

/**
 * Soma o relato de mais um morador. Cada pessoa conta uma vez só; quem repete que continua renova o prazo.
 *
 * Numa queda de energia dezenas de pessoas relatam no mesmo minuto. Por isso a transação lê só o voto
 * da própria pessoa, e a ocorrência recebe incrementos, que o Firestore soma sem fila.
 */
export async function somarRelato(p: Voto) {
  const ref = refs.ocorrencia(p.cidadeId, p.ocorrenciaId);
  const refConf = refs.confirmacoes(p.cidadeId, p.ocorrenciaId).doc(p.uid);
  const refVotos = refs.votos(p.cidadeId, p.ocorrenciaId);
  const jaTinhaRelatado = await db.runTransaction(async (tx) => {
    const antes = (await tx.get(refConf)).data();
    const agora = Timestamp.now();
    const voltouAtras: Partial<Ocorrencia> = {};
    if (antes?.resolvido) {
      const [oc, votos] = await Promise.all([tx.get(ref), tx.get(refVotos)]);
      const { [p.uid]: _, ...outros } = votos.data()?.resolvido ?? {};
      voltouAtras.votosResolvido = contarVotos(Object.values(outros), oc.data()!.relatos).contam;
      if (votos.exists) tx.update(refVotos, { resolvido: outros });
    }
    tx.set(refConf, { autor: antes?.autor ?? false, relatou: true, resolvido: false, em: agora, apagarEm: prazoDosDados(agora) });
    tx.update(ref, {
      ...voltouAtras,
      relatos: FieldValue.increment(antes?.relatou ? 0 : 1),
      atualizadaEm: agora,
      ultimoRelatoEm: agora,
      perguntarEm: Timestamp.fromMillis(perguntaAposRelato(p.categoria, agora.toMillis())),
    });
    return Boolean(antes?.relatou && !antes.resolvido);
  });
  return { oc: (await ref.get()).data()!, jaTinhaRelatado };
}

/** Registra o "foi resolvido" e fecha a ocorrência quando há gente suficiente dizendo o mesmo. */
export async function votarResolvido(p: Voto) {
  const ref = refs.ocorrencia(p.cidadeId, p.ocorrenciaId);
  const refConf = refs.confirmacoes(p.cidadeId, p.ocorrenciaId).doc(p.uid);
  const refVotos = refs.votos(p.cidadeId, p.ocorrenciaId);
  return db.runTransaction(async (tx) => {
    const [ocDoc, confDoc, votosDoc] = await Promise.all([tx.get(ref), tx.get(refConf), tx.get(refVotos)]);
    const oc = ocDoc.data()!;
    // Outro vizinho fechou enquanto este voto chegava
    if (!STATUS_ATIVOS.includes(oc.status))
      return { relatos: oc.relatos, votosResolvido: oc.votosResolvido, status: oc.status, faltam: 0 };
    const antes = confDoc.data();
    const mudou = !antes?.resolvido;
    const resolvido = { ...votosDoc.data()?.resolvido };
    if (mudou) resolvido[p.uid] = { rede: p.rede, relatou: antes?.relatou ?? false };
    const { contam, faltam } = contarVotos(Object.values(resolvido), oc.relatos);
    const resposta = { relatos: oc.relatos, votosResolvido: contam, status: oc.status, faltam };
    if (!mudou) return resposta;

    const agora = Timestamp.now();
    tx.set(refConf, {
      autor: antes?.autor ?? false,
      relatou: antes?.relatou ?? false,
      resolvido: true,
      em: agora,
      apagarEm: prazoDosDados(agora),
    });
    if (faltam === 0) {
      mudarStatus(tx, {
        cidadeId: p.cidadeId,
        ocorrenciaId: p.ocorrenciaId,
        de: oc.status,
        para: 'resolvida',
        origem: 'moradores',
        extras: { votosResolvido: contam },
      });
      return { ...resposta, status: 'resolvida' as const };
    }
    // Alguém disse que acabou: em vez de esperar os outros lembrarem, o sistema pergunta a eles na próxima rodada
    const quando = perguntaAntecipada(p.categoria, oc.perguntadaEm?.toMillis() ?? null, agora.toMillis());
    tx.set(refVotos, { resolvido, apagarEm: prazoDosDados(agora) }, { merge: true });
    tx.update(ref, {
      votosResolvido: contam,
      atualizadaEm: agora,
      perguntarEm: Timestamp.fromMillis(Math.min(quando, oc.perguntarEm.toMillis())),
    });
    return resposta;
  });
}
