import { Timestamp } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { LISTA_CATEGORIAS } from '@shared/categorias';
import { STATUS_ATIVOS, type Ocorrencia } from '@shared/tipos';
import { REGIAO, db } from '../base/firebase';
import { mudarStatus } from '../base/ocorrencias';
import { refs } from '../base/refs';

/**
 * Sem ninguém confirmando, o relato perde a validade. Vira "encerrada", nunca "resolvida",
 * porque ninguém disse que o problema acabou. Obras em andamento não expiram.
 */
export async function encerrarParadas(agora = Date.now()): Promise<number> {
  let total = 0;
  for (const cat of LISTA_CATEGORIAS) {
    const corte = Timestamp.fromMillis(agora - cat.horasSemRelato * 3_600_000);
    const paradas = await db
      .collectionGroup('ocorrencias')
      .where('categoria', '==', cat.id)
      .where('status', 'in', cat.modo === 'interrupcao' ? STATUS_ATIVOS : ['aberta'])
      .where('ultimoRelatoEm', '<', corte)
      .limit(200)
      .get();
    for (const d of paradas.docs) {
      const { cidadeId } = d.data() as Ocorrencia;
      await db.runTransaction(async (tx) => {
        const oc = (await tx.get(refs.ocorrencia(cidadeId, d.id))).data();
        // Alguém pode ter confirmado entre a busca e agora
        if (!oc || !STATUS_ATIVOS.includes(oc.status) || oc.ultimoRelatoEm.toMillis() >= corte.toMillis()) return;
        mudarStatus(tx, { cidadeId, ocorrenciaId: d.id, de: oc.status, para: 'encerrada', origem: 'prazo' });
        total++;
      });
    }
  }
  return total;
}

export const encerrarSemRelatos = onSchedule(
  { schedule: 'every 60 minutes', region: REGIAO, timeZone: 'America/Sao_Paulo', maxInstances: 1 },
  async () => logger.info('Encerradas por prazo', { total: await encerrarParadas() }),
);
