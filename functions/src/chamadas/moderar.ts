import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { DIAS_REDE_SUSPENSA, perguntaAposRelato } from '@shared/regras';
import { MAX_DESCRICAO, limparDescricao } from '@shared/texto';
import { STATUS, STATUS_ATIVOS } from '@shared/tipos';
import { exigirAdmin, lerEntrada } from '../base/acesso';
import { bucket, db, opcoesChamada } from '../base/firebase';
import { apagarArquivo, apagarFotosDaOcorrencia, publicarFoto } from '../base/fotos';
import { mudarStatus, prazoDosDados } from '../base/ocorrencias';
import { refs } from '../base/refs';
import { idOcorrencia } from './confirmar';
import { slug } from './registrar';

const caminho = z.string().max(300);

const esquema = z.object({
  cidadeId: slug,
  ocorrenciaId: idOcorrencia,
  acao: z.discriminatedUnion('tipo', [
    z.object({ tipo: z.literal('status'), status: z.enum(STATUS), nota: z.string().max(300).default('') }),
    z.object({ tipo: z.literal('visibilidade'), visivel: z.boolean() }),
    z.object({ tipo: z.literal('foto'), caminho, aprovar: z.boolean() }),
    z.object({ tipo: z.literal('removerFoto'), caminho }),
    z.object({ tipo: z.literal('editar'), descricao: z.string().max(MAX_DESCRICAO), bairroId: slug }),
    z.object({ tipo: z.literal('bloquearAutor'), redeTambem: z.boolean().default(false) }),
    z.object({ tipo: z.literal('excluir') }),
  ]),
});

const naoAchou = () => new HttpsError('not-found', 'Ocorrência não encontrada.');

/** Entrega uma foto fora do ar (ainda não aprovada, ou de relato oculto) só para quem administra a cidade. */
export const lerFotoPendente = onCall(opcoesChamada, async (req): Promise<{ jpeg: string }> => {
  const e = lerEntrada(z.object({ cidadeId: slug, ocorrenciaId: idOcorrencia, caminho }), req.data);
  await exigirAdmin(req, e.cidadeId);
  const [autoria, oc] = await Promise.all([
    refs.autoria(e.cidadeId, e.ocorrenciaId).get(),
    refs.ocorrencia(e.cidadeId, e.ocorrenciaId).get(),
  ]);
  if (![...(autoria.data()?.fotosPendentes ?? []), ...(oc.data()?.fotos ?? [])].some((f) => f.caminho === e.caminho))
    throw new HttpsError('not-found', 'Esta foto já foi avaliada.');
  const [bytes] = await bucket().file(e.caminho).download();
  return { jpeg: bytes.toString('base64') };
});

