import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { CATEGORIAS } from '@shared/categorias';
import { MAX_BYTES_FOTO, MAX_FOTOS, MINUTOS_JUNTAR_FOTO } from '@shared/regras';
import type { FotoResposta } from '@shared/tipos';
import { carregarCidade, exigirNaoBloqueado, exigirSessao, lerEntrada } from '../base/acesso';
import { db, opcoesChamada } from '../base/firebase';
import { apagarArquivo, guardarFoto } from '../base/fotos';
import { refs } from '../base/refs';
import { idOcorrencia } from './confirmar';
import { slug } from './registrar';

const esquema = z.object({
  cidadeId: slug,
  ocorrenciaId: idOcorrencia,
  // Em base64, cada 3 bytes viram 4 letras
  jpeg: z.string().min(100, 'Foto inválida.').max(Math.ceil(MAX_BYTES_FOTO / 3) * 4, 'A foto está grande demais.'),
});

/**
 * Junta uma foto a um relato recém-criado. O morador não grava no Storage: assim não há como encher o
 * armazenamento, porque cada relato aceita poucas fotos e o número de relatos já é limitado.
 */
export const enviarFoto = onCall(
  { ...opcoesChamada, memory: '512MiB', concurrency: 8 },
  async (req): Promise<FotoResposta> => {
    const uid = exigirSessao(req);
    const { cidadeId, ocorrenciaId, jpeg } = lerEntrada(esquema, req.data);
    const [cidade] = await Promise.all([carregarCidade(cidadeId), exigirNaoBloqueado(cidadeId, uid)]);
    const ref = refs.ocorrencia(cidadeId, ocorrenciaId);
    const refAutoria = refs.autoria(cidadeId, ocorrenciaId);

    // Reserva a vaga antes de processar, para envios simultâneos não passarem do limite
    await db.runTransaction(async (tx) => {
      const [ocDoc, autDoc] = await Promise.all([tx.get(ref), tx.get(refAutoria)]);
      const oc = ocDoc.data();
      const autoria = autDoc.data();
      if (!oc?.visivel) throw new HttpsError('not-found', 'Esta ocorrência não está mais disponível.');
      if (autoria?.uid !== uid) throw new HttpsError('permission-denied', 'Só quem criou o relato pode juntar fotos.');
      if (!CATEGORIAS[oc.categoria].aceitaFoto) throw new HttpsError('invalid-argument', 'Este tipo de relato não leva foto.');
      if (Date.now() - oc.criadaEm.toMillis() > MINUTOS_JUNTAR_FOTO * 60_000)
        throw new HttpsError('failed-precondition', 'O prazo para juntar fotos a este relato acabou.');
      const enviadas = autoria.fotosEnviadas ?? 0;
      if (enviadas >= MAX_FOTOS) throw new HttpsError('resource-exhausted', `Cada relato aceita até ${MAX_FOTOS} fotos.`);
      tx.update(refAutoria, { fotosEnviadas: enviadas + 1 });
    });

    const aprovada = !cidade.fotosExigemAprovacao;
    const foto = await guardarFoto(Buffer.from(jpeg, 'base64'), { cidadeId, ocorrenciaId, aprovada });
    if (!foto) throw new HttpsError('invalid-argument', 'Não foi possível ler esta foto.');
    try {
      const lote = db.batch();
      lote.update(ref, aprovada ? { fotos: FieldValue.arrayUnion(foto) } : { fotosPendentes: FieldValue.increment(1) });
      if (!aprovada) lote.update(refAutoria, { fotosPendentes: FieldValue.arrayUnion(foto) });
      await lote.commit();
    } catch (erro) {
      await apagarArquivo(foto.caminho); // o relato foi excluído no meio do caminho
      throw erro;
    }
    return { emAnalise: !aprovada };
  },
);
