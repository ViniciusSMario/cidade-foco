import { createHash } from 'node:crypto';
import { z } from 'zod';
import { CATEGORIAS, GRAVIDADES, SITUACOES_TERRENO, definicao } from '@shared/categorias';
import { aproximar, celula, celulasVizinhas, dentroDosLimites, distanciaM } from '@shared/geo';
import {
  DIAS_PEDIDO_BAIRRO, MAX_BYTES_FOTO, MAX_FOTOS, MINUTOS_JUNTAR_FOTO, denunciasParaOcultar, diaBrasilia, perguntaAposRelato, votosNecessarios,
} from '@shared/regras';
import { MAX_NOME_BAIRRO, gerarSlug, limparDescricao, limparNomeBairro } from '@shared/texto';
import { STATUS_ATIVOS, type ConfirmarResposta, type FotoResposta, type PedirBairroResposta, type RegistrarResposta } from '@shared/tipos';
import { aoMudarOcorrencia } from '../avisar/ocorrencia';
import {
  categoria, cidadeNoAr, deMorador, deQualquer, exigirNaoBloqueado, exigirRedeLivre, idOcorrencia, novoId, ponto, slug, type Morador,
} from '../base/acesso';
import { avisarAdmins } from '../base/avisos';
import { banco, transacao, type Conexao } from '../base/banco';
import { Erro } from '../base/erro';
import { apagarArquivo, guardarFoto } from '../base/fotos';
import { emSegundoPlano, mudou } from '../base/fundo';
import { codigoDaRede, consumirLimite } from '../base/limite';
import {
  alterar, anotarHistorico, buscarOcorrencia, buscarOcorrencias, indisponivel, jaFechada, prazoDosDados, somarRelato, votarResolvido,
} from '../base/ocorrencias';

/* ---------- Registrar ---------- */

const esquemaRegistrar = z.object({
  cidadeId: slug,
  bairroId: slug,
  categoria,
  descricao: z.string().max(1000, 'A descrição está longa demais.').default(''),
  gravidade: z.enum(GRAVIDADES).optional(),
  situacoes: z.array(z.enum(SITUACOES_TERRENO)).max(SITUACOES_TERRENO.length).default([]),
  local: ponto.optional(),
  noPonto: z.boolean().default(false),
  ehOutroProblema: z.boolean().default(false),
});