export const moderarOcorrencia = onCall({ ...opcoesChamada, memory: '512MiB' }, async (req): Promise<{ ok: true }> => {
  const e = lerEntrada(esquema, req.data);
  await exigirAdmin(req, e.cidadeId);
  const { cidadeId, ocorrenciaId, acao } = e;
  const ref = refs.ocorrencia(cidadeId, ocorrenciaId);
  const refAutoria = refs.autoria(cidadeId, ocorrenciaId);

  switch (acao.tipo) {
    case 'status': {
      // Reabrir zera os votos de "resolvido", para a contagem recomeçar.
      const votos = STATUS_ATIVOS.includes(acao.status)
        ? await refs.confirmacoes(cidadeId, ocorrenciaId).where('resolvido', '==', true).limit(400).get()
        : null;
      await db.runTransaction(async (tx) => {
        const oc = (await tx.get(ref)).data();
        if (!oc) throw naoAchou();
        if (oc.status === acao.status) return;
        const reabriu = !STATUS_ATIVOS.includes(oc.status) && STATUS_ATIVOS.includes(acao.status);
        mudarStatus(tx, {
          cidadeId,
          ocorrenciaId,
          de: oc.status,
          para: acao.status,
          origem: 'administracao',
          nota: limparDescricao(acao.nota, { ocultarNumeroDaCasa: true }),
          extras: reabriu
            ? {
                votosResolvido: 0,
                ultimoRelatoEm: Timestamp.now(),
                perguntarEm: Timestamp.fromMillis(perguntaAposRelato(oc.categoria, Date.now())),
                perguntadaEm: null,
              }
            : {},
        });
        if (reabriu) votos?.docs.forEach((d) => tx.update(d.ref, { resolvido: false }));
      });
      break;
    }
    case 'visibilidade':
      await db.runTransaction(async (tx) => {
        if (!(await tx.get(ref)).exists) throw naoAchou();
        const agora = Timestamp.now();
        tx.update(ref, { visivel: acao.visivel, atualizadaEm: agora, ...(acao.visivel ? { denuncias: 0 } : {}) });
        // Quem revisou decidiu: novas denúncias voltam para a fila, mas não tiram do ar sozinhas
        if (acao.visivel) tx.set(refs.votos(cidadeId, ocorrenciaId), { mantida: true, apagarEm: prazoDosDados(agora) }, { merge: true });
      });
      break;
    case 'foto': {
      const pendente = (await refAutoria.get()).data()?.fotosPendentes.find((f) => f.caminho === acao.caminho);
      if (!pendente) throw new HttpsError('not-found', 'Esta foto já foi avaliada.');
      const publicada = acao.aprovar ? await publicarFoto(pendente) : null;
      if (!acao.aprovar) await apagarArquivo(pendente.caminho);
      await db.runTransaction(async (tx) => {
        const restantes = ((await tx.get(refAutoria)).data()?.fotosPendentes ?? []).filter((f) => f.caminho !== acao.caminho);
        tx.update(refAutoria, { fotosPendentes: restantes });
        tx.update(ref, {
          fotosPendentes: restantes.length,
          ...(publicada ? { fotos: FieldValue.arrayUnion(publicada) } : {}),
        });
      });
      break;
    }
    case 'removerFoto':
      await db.runTransaction(async (tx) => {
        const oc = (await tx.get(ref)).data();
        if (!oc) throw naoAchou();
        if (!oc.fotos.some((f) => f.caminho === acao.caminho)) throw new HttpsError('not-found', 'Foto não encontrada.');
        tx.update(ref, { fotos: oc.fotos.filter((f) => f.caminho !== acao.caminho) });
      });
      await apagarArquivo(acao.caminho);
      break;
    case 'editar':
      await db.runTransaction(async (tx) => {
        const [oc, bairro] = await Promise.all([tx.get(ref), tx.get(refs.bairro(cidadeId, acao.bairroId))]);
        const b = bairro.data();
        if (!oc.exists) throw naoAchou();
        if (!b) throw new HttpsError('invalid-argument', 'Escolha um bairro da lista.');
        tx.update(ref, {
          descricao: limparDescricao(acao.descricao, { ocultarNumeroDaCasa: true }),
          bairroId: acao.bairroId,
          bairroNome: b.nome,
          atualizadaEm: Timestamp.now(),
        });
      });
      break;
    case 'bloquearAutor': {
      const autor = (await refAutoria.get()).data()?.uid;
      if (!autor) throw new HttpsError('failed-precondition', 'A ligação com quem relatou já foi apagada.');
      const rede = acao.redeTambem ? (await refs.votos(cidadeId, ocorrenciaId).get()).data()?.autor : null;
      if (rede === undefined)
        throw new HttpsError('failed-precondition', 'Não dá mais para saber de que internet veio este relato. Suspenda só o aparelho.');
      const agora = Timestamp.now();
      const lote = db.batch();
      lote.set(refs.bloqueados(cidadeId).doc(autor), {
        ocorrenciaId,
        por: req.auth!.uid,
        em: agora,
        rede,
        redeAte: rede ? Timestamp.fromMillis(agora.toMillis() + DIAS_REDE_SUSPENSA * 86_400_000) : null,
        apagarEm: prazoDosDados(agora),
      });
      lote.update(ref, { visivel: false, atualizadaEm: agora });
      await lote.commit();
      break;
    }
    case 'excluir':
      if (!(await ref.get()).exists) throw naoAchou();
      await apagarFotosDaOcorrencia(cidadeId, ocorrenciaId);
      await db.recursiveDelete(ref);
      break;
  }
  logger.info('Moderação', { cidadeId, ocorrenciaId, acao: acao.tipo, por: req.auth!.uid });
  return { ok: true };
});
