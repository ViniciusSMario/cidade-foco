import { createHmac, randomBytes } from 'node:crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { HttpsError } from 'firebase-functions/v2/https';
import { LIMITES_USO, type AcaoLimitada } from '@shared/regras';
import { EM_EMULADOR, db } from './firebase';
import { redeDoCabecalho } from './rede';

let salEmMemoria: string | null = null;

/** Segredo aleatório, criado na primeira chamada, para nunca guardar IP em texto. */
async function sal(): Promise<string> {
  if (salEmMemoria) return salEmMemoria;
  const ref = db.doc('sistema/sal');
  salEmMemoria = await db.runTransaction(async (tx) => {
    const atual = (await tx.get(ref)).get('valor') as string | undefined;
    if (atual) return atual;
    const novo = randomBytes(32).toString('hex');
    tx.set(ref, { valor: novo });
    return novo;
  });
  return salEmMemoria;
}

/** null só no emulador, onde todos são este computador: aí cada sessão faz as vezes de uma rede. */
export function redeDoPedido(req: { headers: Record<string, string | string[] | undefined> }): string | null {
  const rede = redeDoCabecalho(String(req.headers['x-forwarded-for'] ?? ''));
  if (rede || EM_EMULADOR) return rede;
  logger.warn('Pedido sem endereço de rede reconhecível');
  return 'desconhecida';
}

const embaralhar = async (texto: string) => createHmac('sha256', await sal()).update(texto).digest('hex');

/** Código da rede que só vale dentro de uma ocorrência: não dá para seguir ninguém de um relato a outro. */
export const codigoDaRede = async (ocorrenciaId: string, rede: string) =>
  (await embaralhar(`${ocorrenciaId}|${rede}`)).slice(0, 16);

const HORA = 3_600_000;

/**
 * uid null = ação de quem só olha, sem sessão: conta apenas pela rede.
 * rede null = não dá para saber a rede (emulador, botão da notificação): conta apenas pela pessoa.
 */
export async function consumirLimite(acao: AcaoLimitada, uid: string | null, rede: string | null): Promise<void> {
  const l = { porRedeDia: 0, ...LIMITES_USO[acao] };
  const agora = Date.now();
  const hora = Math.floor(agora / HORA);
  const dia = Math.floor(agora / (24 * HORA));

  const codigo = rede === null ? null : (await embaralhar(rede)).slice(0, 24);
  const baldes = [
    ...(uid === null
      ? []
      : [
          { id: `${acao}_u_${uid}_h${hora}`, max: l.porPessoaHora, dura: 2 * HORA },
          { id: `${acao}_u_${uid}_d${dia}`, max: l.porPessoaDia, dura: 48 * HORA },
        ]),
    ...(codigo === null ? [] : [{ id: `${acao}_r_${codigo}_h${hora}`, max: l.porRedeHora, dura: 2 * HORA }]),
    ...(codigo === null || !l.porRedeDia ? [] : [{ id: `${acao}_r_${codigo}_d${dia}`, max: l.porRedeDia, dura: 48 * HORA }]),
  ];
  if (!baldes.length) return;
  const docs = baldes.map((b) => db.collection('limites').doc(b.id));

  // Sem transação de propósito: vizinhos na mesma rede dividem o balde do IP, e travar o documento
  // faria um esperar o outro. Numa rajada todos leem o mesmo valor antigo, e por isso o contador é
  // conferido de novo depois de somar.
  const conferir = async (cabeMais: number) => {
    const atuais = await db.getAll(...docs);
    if (atuais.some((d, i) => ((d.get('n') as number | undefined) ?? 0) + cabeMais > baldes[i].max))
      throw new HttpsError('resource-exhausted', 'Você fez muitos envios em pouco tempo. Tente de novo mais tarde.');
  };
  await conferir(1);
  const lote = db.batch();
  docs.forEach((ref, i) =>
    lote.set(ref, { n: FieldValue.increment(1), expiraEm: Timestamp.fromMillis(agora + baldes[i].dura) }, { merge: true }),
  );
  await lote.commit();
  await conferir(0);
}