/** As fotos chegam depois, uma a uma, por enviarFoto. */
export const registrarOcorrencia = deMorador(esquemaRegistrar, async (e, { uid, rede }): Promise<RegistrarResposta> => {
  const [cidade, bairro] = await Promise.all([
    cidadeNoAr(e.cidadeId),
    banco.uma<{ nome: string; lat: number; lng: number }>('SELECT nome, lat, lng FROM bairros WHERE cidade_id = ? AND id = ? AND ativo = 1', [e.cidadeId, e.bairroId]),
    exigirNaoBloqueado(e.cidadeId, uid),
  ]);
  if (!bairro) throw new Erro('dados-invalidos', 'Escolha um bairro da lista.');
  if (!cidade.categorias.includes(e.categoria)) throw new Erro('dados-invalidos', 'Esta categoria não está disponível na cidade.');

  const cat = definicao(e);
  const ehLocal = cat.modo === 'local';
  // Água ou energia faltando em um lugar só, como a praça
  const soNoPonto = ehLocal && CATEGORIAS[e.categoria].modo === 'interrupcao';
  if (ehLocal && !e.local) throw new Erro('dados-invalidos', 'Marque o ponto no mapa.');
  if (ehLocal && !dentroDosLimites(e.local!, cidade.limites)) throw new Erro('dados-invalidos', 'O ponto marcado fica fora da cidade.');
  if (e.categoria === 'buracos' && !e.gravidade) throw new Erro('dados-invalidos', 'Informe a gravidade do buraco.');
  if (e.categoria === 'terrenos' && !e.situacoes.length) throw new Erro('dados-invalidos', 'Marque o que há no terreno.');

  await consumirLimite('registrar', uid, rede);

  // Água e energia no bairro: qualquer posição enviada é ignorada. Vale o centro do bairro.
  const local = aproximar(ehLocal ? e.local! : bairro);
  const jaAbertas = (c: Conexao) =>
    buscarOcorrencias(
      ehLocal
        ? `cidade_id = ? AND categoria = ? AND visivel = 1 AND status IN (?) AND celula IN (?) ${soNoPonto ? 'AND no_ponto = 1' : ''} LIMIT 100`
        : 'cidade_id = ? AND categoria = ? AND visivel = 1 AND status IN (?) AND bairro_id = ? AND no_ponto = 0 LIMIT 1',
      [e.cidadeId, e.categoria, STATUS_ATIVOS, ehLocal ? celulasVizinhas(local) : e.bairroId],
      c,
    );
  const somar = async (ocorrenciaId: string): Promise<RegistrarResposta> => {
    const s = await somarRelato({ cidadeId: e.cidadeId, ocorrenciaId, uid, rede: await codigoDaRede(ocorrenciaId, rede ?? uid) });
    return { resultado: 'somada', ocorrenciaId, relatos: s.oc.relatos, jaTinhaRelatado: s.r.jaTinhaRelatado };
  };

  // Caminho comum numa falta de água: o bairro já tem relato aberto
  if (!ehLocal) {
    const [aberta] = await jaAbertas(banco);
    if (aberta) return somar(aberta.id);
  }

  await exigirRedeLivre(e.cidadeId, rede ?? uid);
  if (ehLocal) await consumirLimite('criarNoMapa', null, rede);

  const id = novoId();
  const codigoDoAutor = await codigoDaRede(id, rede ?? uid);
  const criacao = await transacao(async (tx): Promise<RegistrarResposta | { jaExiste: string }> => {
    // Um relato novo por vez na cidade: dois vizinhos no mesmo instante não criam dois iguais
    await tx.uma('SELECT id FROM cidades WHERE id = ? FOR UPDATE', [e.cidadeId]);
    const abertas = await jaAbertas(tx);
    if (ehLocal) {
      const perto = abertas
        .map((o) => ({ id: o.id, m: distanciaM(local, o.local) }))
        .filter((o) => o.m <= cat.raioDuplicataM)
        .sort((a, b) => a.m - b.m)[0];
      if (perto && !e.ehOutroProblema) return { resultado: 'parecida', ocorrenciaId: perto.id, distanciaM: Math.round(perto.m) };
    } else if (abertas.length) return { jaExiste: abertas[0].id };

    const agora = Date.now();
    await tx.mudar(
      `INSERT INTO ocorrencias (id, cidade_id, bairro_id, bairro_nome, categoria, descricao, gravidade, situacoes, lat, lng, celula, no_ponto,
        status, visivel, relatos, votos_resolvido, denuncias, criada_em, atualizada_em, ultimo_relato_em, perguntar_em, autor_uid, autor_rede)
       VALUES (?)`,
      [[
        id, e.cidadeId, e.bairroId, bairro.nome, e.categoria, limparDescricao(e.descricao, { ocultarNumeroDaCasa: true }),
        e.categoria === 'buracos' ? e.gravidade! : null, JSON.stringify(e.categoria === 'terrenos' ? [...new Set(e.situacoes)] : []),
        local.lat, local.lng, celula(local), soNoPonto, 'aberta', 1, 1, 0, 0, agora, agora, agora, perguntaAposRelato(e, agora), uid, codigoDoAutor,
      ]],
    );
    await tx.mudar(
      'INSERT INTO confirmacoes (ocorrencia_id, uid, autor, relatou, resolvido, rede, em, apagar_em) VALUES (?, ?, 1, 1, 0, NULL, ?, ?)',
      [id, uid, agora, prazoDosDados(agora)],
    );
    await anotarHistorico(tx, id, null, 'aberta', 'moradores');
    return { resultado: 'criada', ocorrenciaId: id };
  });

  if ('jaExiste' in criacao) return somar(criacao.jaExiste);
  if (criacao.resultado === 'criada') {
    mudou(e.cidadeId);
    emSegundoPlano('avisos do relato novo', async () => {
      const oc = await buscarOcorrencia(e.cidadeId, id);
      if (oc) await aoMudarOcorrencia(null, oc);
    });
  }
  return criacao;
});

/* ---------- Confirmar e denunciar ---------- */

const voto = z.enum(['continua', 'resolvido']);

