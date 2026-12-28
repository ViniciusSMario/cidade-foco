import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import type { ZodType } from 'zod';
import { Timestamp } from 'firebase-admin/firestore';
import type { Administrador, Cidade } from '@shared/tipos';
import { codigoDaRede } from './limite';
import { refs } from './refs';

/** O SDK do site envia campo ausente (undefined) como null. Nenhuma entrada usa null com sentido próprio. */
const semNulos = (v: unknown): unknown =>
  v !== null && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).flatMap(([c, x]) => (x === null ? [] : [[c, semNulos(x)]])))
    : v;

export function lerEntrada<T>(esquema: ZodType<T>, dados: unknown): T {
  // O texto abaixo só vale onde o esquema não define mensagem própria (o padrão da biblioteca é em inglês)
  const r = esquema.safeParse(semNulos(dados), { error: () => 'Dados inválidos. Recarregue a página e tente de novo.' });
  if (r.success) return r.data;
  const erro = r.error.issues[0];
  throw new HttpsError('invalid-argument', erro?.message ?? 'Dados inválidos.');
}

export function exigirSessao(req: CallableRequest<unknown>): string {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sua sessão não foi iniciada. Recarregue a página.');
  return req.auth.uid;
}

export async function carregarCidade(cidadeId: string): Promise<Cidade> {
  const d = (await refs.cidade(cidadeId).get()).data();
  if (!d || !d.ativa) throw new HttpsError('not-found', 'Esta cidade ainda não está disponível.');
  return d;
}

export async function exigirNaoBloqueado(cidadeId: string, uid: string): Promise<void> {
  if ((await refs.bloqueados(cidadeId).doc(uid).get()).exists)
    throw new HttpsError('permission-denied', 'O envio de relatos foi suspenso neste aparelho.');
}

/** O código guardado só vale dentro de um relato. Por isso a rede de agora é comparada com cada suspensão ainda em vigor. */
export async function exigirRedeLivre(cidadeId: string, rede: string): Promise<void> {
  const emVigor = await refs.bloqueados(cidadeId).where('redeAte', '>', Timestamp.now()).limit(200).get();
  for (const d of emVigor.docs) {
    const b = d.data();
    if ((await codigoDaRede(b.ocorrenciaId, rede)) === b.rede)
      throw new HttpsError('permission-denied', 'O envio de relatos novos está suspenso nesta internet por alguns dias.');
  }
}

/** Qualquer administrador, para o que é só da própria pessoa. */
export async function exigirAlgumAdmin(req: CallableRequest<unknown>): Promise<string> {
  const uid = exigirSessao(req);
  if (!(await refs.administrador(uid).get()).exists) throw new HttpsError('permission-denied', 'Você não tem acesso a esta área.');
  return uid;
}

export async function exigirAdmin(req: CallableRequest<unknown>, cidadeId?: string): Promise<Administrador> {
  const uid = exigirSessao(req);
  const d = (await refs.administrador(uid).get()).data() as Administrador | undefined;
  const pode = d && (d.papel === 'geral' || (cidadeId !== undefined && d.cidades.includes(cidadeId)));
  if (!pode) throw new HttpsError('permission-denied', 'Você não tem acesso a esta área.');
  return d;
}
