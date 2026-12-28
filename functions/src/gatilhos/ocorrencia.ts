import { AggregateField, type Timestamp } from 'firebase-admin/firestore';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { CATEGORIAS, CATEGORIAS_IDS } from '@shared/categorias';
import { BAIRRO_TODOS, MAX_AVISOS_HORA, topicoOcorrencia } from '@shared/regras';
import { frasePessoas, horaBrasilia } from '@shared/texto';
import { STATUS_ATIVOS, type ContagemPorCategoria, type Ocorrencia } from '@shared/tipos';
import { avisar, avisarAdmins } from '../base/avisos';
import { REGIAO } from '../base/firebase';
import { acertarFotos, temFotoForaDoLugar } from '../base/fotos';
import { refs } from '../base/refs';

const soma = (m: ContagemPorCategoria) => CATEGORIAS_IDS.reduce((t, c) => t + (m[c] ?? 0), 0);

/**
 * Recontagem completa do bairro: rodar duas vezes dá o mesmo resultado.
 * Não trava as ocorrências. Cada resumo guarda a hora em que os dados foram lidos, e uma contagem
 * mais velha nunca passa por cima de uma mais nova.
 */
async function refazerResumo(cidadeId: string, bairroId: string, bairroNome: string): Promise<void> {
  const doBairro = refs.ocorrencias(cidadeId).where('bairroId', '==', bairroId).where('visivel', '==', true);
  const [resolvidas, ...porCategoria] = await Promise.all([
    doBairro.where('status', '==', 'resolvida').count().get(),
    ...CATEGORIAS_IDS.map((c) =>
      doBairro
        .where('status', 'in', STATUS_ATIVOS)
        .where('categoria', '==', c)
        .aggregate({ n: AggregateField.count(), relatos: AggregateField.sum('relatos') })
        .get(),
    ),
  ]);
  const abertas: ContagemPorCategoria = {};
  const relatos: ContagemPorCategoria = {};
  CATEGORIAS_IDS.forEach((c, i) => {
    abertas[c] = porCategoria[i].data().n;
    relatos[c] = porCategoria[i].data().relatos;
  });
  const lidoEm = [resolvidas, ...porCategoria]
    .map((r) => r.readTime)
    .reduce((menor, t) => (t.valueOf() < menor.valueOf() ? t : menor));
  const resumo = {
    bairroNome,
    abertas,
    relatos,
    totalAbertas: soma(abertas),
    totalRelatos: soma(relatos),
    resolvidas: resolvidas.data().count,
    lidoEm,
  };

  const ref = refs.resumo(cidadeId, bairroId);
  for (let tentativa = 0; tentativa < 8; tentativa++) {
    const atual = await ref.get();
    if (atual.exists && (atual.data()!.lidoEm as Timestamp).valueOf() >= lidoEm.valueOf()) return;
    try {
      // Só grava se ninguém mexeu desde a leitura
      if (atual.exists) await ref.update(resumo, { lastUpdateTime: atual.updateTime! });
      else await ref.create(resumo);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 40 * (tentativa + 1) * Math.random()));
    }
  }
  throw new Error(`Resumo de ${cidadeId}/${bairroId} não foi gravado`); // o gatilho tenta de novo
}

const ativa = (o: Ocorrencia | undefined) => !!o && o.visivel && STATUS_ATIVOS.includes(o.status);

export const aoEscreverOcorrencia = onDocumentWritten(
  { document: 'cidades/{cidadeId}/ocorrencias/{ocorrenciaId}', region: REGIAO, retry: true, maxInstances: 20 },
  async (evento) => {
    const { cidadeId, ocorrenciaId } = evento.params;
    const antes = evento.data?.before.data() as Ocorrencia | undefined;
    const depois = evento.data?.after.data() as Ocorrencia | undefined;

    const contaMudou =
      !antes ||
      !depois ||
      (['status', 'visivel', 'bairroId', 'categoria', 'relatos'] as const).some((c) => antes[c] !== depois[c]);
    if (contaMudou) {
      const bairros = new Map<string, string>();
      if (antes) bairros.set(antes.bairroId, antes.bairroNome);
      if (depois) bairros.set(depois.bairroId, depois.bairroNome);
      for (const [id, nome] of bairros) await refazerResumo(cidadeId, id, nome);
    }

    if (!depois) return;
    if (temFotoForaDoLugar(depois)) await acertarFotos(cidadeId, ocorrenciaId);
    const cat = CATEGORIAS[depois.categoria];
    if (antes?.visivel && !depois.visivel && depois.denuncias > antes.denuncias)
      await avisarAdmins({
        cidadeId,
        id: `${ocorrenciaId}_escondida_${depois.denuncias}`,
        titulo: 'Relato saiu do ar por denúncias',
        corpo: `${cat.problema}, ${depois.bairroNome}. Confira se as denúncias procedem.`,
        caminho: `/admin/${cidadeId}?ocorrencia=${ocorrenciaId}`,
      });
    if (!depois.visivel) return;
    if (!antes)
      await avisarAdmins({
        cidadeId,
        id: `${ocorrenciaId}_admin`,
        titulo: `Relato novo: ${cat.problema.toLowerCase()}`,
        corpo: `${depois.bairroNome}, às ${horaBrasilia(depois.criadaEm.toMillis())}.${depois.descricao ? ` ${depois.descricao.slice(0, 120)}` : ''}`,
        caminho: `/admin/${cidadeId}?ocorrencia=${ocorrenciaId}`,
      });
    const caminho = `/${cidadeId}/ocorrencia/${ocorrenciaId}`;
    const topicos = [depois.bairroId, BAIRRO_TODOS].map((b) => topicoOcorrencia(cidadeId, b, depois.categoria));
    const porHora = [MAX_AVISOS_HORA.bairro, MAX_AVISOS_HORA.cidade];

    if (ativa(depois)) {
      const minimo = (await refs.cidade(cidadeId).get()).data()?.relatosParaAvisar ?? 2;
      const jaPassava = ativa(antes) && antes!.relatos >= minimo;
      if (depois.relatos >= minimo && !jaPassava)
        await avisar({
          cidadeId,
          id: `${ocorrenciaId}_nova`,
          titulo: `${cat.problema}: ${depois.bairroNome}`,
          corpo: `${frasePessoas(depois.relatos)}. Toque para ver ou confirmar.`,
          caminho,
          topicos,
          teto: { tipo: 'nova', porHora },
        });
    }
    if (antes && antes.status !== 'resolvida' && depois.status === 'resolvida')
      await avisar({
        cidadeId,
        // A data entra no id porque a ocorrência pode ser reaberta e resolvida de novo.
        id: `${ocorrenciaId}_resolvida_${depois.resolvidaEm?.toMillis() ?? 0}`,
        titulo: `${cat.rotuloResolvida}: ${depois.bairroNome}`,
        corpo: 'O problema que você acompanha foi marcado como resolvido.',
        caminho,
        topicos,
        teto: { tipo: 'resolvida', porHora },
      });
  },
);