/** O mesmo voto, venha do site ou do botão da notificação. */
async function votar(e: { cidadeId: string; ocorrenciaId: string; voto: z.infer<typeof voto> }, { uid, rede }: Morador): Promise<ConfirmarResposta> {
  await Promise.all([cidadeNoAr(e.cidadeId), exigirNaoBloqueado(e.cidadeId, uid)]);
  await consumirLimite('confirmar', uid, rede);
  const oc = await buscarOcorrencia(e.cidadeId, e.ocorrenciaId);
  if (!oc?.visivel) throw indisponivel();
  // "Voltou" logo depois de outro vizinho ter fechado: não é erro
  if (oc.status === 'resolvida' && e.voto === 'resolvido')
    return { relatos: oc.relatos, votosResolvido: oc.votosResolvido, status: oc.status, faltam: 0 };
  if (!STATUS_ATIVOS.includes(oc.status)) throw jaFechada();

  const v = { cidadeId: e.cidadeId, ocorrenciaId: e.ocorrenciaId, uid, rede: await codigoDaRede(e.ocorrenciaId, rede ?? uid) };
  const resposta = (o: typeof oc, faltam: number) => ({ relatos: o.relatos, votosResolvido: o.votosResolvido, status: o.status, faltam });
  if (e.voto === 'resolvido') {
    const s = await votarResolvido(v);
    return resposta(s.oc, s.r.faltam);
  }
  const { oc: atual } = await somarRelato(v);
  return resposta(atual, Math.max(0, votosNecessarios(atual.relatos) - atual.votosResolvido));
}

export const confirmarOcorrencia = deMorador(z.object({ cidadeId: slug, ocorrenciaId: idOcorrencia, voto }), votar);

/** No banco fica só o resumo da chave: quem ler o banco não consegue responder por ninguém. */
export const resumoDaChave = (chave: string) => createHash('sha256').update(chave).digest('hex');

/**
 * O botão da notificação. Quem autoriza é a chave aleatória que só foi para aquele aparelho: vale um voto, naquele relato.
 */
export const responderPergunta = deQualquer(z.object({ chave: z.string().regex(/^[A-Za-z0-9_-]{43}$/), voto }), async (e, rede) => {
  const hash = resumoDaChave(e.chave);
  const p = await banco.uma<{ cidade_id: string; ocorrencia_id: string; uid: string }>(
    'SELECT cidade_id, ocorrencia_id, uid FROM perguntas WHERE hash = ? AND expira_em > ?',
    [hash, Date.now()],
  );
  if (!p) throw new Erro('nao-encontrado', 'Esta pergunta já foi respondida ou venceu.');
  const r = await votar({ cidadeId: p.cidade_id, ocorrenciaId: p.ocorrencia_id, voto: e.voto }, { uid: p.uid, rede });
  await banco.mudar('DELETE FROM perguntas WHERE hash = ?', [hash]);
  return r;
});

const esquemaDenuncia = z.object({
  cidadeId: slug,
  ocorrenciaId: idOcorrencia,
  motivo: z.string().trim().min(3, 'Conte o motivo da denúncia.').max(300, 'O motivo está longo demais.'),
});
export const denunciarOcorrencia = deMorador(esquemaDenuncia, async (e, { uid, rede }) => {
  await Promise.all([cidadeNoAr(e.cidadeId), exigirNaoBloqueado(e.cidadeId, uid)]);
  await consumirLimite('denunciar', uid, rede);
  const oc = await buscarOcorrencia(e.cidadeId, e.ocorrenciaId);
  if (!oc?.visivel) throw indisponivel();
  const codigo = await codigoDaRede(e.ocorrenciaId, rede ?? uid);
  await alterar(e.cidadeId, e.ocorrenciaId, async (tx, oc) => {
    if (!oc.visivel) throw indisponivel();
    const nova = await tx.mudar('INSERT IGNORE INTO denuncias (ocorrencia_id, uid, motivo, rede, em) VALUES (?)', [
      [oc.id, uid, e.motivo, codigo, Date.now()],
    ]);
    if (!nova) return;
    // Várias sessões da mesma rede valem uma denúncia. Todas ficam registradas para a administração.
    const { n } = (await tx.uma<{ n: number }>('SELECT COUNT(DISTINCT rede) n FROM denuncias WHERE ocorrencia_id = ?', [oc.id]))!;
    const esconde = !oc.mantida && n >= denunciasParaOcultar(oc.relatos);
    await tx.mudar('UPDATE ocorrencias SET denuncias = ?, visivel = ? WHERE id = ?', [oc.denuncias + 1, !esconde, oc.id]);
  });
  return { recebida: true };
});

