import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { denunciasParaOcultar, votosNecessarios } from '@shared/regras';
import { STATUS_ATIVOS, type ConfirmarEntrada, type ConfirmarResposta } from '@shared/tipos';
import { carregarCidade, exigirNaoBloqueado, exigirSessao, lerEntrada } from '../base/acesso';
import { db, opcoesChamada } from '../base/firebase';
import { codigoDaRede, consumirLimite, redeDoPedido } from '../base/limite';
import { prazoDosDados, somarRelato, votarResolvido } from '../base/ocorrencias';
import { refs } from '../base/refs';
import { slug } from './registrar';

export const idOcorrencia = z.string().regex(/^[A-Za-z0-9_-]{6,40}$/, 'Ocorrência inválida.');

const esquemaVoto = z.object({ cidadeId: slug, ocorrenciaId: idOcorrencia, voto: z.enum(['continua', 'resolvido']) });

export const confirmarOcorrencia = onCall(opcoesChamada, async (req): Promise<ConfirmarResposta> => {
  const uid = exigirSessao(req);
  return votar({ ...lerEntrada(esquemaVoto, req.data), uid }, redeDoPedido(req.rawRequest));
});

/** O mesmo voto, venha do site ou do botão da notificação (que não tem rede: ver responder.ts). */
export async function votar(e: ConfirmarEntrada & { uid: string }, rede: string | null): Promise<ConfirmarResposta> {
  const { uid } = e;
  await Promise.all([carregarCidade(e.cidadeId), exigirNaoBloqueado(e.cidadeId, uid)]);
  await consumirLimite('confirmar', uid, rede);

  const oc = (await refs.ocorrencia(e.cidadeId, e.ocorrenciaId).get()).data();
  if (!oc || !oc.visivel) throw new HttpsError('not-found', 'Esta ocorrência não está mais disponível.');
  // "Voltou" logo depois de outro vizinho ter fechado: não é erro
  if (oc.status === 'resolvida' && e.voto === 'resolvido')
    return { relatos: oc.relatos, votosResolvido: oc.votosResolvido, status: oc.status, faltam: 0 };
  if (!STATUS_ATIVOS.includes(oc.status))
    throw new HttpsError('failed-precondition', 'Esta ocorrência já foi fechada. Se o problema voltou, registre de novo.');

  const alvo = {
    cidadeId: e.cidadeId,
    ocorrenciaId: e.ocorrenciaId,
    categoria: oc.categoria,
    uid,
    rede: await codigoDaRede(e.ocorrenciaId, rede ?? uid),
  };
  if (e.voto === 'resolvido') return votarResolvido(alvo);
  const { oc: atual } = await somarRelato(alvo);
  return {
    relatos: atual.relatos,
    votosResolvido: atual.votosResolvido,
    status: atual.status,
    faltam: Math.max(0, votosNecessarios(atual.relatos) - atual.votosResolvido),
  };
}

const esquemaDenuncia = z.object({
  cidadeId: slug,
  ocorrenciaId: idOcorrencia,
  motivo: z.string().trim().min(3, 'Conte o motivo da denúncia.').max(300, 'O motivo está longo demais.'),
});

export const denunciarOcorrencia = onCall(opcoesChamada, async (req): Promise<{ recebida: true }> => {
  const uid = exigirSessao(req);
  const e = lerEntrada(esquemaDenuncia, req.data);
  await Promise.all([carregarCidade(e.cidadeId), exigirNaoBloqueado(e.cidadeId, uid)]);
  const rede = redeDoPedido(req.rawRequest);
  await consumirLimite('denunciar', uid, rede);
  const codigo = await codigoDaRede(e.ocorrenciaId, rede ?? uid);

  await db.runTransaction(async (tx) => {
    const ref = refs.ocorrencia(e.cidadeId, e.ocorrenciaId);
    const refAutoria = refs.autoria(e.cidadeId, e.ocorrenciaId);
    const refVotos = refs.votos(e.cidadeId, e.ocorrenciaId);
    const [ocDoc, autDoc, votosDoc] = await Promise.all([tx.get(ref), tx.get(refAutoria), tx.get(refVotos)]);
    const oc = ocDoc.data();
    if (!oc || !oc.visivel) throw new HttpsError('not-found', 'Esta ocorrência não está mais disponível.');
    if (autDoc.data()?.denuncias?.some((d) => d.uid === uid)) return;

    // Várias sessões da mesma rede valem uma denúncia. Todas ficam registradas para a administração.
    const denuncias = { ...votosDoc.data()?.denuncias, [uid]: codigo };
    const redes = new Set(Object.values(denuncias)).size;
    const esconde = !votosDoc.data()?.mantida && redes >= denunciasParaOcultar(oc.relatos);
    const agora = Timestamp.now();
    tx.update(ref, { denuncias: oc.denuncias + 1, visivel: !esconde });
    tx.set(refAutoria, { denuncias: FieldValue.arrayUnion({ uid, motivo: e.motivo, em: agora }) }, { merge: true });
    tx.set(refVotos, { denuncias, apagarEm: prazoDosDados(agora) }, { merge: true });
  });
  return { recebida: true };
});
