import { Timestamp } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { CATEGORIAS, CATEGORIAS_IDS, GRAVIDADES, SITUACOES_TERRENO } from '@shared/categorias';
import { aproximar, celula, celulasVizinhas, dentroDosLimites, distanciaM } from '@shared/geo';
import { perguntaAposRelato } from '@shared/regras';
import { limparDescricao } from '@shared/texto';
import { STATUS_ATIVOS, type RegistrarResposta } from '@shared/tipos';
import { carregarCidade, exigirNaoBloqueado, exigirRedeLivre, exigirSessao, lerEntrada } from '../base/acesso';
import { db, opcoesChamada } from '../base/firebase';
import { codigoDaRede, consumirLimite, redeDoPedido } from '../base/limite';
import { prazoDosDados, somarRelato } from '../base/ocorrencias';
import { refs } from '../base/refs';

export const slug = z.string().regex(/^[a-z0-9-]{2,60}$/, 'Identificador inválido.');

const esquema = z.object({
  cidadeId: slug,
  bairroId: slug,
  categoria: z.enum(CATEGORIAS_IDS, 'Escolha a categoria.'),
  descricao: z.string().max(1000, 'A descrição está longa demais.').default(''),
  gravidade: z.enum(GRAVIDADES).optional(),
  situacoes: z.array(z.enum(SITUACOES_TERRENO)).max(SITUACOES_TERRENO.length).default([]),
  local: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).optional(),
  ehOutroProblema: z.boolean().default(false),
});

/** As fotos chegam depois, uma a uma, por enviarFoto. */
export const registrarOcorrencia = onCall(
  opcoesChamada,
  async (req): Promise<RegistrarResposta> => {
    const uid = exigirSessao(req);
    const e = lerEntrada(esquema, req.data);

    const [cidade, bairroDoc] = await Promise.all([
      carregarCidade(e.cidadeId),
      refs.bairro(e.cidadeId, e.bairroId).get(),
      exigirNaoBloqueado(e.cidadeId, uid),
    ]);
    const bairro = bairroDoc.data();
    if (!bairro?.ativo) throw new HttpsError('invalid-argument', 'Escolha um bairro da lista.');
    if (!cidade.categorias.includes(e.categoria))
      throw new HttpsError('invalid-argument', 'Esta categoria não está disponível na cidade.');

    const cat = CATEGORIAS[e.categoria];
    const ehLocal = cat.modo === 'local';
    if (ehLocal && !e.local) throw new HttpsError('invalid-argument', 'Marque o ponto no mapa.');
    if (ehLocal && !dentroDosLimites(e.local!, cidade.limites))
      throw new HttpsError('invalid-argument', 'O ponto marcado fica fora da cidade.');
    if (e.categoria === 'buracos' && !e.gravidade)
      throw new HttpsError('invalid-argument', 'Informe a gravidade do buraco.');
    if (e.categoria === 'terrenos' && e.situacoes.length === 0)
      throw new HttpsError('invalid-argument', 'Marque o que há no terreno.');

    const rede = redeDoPedido(req.rawRequest);
    await consumirLimite('registrar', uid, rede);

    // Água e energia: qualquer posição enviada é ignorada. Vale o centro do bairro.
    const local = aproximar(ehLocal ? e.local! : bairro.centro);
    const col = refs.ocorrencias(e.cidadeId);
    const ref = col.doc();

    const base = col.where('categoria', '==', e.categoria).where('visivel', '==', true).where('status', 'in', STATUS_ATIVOS);
    const jaAbertas = ehLocal
      ? base.where('celula', 'in', celulasVizinhas(local)).limit(100)
      : base.where('bairroId', '==', e.bairroId).limit(10);
    const somar = async (ocorrenciaId: string): Promise<RegistrarResposta> => {
      const s = await somarRelato({
        cidadeId: e.cidadeId,
        ocorrenciaId,
        categoria: e.categoria,
        uid,
        rede: await codigoDaRede(ocorrenciaId, rede ?? uid),
      });
      return { resultado: 'somada', ocorrenciaId, relatos: s.oc.relatos, jaTinhaRelatado: s.jaTinhaRelatado };
    };

    // Caminho comum numa falta de água: o bairro já tem relato aberto. Soma direto, sem transação de criação.
    if (!ehLocal) {
      const [aberta] = (await jaAbertas.get()).docs;
      if (aberta) return somar(aberta.id);
    }

    await exigirRedeLivre(e.cidadeId, rede ?? uid);
    if (ehLocal) await consumirLimite('criarNoMapa', null, rede);

    const codigoDoAutor = await codigoDaRede(ref.id, rede ?? uid);
    const criacao = await db.runTransaction(async (tx): Promise<RegistrarResposta | { jaExiste: string }> => {
      const abertas = (await tx.get(jaAbertas)).docs;

      if (ehLocal) {
        const perto = abertas
          .map((d) => ({ id: d.id, m: distanciaM(local, d.data().local) }))
          .filter((d) => d.m <= cat.raioDuplicataM)
          .sort((a, b) => a.m - b.m)[0];
        if (perto && !e.ehOutroProblema)
          return { resultado: 'parecida', ocorrenciaId: perto.id, distanciaM: Math.round(perto.m) };
      } else if (abertas.length) {
        return { jaExiste: abertas[0].id }; // outro vizinho criou neste mesmo instante
      }

      const agora = Timestamp.now();
      tx.create(ref, {
        cidadeId: e.cidadeId,
        bairroId: e.bairroId,
        bairroNome: bairro.nome,
        categoria: e.categoria,
        descricao: limparDescricao(e.descricao, { ocultarNumeroDaCasa: true }),
        gravidade: e.categoria === 'buracos' ? e.gravidade! : null,
        situacoes: e.categoria === 'terrenos' ? [...new Set(e.situacoes)] : [],
        local,
        celula: celula(local),
        status: 'aberta',
        visivel: true,
        relatos: 1,
        votosResolvido: 0,
        denuncias: 0,
        fotos: [],
        fotosPendentes: 0,
        criadaEm: agora,
        atualizadaEm: agora,
        ultimoRelatoEm: agora,
        perguntarEm: Timestamp.fromMillis(perguntaAposRelato(e.categoria, agora.toMillis())),
        perguntadaEm: null,
        resolvidaEm: null,
      });
      tx.create(refs.autoria(e.cidadeId, ref.id), { uid, fotosPendentes: [], denuncias: [], apagarEm: null });
      tx.create(refs.votos(e.cidadeId, ref.id), { autor: codigoDoAutor, apagarEm: prazoDosDados(agora) });
      tx.create(refs.confirmacoes(e.cidadeId, ref.id).doc(uid), {
        autor: true,
        relatou: true,
        resolvido: false,
        em: agora,
        apagarEm: prazoDosDados(agora),
      });
      tx.create(refs.historico(e.cidadeId, ref.id).doc(), { de: null, para: 'aberta', origem: 'moradores', nota: '', em: agora });
      return { resultado: 'criada', ocorrenciaId: ref.id };
    });

    return 'jaExiste' in criacao ? somar(criacao.jaExiste) : criacao;
  },
);