/* ---------- Foto ---------- */

const esquemaFoto = z.object({
  cidadeId: slug,
  ocorrenciaId: idOcorrencia,
  // Em base64, cada 3 bytes viram 4 letras
  jpeg: z.string().min(100, 'Foto inválida.').max(Math.ceil(MAX_BYTES_FOTO / 3) * 4, 'A foto está grande demais.'),
});

/** Junta uma foto a um relato recém-criado. Cada relato aceita poucas, e o número de relatos já é limitado. */
export const enviarFoto = deMorador(esquemaFoto, async ({ cidadeId, ocorrenciaId, jpeg }, { uid }): Promise<FotoResposta> => {
  const [cidade] = await Promise.all([cidadeNoAr(cidadeId), exigirNaoBloqueado(cidadeId, uid)]);
  // Reserva a vaga antes de processar, para envios simultâneos não passarem do limite
  await transacao(async (tx) => {
    await tx.uma('SELECT id FROM ocorrencias WHERE id = ? FOR UPDATE', [ocorrenciaId]);
    const oc = await buscarOcorrencia(cidadeId, ocorrenciaId, tx);
    if (!oc?.visivel) throw indisponivel();
    if (oc.autorUid !== uid) throw new Erro('sem-permissao', 'Só quem criou o relato pode juntar fotos.');
    if (Date.now() - oc.criadaEm > MINUTOS_JUNTAR_FOTO * 60_000)
      throw new Erro('fora-de-hora', 'O prazo para juntar fotos a este relato acabou.');
    if (oc.fotosEnviadas >= MAX_FOTOS) throw new Erro('muitos-envios', `Cada relato aceita até ${MAX_FOTOS} fotos.`);
    await tx.mudar('UPDATE ocorrencias SET fotos_enviadas = fotos_enviadas + 1 WHERE id = ?', [ocorrenciaId]);
  });

  const foto = await guardarFoto(Buffer.from(jpeg, 'base64'), ocorrenciaId);
  if (!foto) throw new Erro('dados-invalidos', 'Não foi possível ler esta foto.');
  const aprovada = !cidade.fotosExigemAprovacao;
  try {
    await banco.mudar('INSERT INTO fotos (caminho, ocorrencia_id, largura, altura, aprovada, em) VALUES (?)', [
      [foto.caminho, ocorrenciaId, foto.largura, foto.altura, aprovada, Date.now()],
    ]);
  } catch (erro) {
    await apagarArquivo(foto.caminho); // o relato foi excluído no meio do caminho
    throw erro;
  }
  mudou(cidadeId);
  return { emAnalise: !aprovada };
});

/* ---------- Avisos ---------- */

/** Só os serviços de aviso dos navegadores: o servidor nunca é mandado a outro endereço. */
const SERVICO = /^(?:fcm\.googleapis\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)$/;
const semAparelho = 'Não foi possível identificar este aparelho.';
export const aparelho = z.object({
  endpoint: z.string().max(1000, semAparelho).refine((v) => {
    const u = URL.canParse(v) ? new URL(v) : null;
    return u?.protocol === 'https:' && !u.port && !u.username && SERVICO.test(u.hostname);
  }, semAparelho),
  p256dh: z.string().regex(/^[A-Za-z0-9_=-]{80,100}$/, semAparelho),
  auth: z.string().regex(/^[A-Za-z0-9_=-]{16,40}$/, semAparelho),
});

const esquemaInscricao = z
  .object({
    cidadeId: slug,
    aparelho,
    bairros: z.array(slug).max(30, 'Escolha até 30 bairros, ou a cidade inteira.'),
    categorias: z.array(categoria).max(10),
    comunicados: z.boolean(),
    perguntas: z.boolean().default(false),
  })
  .refine((i) => i.categorias.length > 0 || i.comunicados || i.perguntas, 'Escolha pelo menos um tipo de aviso.');

