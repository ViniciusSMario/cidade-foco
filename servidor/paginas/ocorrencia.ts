import { CATEGORIAS } from '@shared/categorias';
import { frasePessoas, rotuloStatus } from '@shared/texto';
import type { Cidade, Ocorrencia } from '@shared/tipos';
import { buscarCidade } from '../base/acesso';
import { config } from '../base/config';
import { buscarOcorrencia } from '../base/ocorrencias';
import { escapar, pngDoSvg, svgCartao } from './desenho';

async function buscar(cidadeId: string, id: string): Promise<{ oc: Ocorrencia; cidade: Cidade } | null> {
  if (!/^[a-z0-9-]{2,60}$/.test(cidadeId) || !/^[A-Za-z0-9_-]{6,40}$/.test(id)) return null;
  const [oc, cidade] = await Promise.all([buscarOcorrencia(cidadeId, id), buscarCidade(cidadeId)]);
  return oc?.visivel && cidade?.ativa ? { oc, cidade } : null;
}

/** Imagem da prévia e do compartilhamento. null = relato que não existe ou não está no ar. */
export async function cartao(cidadeId: string, id: string): Promise<Buffer | null> {
  const achada = await buscar(cidadeId, id);
  return achada && pngDoSvg(svgCartao(achada.oc, achada.cidade));
}

/**
 * A mesma página do site, com título e imagem próprios no cabeçalho, porque o WhatsApp não executa JavaScript
 * para montar a prévia do link.
 */
export async function comPrevia(html: string, cidadeId: string, id: string): Promise<string> {
  const achada = await buscar(cidadeId, id).catch(() => null);
  if (!achada) return html;
  const { oc, cidade } = achada;
  const cat = CATEGORIAS[oc.categoria];
  const url = `${config.urlPublica}/${cidadeId}/ocorrencia/${id}`;
  const titulo = `${oc.status === 'resolvida' ? cat.rotuloResolvida : cat.problema}: ${oc.bairroNome}`;
  const descricao = `${frasePessoas(oc.relatos)} em ${cidade.nome}/${cidade.uf}. ${rotuloStatus(oc)}.`;
  const imagem = `${config.urlPublica}/cartao/${cidadeId}/${id}.png?v=${oc.atualizadaEm}`;
  const tags = [
    `<title>${escapar(titulo)} | Cidade InFoco</title>`,
    `<meta name="description" content="${escapar(descricao)}">`,
    `<link rel="canonical" href="${escapar(url)}">`,
    '<meta property="og:type" content="article">',
    '<meta property="og:site_name" content="Cidade InFoco">',
    '<meta property="og:locale" content="pt_BR">',
    `<meta property="og:title" content="${escapar(titulo)}">`,
    `<meta property="og:description" content="${escapar(descricao)}">`,
    `<meta property="og:url" content="${escapar(url)}">`,
    `<meta property="og:image" content="${escapar(imagem)}">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta name="twitter:card" content="summary_large_image">',
  ].join('\n    ');
  return html.replace(/<!--meta-->[\s\S]*?<!--\/meta-->/, () => tags);
}

/** A prévia da página inicial também precisa do endereço completo da imagem. */
export const comEnderecoCompleto = (html: string) => html.replace('content="/icones/previa.png"', `content="${config.urlPublica}/icones/previa.png"`);
