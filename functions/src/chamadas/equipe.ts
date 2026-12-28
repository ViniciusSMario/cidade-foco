import { createHash } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { contaDaEquipe } from '@shared/contas';
import { exigirAdmin, exigirAlgumAdmin, lerEntrada } from '../base/acesso';
import { auth, db, opcoesChamada, urlPublica } from '../base/firebase';
import { refs } from '../base/refs';
import { token } from './inscrever';
import { slug } from './registrar';

const esquema = z
  .object({
    nome: z.string().trim().min(2, 'Informe o nome.').max(80),
    email: z.email('E-mail inválido.').transform((v) => v.toLowerCase()),
    papel: z.enum(['geral', 'cidade']),
    cidades: z.array(slug).max(50),
  })
  .refine((a) => a.papel === 'geral' || a.cidades.length > 0, 'Escolha pelo menos uma cidade.');

/** Cria (ou atualiza) um administrador e devolve o link para a pessoa definir a própria senha. */
export const definirAdministrador = onCall(opcoesChamada, async (req): Promise<{ linkSenha: string | null }> => {
  await exigirAdmin(req);
  const e = lerEntrada(esquema, req.data);
  const { usuario, nova } = await contaDaEquipe(auth, async (uid) => (await refs.administrador(uid).get()).exists, {
    email: e.email,
    displayName: e.nome,
  });
  if (usuario.uid === req.auth!.uid && e.papel !== 'geral')
    throw new HttpsError('failed-precondition', 'Você não pode tirar o próprio acesso geral.');
  await refs.administrador(usuario.uid).set({
    nome: e.nome,
    email: e.email,
    papel: e.papel,
    cidades: e.papel === 'geral' ? [] : [...new Set(e.cidades)],
    criadoEm: Timestamp.now(),
  });
  return { linkSenha: nova ? await auth.generatePasswordResetLink(e.email, { url: `${urlPublica()}/admin` }) : null };
});

export const removerAdministrador = onCall(opcoesChamada, async (req): Promise<{ ok: true }> => {
  await exigirAdmin(req);
  const { uid } = lerEntrada(z.object({ uid: z.string().min(1).max(128) }), req.data);
  if (uid === req.auth!.uid) throw new HttpsError('failed-precondition', 'Você não pode remover o próprio acesso.');
  await db.recursiveDelete(refs.administrador(uid)); // leva junto os aparelhos que recebiam avisos
  return { ok: true };
});

/** Liga ou desliga, neste aparelho, o aviso de relato novo para quem administra. */
export const definirAparelhoAdmin = onCall(opcoesChamada, async (req): Promise<{ aparelhoId: string }> => {
  const uid = await exigirAlgumAdmin(req);
  const e = lerEntrada(z.object({ token, ligado: z.boolean() }), req.data);
  const aparelhoId = createHash('sha256').update(e.token).digest('hex').slice(0, 32);
  const ref = refs.aparelhosAdmin(uid).doc(aparelhoId);
  if (e.ligado) await ref.set({ token: e.token, em: Timestamp.now() });
  else await ref.delete();
  return { aparelhoId };
});