export const salvarInscricao = deMorador(esquemaInscricao, async (e, { uid, rede }) => {
  await cidadeNoAr(e.cidadeId);
  await consumirLimite('inscrever', uid, rede);
  const a = e.aparelho;
  await transacao(async (tx) => {
    // O mesmo aparelho com outra sessão (quem limpou os dados do site) não recebe em dobro
    await tx.mudar('DELETE FROM inscricoes WHERE cidade_id = ? AND (uid = ? OR endpoint = ?)', [e.cidadeId, uid, a.endpoint]);
    await tx.mudar('INSERT INTO inscricoes (cidade_id, uid, endpoint, p256dh, auth, bairros, categorias, comunicados, perguntas, atualizada_em) VALUES (?)', [
      [e.cidadeId, uid, a.endpoint, a.p256dh, a.auth, JSON.stringify([...new Set(e.bairros)]), JSON.stringify([...new Set(e.categorias)]), e.comunicados, e.perguntas, Date.now()],
    ]);
  });
  return { ok: true };
});

export const cancelarInscricao = deMorador(z.object({ cidadeId: slug }), async (e, { uid }) => {
  await banco.mudar('DELETE FROM inscricoes WHERE cidade_id = ? AND uid = ?', [e.cidadeId, uid]);
  return { cancelada: true };
});

/* ---------- Bairro que falta e visitas ---------- */

const esquemaBairro = z.object({
  cidadeId: slug,
  nome: z.string().max(MAX_NOME_BAIRRO, `Escreva só o nome do bairro, com até ${MAX_NOME_BAIRRO} letras.`),
});
/** "Meu bairro não está na lista." Guarda o nome e quantas vezes foi pedido; quem cadastra é a administração. */
export const pedirBairro = deMorador(esquemaBairro, async (e, { uid, rede }): Promise<PedirBairroResposta> => {
  const nome = limparNomeBairro(e.nome);
  if (!nome) throw new Erro('dados-invalidos', 'Escreva só o nome do bairro, sem rua, número ou telefone.');
  await Promise.all([cidadeNoAr(e.cidadeId), exigirNaoBloqueado(e.cidadeId, uid)]);
  await consumirLimite('pedirBairro', uid, rede);

  const id = gerarSlug(nome);
  if (await banco.uma('SELECT id FROM bairros WHERE cidade_id = ? AND id = ? AND ativo = 1', [e.cidadeId, id]))
    return { resultado: 'existe', bairroId: id };

  const agora = Date.now();
  const novo = !(await banco.uma('SELECT id FROM pedidos_bairro WHERE cidade_id = ? AND id = ?', [e.cidadeId, id]));
  await banco.mudar(
    `INSERT INTO pedidos_bairro (cidade_id, id, nome, pedidos, ultimo_em, apagar_em) VALUES (?, ?, ?, 1, ?, ?)
     ON DUPLICATE KEY UPDATE pedidos = pedidos + 1, ultimo_em = VALUES(ultimo_em), apagar_em = VALUES(apagar_em)`,
    [e.cidadeId, id, nome, agora, agora + DIAS_PEDIDO_BAIRRO * 86_400_000],
  );
  // Um aviso por dia, no máximo: nomes inventados não viram uma fila de notificações
  if (novo)
    emSegundoPlano('aviso de bairro', () =>
      avisarAdmins({
        cidadeId: e.cidadeId,
        id: `bairros_${diaBrasilia(agora)}`,
        titulo: 'Pediram um bairro novo',
        corpo: `${nome} não está na lista. Veja os pedidos no painel.`,
        caminho: `/admin/${e.cidadeId}/bairros`,
      }),
    );
  return { resultado: 'anotado' };
});

/**
 * Soma uma visita. Não cria sessão, para que quem só olha continue sem identificação nenhuma: é o aparelho
 * que sabe se já veio hoje, e aqui fica apenas a soma do dia.
 */
export const contarVisita = deQualquer(z.object({ cidadeId: slug, primeiraDoDia: z.boolean(), aparelhoNovo: z.boolean() }), async (e, rede) => {
  await cidadeNoAr(e.cidadeId);
  await consumirLimite('visitar', null, rede);
  await banco.mudar(
    `INSERT INTO visitas (cidade_id, dia, visitas, aparelhos, novos) VALUES (?, ?, 1, ?, ?)
     ON DUPLICATE KEY UPDATE visitas = visitas + 1, aparelhos = aparelhos + VALUES(aparelhos), novos = novos + VALUES(novos)`,
    [e.cidadeId, diaBrasilia(Date.now()), e.primeiraDoDia ? 1 : 0, e.aparelhoNovo ? 1 : 0],
  );
  return { ok: true };
});
