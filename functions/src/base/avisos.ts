import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import type { TokenMessage } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions/v2';
import type { Administrador } from '@shared/tipos';
import { EM_EMULADOR, db, messaging, urlPublica } from './firebase';
import { refs } from './refs';

const HORA = 3_600_000;

/**
 * Envia um aviso uma única vez. O id fixo serve de trava: gatilhos podem rodar mais de uma vez
 * para o mesmo evento. O registro também aparece no painel.
 *
 * `teto` limita os avisos por hora em cada tópico, na mesma ordem de `topicos`. Quem passou do teto fica de fora
 * deste aviso; os relatos continuam no mapa.
 */
export async function avisar(p: {
  cidadeId: string;
  id: string;
  titulo: string;
  corpo: string;
  caminho: string;
  topicos: string[];
  teto?: { tipo: string; porHora: number[] };
}): Promise<void> {
  const ref = refs.aviso(p.cidadeId, p.id);
  const { teto } = p;
  const hora = Math.floor(Date.now() / HORA);
  const contadores = teto ? p.topicos.map((t) => db.collection('limites').doc(`aviso_${teto.tipo}_${t}_h${hora}`)) : [];
  const topicos = await db.runTransaction(async (tx) => {
    const [aviso, ...usados] = await tx.getAll(ref, ...contadores);
    if (aviso.exists) return []; // já enviado
    const cabe = p.topicos.map((_, i) => !teto || ((usados[i].get('n') as number | undefined) ?? 0) < teto.porHora[i]);
    const livres = p.topicos.filter((_, i) => cabe[i]);
    tx.create(ref, {
      titulo: p.titulo,
      corpo: p.corpo,
      caminho: p.caminho,
      topicos: livres,
      criadoEm: Timestamp.now(),
      situacao: !livres.length ? 'acima do teto' : EM_EMULADOR ? 'simulado' : 'enviando',
    });
    contadores.forEach((c, i) => {
      if (cabe[i]) tx.set(c, { n: FieldValue.increment(1), expiraEm: Timestamp.fromMillis((hora + 2) * HORA) }, { merge: true });
    });
    return livres;
  });
  if (EM_EMULADOR || !topicos.length) return;
  try {
    // Uma condição só: quem segue o bairro e a cidade inteira recebe uma vez.
    await messaging().send({
      condition: topicos.map((t) => `'${t}' in topics`).join(' || '),
      data: { titulo: p.titulo, corpo: p.corpo, caminho: p.caminho, etiqueta: p.id },
      webpush: { headers: { TTL: '21600', Urgency: 'high' }, fcmOptions: { link: `${urlPublica()}${p.caminho}` } },
    });
    await ref.update({ situacao: 'enviado' });
  } catch (erro) {
    logger.error('Falha ao enviar aviso', { id: p.id, erro: String(erro) });
    await ref.update({ situacao: 'falhou' });
  }
}

/** Envia para aparelhos específicos e devolve, na ordem, quais não existem mais. */
export async function enviarAosAparelhos(mensagens: TokenMessage[]): Promise<boolean[]> {
  if (EM_EMULADOR || !mensagens.length) return mensagens.map(() => false); // o FCM não tem emulador
  const { responses } = await messaging().sendEach(mensagens);
  const falhas = responses.filter((r) => !r.success);
  if (falhas.length) logger.warn('Avisos não entregues', { total: falhas.length, exemplo: falhas[0].error?.code });
  return responses.map((r) => r.error?.code === 'messaging/registration-token-not-registered');
}

/** Avisa quem administra a cidade, nos aparelhos em que cada um ativou. Também só uma vez por id. */
export async function avisarAdmins(p: { cidadeId: string; id: string; titulo: string; corpo: string; caminho: string }): Promise<void> {
  // O acesso é conferido agora, e não na ativação: quem saiu da equipe para de receber na hora
  const equipe = (await db.collection('administradores').get()).docs.filter((d) => {
    const a = d.data() as Administrador;
    return a.papel === 'geral' || a.cidades.includes(p.cidadeId);
  });
  const aparelhos = (await Promise.all(equipe.map((d) => refs.aparelhosAdmin(d.id).get()))).flatMap((s) => s.docs);
  const ref = refs.aviso(p.cidadeId, p.id);
  try {
    await ref.create({
      titulo: p.titulo,
      corpo: p.corpo,
      caminho: p.caminho,
      paraAdmin: true,
      aparelhos: aparelhos.length,
      criadoEm: Timestamp.now(),
      situacao: EM_EMULADOR ? 'simulado' : 'enviando',
    });
  } catch {
    return; // já enviado
  }
  if (EM_EMULADOR) return;
  try {
    const sumiram = await enviarAosAparelhos(
      aparelhos.slice(0, 500).map((d) => ({
        token: d.data().token,
        data: { titulo: p.titulo, corpo: p.corpo, caminho: p.caminho, etiqueta: p.id },
        webpush: { headers: { TTL: '86400', Urgency: 'high' } },
      })),
    );
    await Promise.all(aparelhos.filter((_, i) => sumiram[i]).map((d) => d.ref.delete()));
    await ref.update({ situacao: 'enviado' });
  } catch (erro) {
    // O aviso aos moradores vem depois deste e não pode depender dele
    logger.error('Falha ao avisar a administração', { id: p.id, erro: String(erro) });
    await ref.update({ situacao: 'falhou' });
  }
}
