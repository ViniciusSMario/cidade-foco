import { Timestamp } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { DIAS_PEDIDO_BAIRRO, diaBrasilia } from '@shared/regras';
import { MAX_NOME_BAIRRO, gerarSlug, limparNomeBairro } from '@shared/texto';
import type { PedirBairroResposta } from '@shared/tipos';
import { carregarCidade, exigirNaoBloqueado, exigirSessao, lerEntrada } from '../base/acesso';
import { avisarAdmins } from '../base/avisos';
import { db, opcoesChamada } from '../base/firebase';
import { consumirLimite, redeDoPedido } from '../base/limite';
import { refs } from '../base/refs';
import { slug } from './registrar';

const esquema = z.object({
  cidadeId: slug,
  nome: z.string().max(MAX_NOME_BAIRRO, `Escreva só o nome do bairro, com até ${MAX_NOME_BAIRRO} letras.`),
});

/** "Meu bairro não está na lista." Guarda o nome e quantas vezes foi pedido; quem cadastra é a administração. */
export const pedirBairro = onCall(opcoesChamada, async (req): Promise<PedirBairroResposta> => {
  const uid = exigirSessao(req);
  const e = lerEntrada(esquema, req.data);
  const nome = limparNomeBairro(e.nome);
  if (!nome) throw new HttpsError('invalid-argument', 'Escreva só o nome do bairro, sem rua, número ou telefone.');
  await Promise.all([carregarCidade(e.cidadeId), exigirNaoBloqueado(e.cidadeId, uid)]);
  await consumirLimite('pedirBairro', uid, redeDoPedido(req.rawRequest));

  const id = gerarSlug(nome);
  if ((await refs.bairro(e.cidadeId, id).get()).data()?.ativo) return { resultado: 'existe', bairroId: id };

  const agora = Date.now();
  const ref = refs.pedidoBairro(e.cidadeId, id);
  const novo = await db.runTransaction(async (tx) => {
    const atual = (await tx.get(ref)).data();
    tx.set(ref, {
      nome: atual?.nome ?? nome,
      pedidos: (atual?.pedidos ?? 0) + 1,
      ultimoEm: Timestamp.fromMillis(agora),
      apagarEm: Timestamp.fromMillis(agora + DIAS_PEDIDO_BAIRRO * 24 * 3_600_000),
    });
    return !atual;
  });
  // Um aviso por dia, no máximo: nomes inventados não viram uma fila de notificações
  if (novo)
    await avisarAdmins({
      cidadeId: e.cidadeId,
      id: `bairros_${diaBrasilia(agora)}`,
      titulo: 'Pediram um bairro novo',
      corpo: `${nome} não está na lista. Veja os pedidos no painel.`,
      caminho: `/admin/${e.cidadeId}/bairros`,
    }).catch((erro) => logger.error('Falha ao avisar do bairro', { erro: String(erro) }));
  return { resultado: 'anotado' };
});
