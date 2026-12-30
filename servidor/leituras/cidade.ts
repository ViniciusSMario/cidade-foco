import { CATEGORIAS_IDS, type CategoriaId } from '@shared/categorias';
import {
  STATUS_ATIVOS,
  type Bairro, type ComId, type Comunicado, type Confirmacao, type Contato, type EventoHistorico, type Inscricao, type MapaCidade, type MeusRelatos, type ResumoBairro, type TipoOrgao,
} from '@shared/tipos';
import { cidadeNoAr, lerCidade, type LinhaCidade } from '../base/acesso';
import { chavePublicaDosAvisos } from '../base/avisos';
import { banco, lista } from '../base/banco';
import { buscarOcorrencias, publica } from '../base/ocorrencias';

export const cidadesNoAr = async () =>
  (await banco.linhas<LinhaCidade>('SELECT * FROM cidades WHERE ativa = 1 ORDER BY nome LIMIT 200')).map(lerCidade);

export async function lerBairros(cidadeId: string, soAtivos: boolean): Promise<ComId<Bairro>[]> {
  const l = await banco.linhas<{ id: string; nome: string; lat: number; lng: number; tipo: Bairro['tipo']; ativo: number }>(
    'SELECT id, nome, lat, lng, tipo, ativo FROM bairros WHERE cidade_id = ? AND (ativo = 1 OR ?) ORDER BY nome',
    [cidadeId, !soAtivos],
  );
  return l.map((b) => ({ id: b.id, nome: b.nome, centro: { lat: b.lat, lng: b.lng }, tipo: b.tipo, ativo: Boolean(b.ativo) }));
}

export async function lerContatos(cidadeId: string): Promise<ComId<Contato>[]> {
  const l = await banco.linhas<ComId<Omit<Contato, 'categorias'>> & { categorias: string }>(
    'SELECT id, nome, telefone, sobre, categorias FROM contatos WHERE cidade_id = ? ORDER BY nome LIMIT 60',
    [cidadeId],
  );
  return l.map((c) => ({ ...c, categorias: lista<CategoriaId>(c.categorias) }));
}

export async function lerComunicados(cidadeId: string, soPublicados: boolean): Promise<ComId<Comunicado>[]> {
  const l = await banco.linhas<{
    id: string; titulo: string; texto: string; orgao_nome: string; orgao_tipo: TipoOrgao; categoria: CategoriaId | null; bairros: string;
    link: string; publicado: number; inicio_em: number; fim_em: number | null; criado_em: number;
  }>(
    soPublicados
      ? 'SELECT * FROM comunicados WHERE cidade_id = ? AND publicado = 1 AND (fim_em IS NULL OR fim_em > ?) ORDER BY inicio_em DESC LIMIT 40'
      : 'SELECT * FROM comunicados WHERE cidade_id = ? AND ? ORDER BY criado_em DESC LIMIT 100',
    [cidadeId, soPublicados ? Date.now() : true],
  );
  return l.map((c) => ({
    id: c.id, titulo: c.titulo, texto: c.texto, orgaoNome: c.orgao_nome, orgaoTipo: c.orgao_tipo, categoria: c.categoria,
    bairros: lista<string>(c.bairros), link: c.link, publicado: Boolean(c.publicado), inicioEm: c.inicio_em, fimEm: c.fim_em, criadoEm: c.criado_em,
  }));
}

async function lerResumos(cidadeId: string): Promise<ComId<ResumoBairro>[]> {
  const l = await banco.linhas<{ bairro_id: string; nome: string; categoria: CategoriaId; abertas: number; relatos: number; resolvidas: number }>(
    `SELECT bairro_id, MAX(bairro_nome) nome, categoria, SUM(status IN (?)) abertas, SUM(IF(status IN (?), relatos, 0)) relatos,
       SUM(status = 'resolvida') resolvidas
     FROM ocorrencias WHERE cidade_id = ? AND visivel = 1 GROUP BY bairro_id, categoria`,
    [STATUS_ATIVOS, STATUS_ATIVOS, cidadeId],
  );
  const porBairro = new Map<string, ComId<ResumoBairro>>();
  for (const x of l) {
    const r = porBairro.get(x.bairro_id) ?? { id: x.bairro_id, bairroNome: x.nome, abertas: {}, relatos: {}, totalAbertas: 0, totalRelatos: 0, resolvidas: 0 };
    r.abertas[x.categoria] = x.abertas;
    r.relatos[x.categoria] = x.relatos;
    r.totalAbertas += x.abertas;
    r.totalRelatos += x.relatos;
    r.resolvidas += x.resolvidas;
    porBairro.set(x.bairro_id, r);
  }
  return [...porBairro.values()];
}

