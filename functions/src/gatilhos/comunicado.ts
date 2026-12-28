import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { topicoComunicados } from '@shared/regras';
import type { Comunicado } from '@shared/tipos';
import { avisar } from '../base/avisos';
import { REGIAO } from '../base/firebase';

export const aoEscreverComunicado = onDocumentWritten(
  { document: 'cidades/{cidadeId}/comunicados/{id}', region: REGIAO, retry: true, maxInstances: 5 },
  async (evento) => {
    const { cidadeId, id } = evento.params;
    const antes = evento.data?.before.data() as Comunicado | undefined;
    const depois = evento.data?.after.data() as Comunicado | undefined;
    if (!depois?.publicado || antes?.publicado) return;
    if (depois.fimEm && depois.fimEm.toMillis() < Date.now()) return;
    await avisar({
      cidadeId,
      id: `${id}_oficial`,
      titulo: `Comunicado oficial: ${depois.orgaoNome}`,
      corpo: depois.titulo,
      caminho: `/${cidadeId}/comunicados`,
      topicos: [topicoComunicados(cidadeId)],
    });
  },
);
