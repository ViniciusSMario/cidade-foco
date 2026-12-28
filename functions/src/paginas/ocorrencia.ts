import { logger } from 'firebase-functions/v2';
import { onRequest } from 'firebase-functions/v2/https';
import { CATEGORIAS } from '@shared/categorias';
import { frasePessoas, rotuloStatus } from '@shared/texto';
import type { Cidade, Ocorrencia } from '@shared/tipos';
import { REGIAO, urlPublica } from '../base/firebase';
import { refs } from '../base/refs';
import { escapar, pngDoSvg, svgCartao } from './desenho';

const opcoes = { region: REGIAO, maxInstances: 10, memory: '512MiB' as const, invoker: 'public' as const };

async function buscar(cidadeId: string, id: string): Promise<{ oc: Ocorrencia; cidade: Cidade } | null> {
  if (!/^[a-z0-9-]{2,60}$/.test(cidadeId) || !/^[A-Za-z0-9_-]{6,40}$/.test(id)) return null;
  const [o, c] = await Promise.all([refs.ocorrencia(cidadeId, id).get(), refs.cidade(cidadeId).get()]);
  const oc = o.data();
  const cidade = c.data();
  return oc?.visivel && cidade?.ativa ? { oc, cidade } : null;
}

/** GET /cartao/{cidade}/{ocorrencia}.png: imagem da prévia e do compartilhamento. */
export const cartao = onRequest(opcoes, async (req, res) => {
  const m = /\/cartao\/([^/]+)\/([^/]+)\.png$/.exec(req.path);
  const achada = m && (await buscar(m[1], m[2]));
  if (!achada) {
    res.status(404).set('Cache-Control', 'public, max-age=60').send('Não encontrada');
    return;
  }
  res
    .set('Content-Type', 'image/png')
    .set('Cache-Control', 'public, max-age=120, s-maxage=300')
    .send(pngDoSvg(svgCartao(achada.oc, achada.cidade)));
});

let modelo: { html: string; ate: number } | null = null;
async function paginaInicial(): Promise<string> {
  if (modelo && modelo.ate > Date.now()) return modelo.html;
  const r = await fetch(`${urlPublica()}/index.html`);
  if (!r.ok) throw new Error(`index.html respondeu ${r.status}`);
  modelo = { html: await r.text(), ate: Date.now() + 60_000 };
  return modelo.html;
}

/**
 * GET /{cidade}/ocorrencia/{id}: o mesmo site, com título e imagem próprios no cabeçalho,
 * porque o WhatsApp não executa JavaScript para montar a prévia do link.
 */
export const paginaOcorrencia = onRequest(opcoes, async (req, res) => {
  let html: string;
  try {
    html = await paginaInicial();
  } catch (erro) {
    logger.error('Sem página inicial', { erro: String(erro) });
    res.redirect(302, '/');
    return;
  }
  const m = /^\/([^/]+)\/ocorrencia\/([^/]+)\/?$/.exec(req.path);
  const achada = m ? await buscar(m[1], m[2]).catch(() => null) : null;
  if (m && achada) {
    const { oc, cidade } = achada;
    const cat = CATEGORIAS[oc.categoria];
    const url = `${urlPublica()}/${m[1]}/ocorrencia/${m[2]}`;
    const titulo = `${oc.status === 'resolvida' ? cat.rotuloResolvida : cat.problema}: ${oc.bairroNome}`;
    const descricao = `${frasePessoas(oc.relatos)} em ${cidade.nome}/${cidade.uf}. ${rotuloStatus(oc)}.`;
    const imagem = `${urlPublica()}/cartao/${m[1]}/${m[2]}.png?v=${oc.atualizadaEm.toMillis()}`;
    const tags = [
      `<title>${escapar(titulo)} | Cidade InFoco</title>`,
      `<meta name="description" content="${escapar(descricao)}">`,
      `<link rel="canonical" href="${escapar(url)}">`,
      `<meta property="og:type" content="article">`,
      `<meta property="og:site_name" content="Cidade InFoco">`,
      `<meta property="og:locale" content="pt_BR">`,
      `<meta property="og:title" content="${escapar(titulo)}">`,
      `<meta property="og:description" content="${escapar(descricao)}">`,
      `<meta property="og:url" content="${escapar(url)}">`,
      `<meta property="og:image" content="${escapar(imagem)}">`,
      `<meta property="og:image:width" content="1200">`,
      `<meta property="og:image:height" content="630">`,
      `<meta name="twitter:card" content="summary_large_image">`,
    ].join('\n    ');
    html = html.replace(/<!--meta-->[\s\S]*?<!--\/meta-->/, () => tags);
  }
  res.set('Cache-Control', 'public, max-age=0, s-maxage=60').type('html').send(html);
});