export async function lerMapa(cidadeId: string): Promise<MapaCidade> {
  const cidade = await cidadeNoAr(cidadeId);
  const [bairros, contatos, resumos, comunicados, chaveAvisos, ...abertas] = await Promise.all([
    lerBairros(cidadeId, true),
    lerContatos(cidadeId),
    lerResumos(cidadeId),
    lerComunicados(cidadeId, true),
    chavePublicaDosAvisos(),
    // Uma busca por categoria: uma enxurrada de relatos falsos de lixo não empurra a falta de água para fora do mapa
    ...CATEGORIAS_IDS.filter((k) => cidade.categorias.includes(k)).map((k) =>
      buscarOcorrencias('cidade_id = ? AND visivel = 1 AND status IN (?) AND categoria = ? ORDER BY ultimo_relato_em DESC LIMIT 300', [cidadeId, STATUS_ATIVOS, k]),
    ),
  ]);
  return {
    cidade, bairros, contatos, resumos, comunicados, chaveAvisos,
    abertas: abertas.flat().sort((a, b) => b.ultimoRelatoEm - a.ultimoRelatoEm).map(publica),
  };
}

export async function lerResolvidas(cidadeId: string) {
  await cidadeNoAr(cidadeId);
  return (
    await buscarOcorrencias("cidade_id = ? AND visivel = 1 AND status = 'resolvida' ORDER BY resolvida_em DESC LIMIT 150", [cidadeId])
  ).map(publica);
}

export const lerHistorico = (id: string) =>
  banco.linhas<ComId<EventoHistorico>>('SELECT id, de, para, origem, nota, em FROM historico WHERE ocorrencia_id = ? ORDER BY em DESC, id DESC LIMIT 50', [id]);

/** O que esta pessoa disse em cada relato pedido. */
export async function lerMinhas(uid: string, ids: string[]): Promise<Record<string, Confirmacao>> {
  if (!ids.length) return {};
  const l = await banco.linhas<{ ocorrencia_id: string; autor: number; relatou: number; resolvido: number; em: number }>(
    'SELECT ocorrencia_id, autor, relatou, resolvido, em FROM confirmacoes WHERE uid = ? AND ocorrencia_id IN (?)',
    [uid, ids],
  );
  return Object.fromEntries(
    l.map((c) => [c.ocorrencia_id, { autor: Boolean(c.autor), relatou: Boolean(c.relatou), resolvido: Boolean(c.resolvido), em: c.em }]),
  );
}

/** Tudo o que este aparelho registrou ou confirmou na cidade, do mais novo para o mais antigo. */
export async function lerMeus(cidadeId: string, uid: string | null): Promise<MeusRelatos> {
  await cidadeNoAr(cidadeId);
  if (!uid) return { relatos: [], foraDoAr: 0 };
  const ocs = await buscarOcorrencias(
    'cidade_id = ? AND id IN (SELECT ocorrencia_id FROM confirmacoes WHERE uid = ?) ORDER BY criada_em DESC LIMIT 100',
    [cidadeId, uid],
  );
  const minhas = await lerMinhas(uid, ocs.map((o) => o.id));
  const visiveis = ocs.filter((o) => o.visivel && minhas[o.id]);
  return {
    relatos: visiveis.map((o) => ({ ocorrencia: publica(o), minha: minhas[o.id] })),
    foraDoAr: ocs.filter((o) => !o.visivel && minhas[o.id]?.autor).length,
  };
}

export async function lerInscricao(cidadeId: string, uid: string): Promise<Inscricao | null> {
  const i = await banco.uma<{ bairros: string; categorias: string; comunicados: number; perguntas: number }>(
    'SELECT bairros, categorias, comunicados, perguntas FROM inscricoes WHERE cidade_id = ? AND uid = ?',
    [cidadeId, uid],
  );
  return i ? { bairros: lista(i.bairros), categorias: lista(i.categorias), comunicados: Boolean(i.comunicados), perguntas: Boolean(i.perguntas) } : null;
}
