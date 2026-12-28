import { FieldValue } from 'firebase-admin/firestore';
import { onCall } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { diaBrasilia } from '@shared/regras';
import { carregarCidade, lerEntrada } from '../base/acesso';
import { opcoesChamada } from '../base/firebase';
import { consumirLimite, redeDoPedido } from '../base/limite';
import { refs } from '../base/refs';
import { slug } from './registrar';

const esquema = z.object({ cidadeId: slug, primeiraDoDia: z.boolean(), aparelhoNovo: z.boolean() });

/**
 * Soma uma visita. Não exige sessão, para que quem só olha continue sem identificação nenhuma: é o aparelho
 * que sabe se já veio hoje, e aqui fica apenas a soma do dia.
 */
export const contarVisita = onCall(opcoesChamada, async (req): Promise<{ ok: true }> => {
  const e = lerEntrada(esquema, req.data);
  await carregarCidade(e.cidadeId);
  await consumirLimite('visitar', null, redeDoPedido(req.rawRequest));
  const dia = diaBrasilia(Date.now());
  await refs.visitas(e.cidadeId, dia).set(
    {
      dia,
      visitas: FieldValue.increment(1),
      aparelhos: FieldValue.increment(e.primeiraDoDia ? 1 : 0),
      novos: FieldValue.increment(e.aparelhoNovo ? 1 : 0),
    },
    { merge: true },
  );
  return { ok: true };
});
