import { logger } from 'firebase-functions/v2';
import { HttpsError, onRequest } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { hashDaChave } from '../agendadas/perguntas';
import { REGIAO } from '../base/firebase';
import { refs } from '../base/refs';
import { votar } from './confirmar';

const esquema = z.object({ chave: z.string().regex(/^[A-Za-z0-9_-]{43}$/), voto: z.enum(['continua', 'resolvido']) });

/**
 * POST /responder: o botão da notificação. Com o site fechado não há sessão nem App Check para conferir,
 * então quem autoriza é a chave aleatória que só foi para aquele aparelho. Vale um voto, naquele relato.
 */
export const responderPergunta = onRequest(
  { region: REGIAO, maxInstances: 20, memory: '256MiB', invoker: 'public' },
  async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'POST') {
      res.status(405).set('Allow', 'POST').json({ mensagem: 'Use POST.' });
      return;
    }
    const e = esquema.safeParse(req.body);
    const ref = e.success ? refs.pergunta(hashDaChave(e.data.chave)) : null;
    const p = (await ref?.get())?.data();
    if (!e.success || !ref || !p || p.expiraEm.toMillis() < Date.now()) {
      res.status(410).json({ mensagem: 'Esta pergunta já foi respondida ou venceu.' });
      return;
    }
    try {
      // O pedido passa pelo Hosting, então o último endereço do cabeçalho é de um servidor, não da pessoa.
      // Sem rede, o voto conta pela pessoa: a chave já prova que é um aparelho que relatou.
      const r = await votar({ cidadeId: p.cidadeId, ocorrenciaId: p.ocorrenciaId, uid: p.uid, voto: e.data.voto }, null);
      await ref.delete();
      res.json(r);
    } catch (erro) {
      if (erro instanceof HttpsError) {
        res.status(erro.httpErrorCode.status).json({ mensagem: erro.message });
        return;
      }
      logger.error('Falha ao responder pergunta', { erro: String(erro) });
      res.status(500).json({ mensagem: 'Não foi possível anotar agora.' });
    }
  },
);
