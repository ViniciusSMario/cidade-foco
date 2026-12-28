import { Timestamp } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { CATEGORIAS_IDS } from '@shared/categorias';
import { topicosDaInscricao } from '@shared/regras';
import { carregarCidade, exigirSessao, lerEntrada } from '../base/acesso';
import { EM_EMULADOR, messaging, opcoesChamada } from '../base/firebase';
import { consumirLimite, redeDoPedido } from '../base/limite';
import { refs } from '../base/refs';
import { slug } from './registrar';

export const token = z.string().regex(/^[A-Za-z0-9_:.-]{20,4096}$/, 'Não foi possível identificar este aparelho.');

const esquema = z
  .object({
    cidadeId: slug,
    token,
    bairros: z.array(slug).max(30, 'Escolha até 30 bairros, ou a cidade inteira.'),
    categorias: z.array(z.enum(CATEGORIAS_IDS)).max(CATEGORIAS_IDS.length),
    comunicados: z.boolean(),
    perguntas: z.boolean().default(false),
  })
  .refine((i) => i.categorias.length > 0 || i.comunicados || i.perguntas, 'Escolha pelo menos um tipo de aviso.');

/** O FCM não tem emulador: em desenvolvimento só a inscrição é gravada. */
async function trocarTopicos(tk: string, entrar: string[], sair: string[]): Promise<void> {
  if (EM_EMULADOR) return;
  const r = await Promise.all([
    ...entrar.map((t) => messaging().subscribeToTopic(tk, t)),
    ...sair.map((t) => messaging().unsubscribeFromTopic(tk, t)),
  ]);
  if (r.slice(0, entrar.length).some((x) => x.failureCount > 0))
    throw new HttpsError('unavailable', 'Não foi possível ativar os avisos agora. Tente de novo.');
}

export const salvarInscricao = onCall(opcoesChamada, async (req): Promise<{ topicos: number }> => {
  const uid = exigirSessao(req);
  const e = lerEntrada(esquema, req.data);
  await carregarCidade(e.cidadeId);
  await consumirLimite('inscrever', uid, redeDoPedido(req.rawRequest));

  const bairros = [...new Set(e.bairros)];
  const categorias = [...new Set(e.categorias)];
  const novos = topicosDaInscricao({ ...e, bairros, categorias });
  const ref = refs.inscricao(e.cidadeId, uid);
  const anterior = (await ref.get()).data();
  const mesmoAparelho = anterior?.token === e.token;
  const antigos = anterior?.topicos ?? [];

  await trocarTopicos(
    e.token,
    mesmoAparelho ? novos.filter((t) => !antigos.includes(t)) : novos,
    mesmoAparelho ? antigos.filter((t) => !novos.includes(t)) : [],
  );
  if (anterior && !mesmoAparelho)
    await trocarTopicos(anterior.token, [], antigos).catch((erro) => logger.warn('Token antigo', { erro: String(erro) }));

  await ref.set({
    token: e.token,
    bairros,
    categorias,
    comunicados: e.comunicados,
    perguntas: e.perguntas,
    topicos: novos,
    atualizadaEm: Timestamp.now(),
  });
  return { topicos: novos.length };
});

export const cancelarInscricao = onCall(opcoesChamada, async (req): Promise<{ cancelada: true }> => {
  const uid = exigirSessao(req);
  const { cidadeId } = lerEntrada(z.object({ cidadeId: slug }), req.data);
  const ref = refs.inscricao(cidadeId, uid);
  const atual = (await ref.get()).data();
  if (atual) {
    await trocarTopicos(atual.token, [], atual.topicos);
    await ref.delete();
  }
  return { cancelada: true };
});
