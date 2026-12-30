import { createHash, randomBytes } from 'node:crypto';
import type { Confirmacao, DetalheOcorrencia, EuNoPainel } from '@shared/tipos';
import { ehFormato, nomeDaImagem, nomeDoArquivo, resumirBalanco } from '@shared/relatorio';
import express, { type NextFunction, type Request, type Response } from 'express';
import { DURACAO_SESSAO_S, adminDaSessao, definirSenha, entrar, fecharSessao, primeiroAcesso } from './acoes/conta';
import { enviarFoto, enviarFotoDoPainel } from './acoes/fotos';
import { moderarOcorrencia } from './acoes/moderar';
import {
  cancelarInscricao, confirmarOcorrencia, contarVisita, denunciarOcorrencia, pedirBairro, registrarOcorrencia, responderPergunta, salvarInscricao,
} from './acoes/moradores';
import {
  ajustarCidade, apagarComunicado, apagarContato, apagarPedidoBairro, definirAdministrador, definirAparelhoAdmin, removerAdministrador,
  salvarBairro, salvarCidade, salvarComunicado, salvarContato,
} from './acoes/painel';
import { administra, buscarCidade, cidadeNoAr, exigirCidade, exigirGeral, type Acao, type Admin } from './base/acesso';
import { chavePublicaDosAvisos } from './base/avisos';
import { banco } from './base/banco';
import { EM_PRODUCAO, config } from './base/config';
import { Erro, registrar } from './base/erro';
import { CAMINHO_FOTO, arquivoParaMostrar } from './base/fotos';
import { versaoDa } from './base/fundo';
import { buscarOcorrencia, indisponivel, publica } from './base/ocorrencias';
import { redeDoCabecalho } from './base/rede';
import { cidadesNoAr, lerHistorico, lerInscricao, lerMapa, lerMeus, lerMinhas, lerResolvidas } from './leituras/cidade';
import { cidadesDoAdmin, lerAparelhosDoAdmin, lerDaCidade, lerEquipe } from './leituras/painel';
import { svgBalanco } from './paginas/balanco';
import { pngDoSvg } from './paginas/desenho';
import { cartao, comEnderecoCompleto, comPrevia } from './paginas/ocorrencia';
import { cacheDoArquivo, carregarSite, enviarPronto, resumoCurto, type Pronto } from './paginas/site';
import { lerRelatorio } from './relatorio/ler';
import { pdfDoRelatorio } from './relatorio/pdf';
import { planilhaDoRelatorio } from './relatorio/planilha';
import { rodarTarefas } from './tarefas/relogio';

const ACOES: Record<string, Acao> = {
  registrarOcorrencia, confirmarOcorrencia, denunciarOcorrencia, enviarFoto, responderPergunta, salvarInscricao, cancelarInscricao, pedirBairro, contarVisita,
  moderarOcorrencia, enviarFotoDoPainel, ajustarCidade, salvarCidade, salvarBairro, apagarPedidoBairro, salvarContato, apagarContato, salvarComunicado, apagarComunicado,
  definirAdministrador, removerAdministrador, definirAparelhoAdmin,
};
const COM_FOTO = new Set(['enviarFoto', 'enviarFotoDoPainel']);
const ENTRADAS = { entrar, definirSenha, primeiroAcesso };

/* ---------- Quem está pedindo ---------- */

// Com "__Host-", o navegador só aceita o cookie por conexão segura e deste endereço exato
const COOKIE = EM_PRODUCAO ? { aparelho: '__Host-aparelho', painel: '__Host-painel' } : { aparelho: 'aparelho', painel: 'painel' };
const CHAVE = /^[A-Za-z0-9_-]{43}$/;

function lerCookie(req: Request, nome: string): string | undefined {
  for (const parte of (req.headers.cookie ?? '').split(';')) {
    const i = parte.indexOf('=');
    if (parte.slice(0, i).trim() === nome) {
      const v = parte.slice(i + 1).trim();
      return CHAVE.test(v) ? v : undefined;
    }
  }
  return undefined;
}
const gravarCookie = (res: Response, nome: string, valor: string, segundos: number) =>
  res.cookie(nome, valor, { httpOnly: true, secure: EM_PRODUCAO, sameSite: nome === COOKIE.painel ? 'strict' : 'lax', path: '/', maxAge: segundos * 1000 });

/** O banco guarda um resumo da chave, e não ela: quem ler o banco não consegue se passar por ninguém. */
const uidDaChave = (chave: string) => createHash('sha256').update(chave).digest('base64url').slice(0, 28);
const uidDe = (req: Request) => {
  const chave = lerCookie(req, COOKIE.aparelho);
  return chave ? uidDaChave(chave) : null;
};
const UM_ANO_S = 365 * 86_400;
/** A identificação do aparelho nasce no primeiro envio e é renovada a cada um. */
function garantirUid(req: Request, res: Response): string {
  const chave = lerCookie(req, COOKIE.aparelho) ?? randomBytes(32).toString('base64url');
  gravarCookie(res, COOKIE.aparelho, chave, UM_ANO_S);
  return uidDaChave(chave);
}

/** null só fora de produção, onde todos são este computador: aí cada sessão faz as vezes de uma rede. */
function redeDe(req: Request): string | null {
  const rede = redeDoCabecalho([req.get('x-forwarded-for'), req.socket.remoteAddress].filter(Boolean).join(','));
  if (rede || !EM_PRODUCAO) return rede;
  registrar('warn', 'Pedido sem endereço de rede reconhecível');
  return 'desconhecida';
}

const adminDe = (req: Request): Promise<Admin | null> => adminDaSessao(lerCookie(req, COOKIE.painel));
async function exigirAdmin(req: Request): Promise<Admin> {
  const a = await adminDe(req);
  if (!a) throw new Erro('sem-sessao', 'Entre no painel de novo.');
  return a;
}

/** Outro site não consegue fazer o navegador da pessoa enviar nada para cá em nome dela. */
function mesmaOrigem(req: Request, _res: Response, seguir: NextFunction): void {
  const origem = req.get('origin');
  const daqui = !origem || (URL.canParse(origem) && [req.get('host'), new URL(config.urlPublica).host].includes(new URL(origem).host));
  const site = req.get('sec-fetch-site');
  if (!daqui || (site && site !== 'same-origin' && site !== 'none')) throw new Erro('sem-permissao', 'Abra o site de novo e tente outra vez.');
  if (!req.is('application/json')) throw new Erro('dados-invalidos', 'Dados inválidos.');
  seguir();
}

/* ---------- O mapa, pronto na memória ---------- */

const VALE_MS = 5000;
const mapas = new Map<string, Pronto & { versao: number; ate: number }>();
const montando = new Map<string, Promise<Pronto>>();

/** Cem pessoas olhando o mapa ao mesmo tempo custam uma leitura ao banco a cada poucos segundos, e não cem. */
async function mapaPronto(cidadeId: string): Promise<Pronto> {
  const versao = versaoDa(cidadeId);
  const atual = mapas.get(cidadeId);
  if (atual && atual.versao === versao && atual.ate > Date.now()) return atual;
  const chave = `${cidadeId}@${versao}`;
  const emCurso = montando.get(chave);
  if (emCurso) return emCurso;
  const p = (async () => {
    const corpo = Buffer.from(JSON.stringify(await lerMapa(cidadeId)));
    const etag = resumoCurto(corpo);
    const novo = { corpo, etag, tipo: 'application/json; charset=utf-8', menor: atual?.etag === etag ? atual.menor : undefined, versao, ate: Date.now() + VALE_MS };
    mapas.set(cidadeId, novo);
    return novo;
  })().finally(() => montando.delete(chave));
  montando.set(chave, p);
  return p;
}

/** Montar um PDF ocupa o servidor por alguns segundos: dois pedidos juntos entram em fila. */
let ultimo: Promise<unknown> = Promise.resolve();
function umPorVez<T>(f: () => Promise<T>): Promise<T> {
  const p = ultimo.then(f);
  ultimo = p.catch(() => undefined);
  return p;
}

/* ---------- O servidor ---------- */

const texto = (v: unknown) => (typeof v === 'string' ? v : '');

export function criarApp(p: { pastaSite: string; pronto: () => boolean }) {
  const app = express();
  app.disable('x-powered-by');
  app.disable('etag');
  app.set('query parser', 'simple');

  app.use((_req, res, seguir) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'geolocation=(self), camera=(self), microphone=(), payment=()',
      'Content-Security-Policy':
        "default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
      ...(EM_PRODUCAO && { 'Strict-Transport-Security': 'max-age=31536000' }),
    });
    seguir();
  });

  /** Serve também para uma tarefa agendada da hospedagem acordar o site. */
  app.get('/api/saude', (_req, res) => {
    if (p.pronto()) void rodarTarefas();
    res.set('Cache-Control', 'no-store').status(p.pronto() ? 200 : 503).json({ ok: p.pronto() });
  });
  app.use(['/api', '/fotos', '/cartao'], (_req, res, seguir) => {
    if (!p.pronto()) throw new Erro('indisponivel', 'O site está voltando. Tente de novo em um minuto.');
    res.set('Cache-Control', 'no-store');
    seguir();
  });

  /* Enviar */
  const normal = express.json({ limit: '64kb' });
  const comFoto = express.json({ limit: '6mb' });
  app.post('/api/:acao', mesmaOrigem, (req, res, seguir) => (COM_FOTO.has(String(req.params.acao)) ? comFoto : normal)(req, res, seguir), async (req, res) => {
    const nome = String(req.params.acao);
    const dados = req.body as unknown;
    if (Object.hasOwn(ENTRADAS, nome)) {
      const chave = await ENTRADAS[nome as keyof typeof ENTRADAS](dados, redeDe(req));
      gravarCookie(res, COOKIE.painel, chave, DURACAO_SESSAO_S);
      return void res.json({ ok: true });
    }
    if (nome === 'sair') {
      const chave = lerCookie(req, COOKIE.painel);
      if (chave) await fecharSessao(chave);
      gravarCookie(res, COOKIE.painel, '', 0);
      return void res.json({ ok: true });
    }
    // Quem administra não infla a conta de visitas
    if (nome === 'contarVisita' && (await adminDe(req))) return void res.json({ ok: true });
    const acao = Object.hasOwn(ACOES, nome) ? ACOES[nome] : null;
    if (!acao) throw new Erro('nao-encontrado', 'Página não encontrada.');
    if (acao.quem === 'admin') res.json(await acao.fazer(dados, await exigirAdmin(req)));
    else if (acao.quem === 'morador') res.json(await acao.fazer(dados, { uid: garantirUid(req, res), rede: redeDe(req) }));
    else res.json(await acao.fazer(dados, redeDe(req)));
  });

  /* Ler: moradores */
  app.get('/api/cidades', async (_req, res) => void res.json(await cidadesNoAr()));
  app.get('/api/cidades/:cidade/mapa', async (req, res) => enviarPronto(req, res, await mapaPronto(req.params.cidade), 'no-cache'));
  app.get('/api/cidades/:cidade/resolvidas', async (req, res) => void res.json(await lerResolvidas(req.params.cidade)));
  app.get('/api/cidades/:cidade/ocorrencias/:id', async (req, res) => {
    await cidadeNoAr(req.params.cidade);
    const o = await buscarOcorrencia(req.params.cidade, req.params.id);
    if (!o?.visivel) throw indisponivel();
    const uid = uidDe(req);
    const [historico, minhas] = await Promise.all([lerHistorico(o.id), uid ? lerMinhas(uid, [o.id]) : {}]);
    res.json({ ocorrencia: publica(o), historico, minha: (minhas as Record<string, Confirmacao>)[o.id] ?? null } satisfies DetalheOcorrencia);
  });
  app.get('/api/cidades/:cidade/meus', async (req, res) => void res.json(await lerMeus(req.params.cidade, uidDe(req))));
  app.get('/api/cidades/:cidade/inscricao', async (req, res) => {
    const uid = uidDe(req);
    res.json(uid && (await lerInscricao(req.params.cidade, uid)));
  });
  app.get('/api/minhas', async (req, res) => {
    const uid = uidDe(req);
    const ids = texto(req.query.ids).split(',').filter((i) => /^[A-Za-z0-9_-]{6,40}$/.test(i)).slice(0, 60);
    res.json(uid ? await lerMinhas(uid, ids) : {});
  });

  /* Ler: painel */
  app.get('/api/painel/eu', async (req, res) => {
    const a = await adminDe(req);
    if (!a) return void res.json(null);
    const [cidades, aparelhos, chaveAvisos] = await Promise.all([cidadesDoAdmin(a), lerAparelhosDoAdmin(a), chavePublicaDosAvisos()]);
    res.json({ admin: a, cidades, aparelhos, chaveAvisos } satisfies EuNoPainel);
  });
  app.get('/api/painel/equipe', async (req, res) => void res.json(await lerEquipe(await exigirAdmin(req))));
  /** Para conferir a instalação: como o servidor enxerga quem chega e se o banco responde. */
  app.get('/api/painel/diagnostico', async (req, res) => {
    exigirGeral(await exigirAdmin(req));
    const v = await banco.uma<{ v: string }>('SELECT VERSION() v');
    res.json({
      rede: redeDe(req), encaminhadoPor: req.get('x-forwarded-for') ?? null, conexao: req.socket.remoteAddress ?? null, node: process.version,
      banco: v?.v, pastaFotos: config.pastaFotos, ligadoHaMin: Math.round(process.uptime() / 60), memoriaMb: Math.round(process.memoryUsage().rss / 1048576),
    });
  });
  /** O relatório em arquivo, para guardar ou enviar. */
  app.get('/api/painel/:cidade/relatorio.:final', async (req, res) => {
    const { cidade: id, final } = req.params;
    exigirCidade(await exigirAdmin(req), id);
    const cidade = await buscarCidade(id);
    if (!cidade || (final !== 'pdf' && final !== 'xlsx')) throw new Erro('nao-encontrado', 'Página não encontrada.');
    const consulta = new URL(req.originalUrl, 'http://x').searchParams;
    const r = await lerRelatorio(id, consulta);
    const arquivo = final === 'pdf' ? await umPorVez(() => pdfDoRelatorio(r, cidade, consulta.get('fotos') !== '0')) : planilhaDoRelatorio(r, cidade);
    res
      .type(final === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .set('Content-Disposition', `attachment; filename="${nomeDoArquivo(id, r.periodo, final)}"`)
      .end(arquivo);
  });
  /** O resumo do período em imagem, para postar. */
  app.get('/api/painel/:cidade/balanco.png', async (req, res) => {
    const id = req.params.cidade;
    exigirCidade(await exigirAdmin(req), id);
    const cidade = await buscarCidade(id);
    if (!cidade) throw new Erro('nao-encontrado', 'Página não encontrada.');
    const consulta = new URL(req.originalUrl, 'http://x').searchParams;
    const formato = consulta.get('formato');
    if (!ehFormato(formato)) throw new Erro('dados-invalidos', 'Escolha o formato da imagem.');
    const r = await lerRelatorio(id, consulta);
    const png = await umPorVez(async () => pngDoSvg(svgBalanco(resumirBalanco(r, cidade.categorias), r, cidade, formato)));
    res.type('image/png').set('Content-Disposition', `inline; filename="${nomeDaImagem(id, r.periodo, formato)}"`).end(png);
  });
  app.get('/api/painel/:cidade/:nome', async (req, res) => {
    const consulta = new URL(req.originalUrl, 'http://x').searchParams;
    res.json(await lerDaCidade(await exigirAdmin(req), req.params.cidade, req.params.nome, consulta));
  });

  /* Imagens */
  app.get('/fotos/:relato/:arquivo', async (req, res) => {
    // "-p" antes do final: a cópia leve da mesma foto, com as mesmas permissões
    const pequena = /-p\.(webp|jpg)$/.test(req.params.arquivo);
    const caminho = `${req.params.relato}/${req.params.arquivo.replace(/-p\./, '.')}`;
    const f = CAMINHO_FOTO.test(caminho)
      ? await banco.uma<{ cidade_id: string; publico: number }>(
          `SELECT o.cidade_id, f.aprovada AND o.visivel AND c.ativa publico FROM fotos f JOIN ocorrencias o ON o.id = f.ocorrencia_id
           JOIN cidades c ON c.id = o.cidade_id WHERE f.caminho = ?`,
          [caminho],
        )
      : null;
    if (f && !f.publico) {
      // Não aprovada, ou de relato fora do ar: só quem administra a cidade
      const a = await adminDe(req);
      if (!a || !administra(a, f.cidade_id)) throw new Erro('nao-encontrado', 'Foto não encontrada.');
    }
    if (!f) throw new Erro('nao-encontrado', 'Foto não encontrada.');
    // Curto, para uma foto tirada do ar não continuar abrindo por muito tempo
    // private: só o aparelho guarda. A rede da hospedagem manteria no ar, por até uma hora, uma foto já apagada
    res.set('Cache-Control', f.publico ? 'private, max-age=3600' : 'private, no-store').type(caminho.endsWith('.jpg') ? 'image/jpeg' : 'image/webp');
    res.sendFile(await arquivoParaMostrar(caminho, pequena), { dotfiles: 'allow', cacheControl: false, lastModified: false }, (e) => {
      if (e && !res.headersSent) res.status(404).set('Cache-Control', 'no-store').json({ codigo: 'nao-encontrado', mensagem: 'Foto não encontrada.' });
    });
  });
  app.get('/cartao/:cidade/:arquivo', async (req, res) => {
    const png = req.params.arquivo.endsWith('.png') ? await cartao(req.params.cidade, req.params.arquivo.slice(0, -4)) : null;
    if (!png) throw new Erro('nao-encontrado', 'Não encontrada.');
    res.set('Cache-Control', 'public, max-age=120').type('image/png').end(png);
  });

  /* O site */
  const site = carregarSite(p.pastaSite);
  const inicial = site.get('/index.html');
  const html = inicial && comEnderecoCompleto(inicial.corpo.toString('utf8'));
  if (inicial && html) {
    inicial.corpo = Buffer.from(html);
    inicial.etag = resumoCurto(inicial.corpo);
  }
  // O celular lê daqui o atalho da tela de início: no painel ele tem nome, ícone e página inicial próprios
  const doPainel = html && Buffer.from(html.replace('/manifest.webmanifest', '/painel.webmanifest').replace('/icones/icone-180.png', '/icones/painel-180.png'));
  const painel = inicial && doPainel ? { corpo: doPainel, etag: resumoCurto(doPainel), tipo: inicial.tipo } : inicial;
  app.use('/api', () => {
    throw new Erro('nao-encontrado', 'Página não encontrada.');
  });
  app.get('/:cidade/ocorrencia/:id', async (req, res, seguir) => {
    if (!html) return seguir();
    const corpo = Buffer.from(p.pronto() ? await comPrevia(html, req.params.cidade, req.params.id) : html);
    await enviarPronto(req, res, { corpo, etag: resumoCurto(corpo), tipo: 'text/html; charset=utf-8' }, 'no-cache');
  });
  app.use(async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return void res.status(405).set('Allow', 'GET, HEAD').end();
    const url = req.path === '/' ? '/index.html' : req.path;
    const arquivo = site.get(url);
    if (arquivo) return enviarPronto(req, res, arquivo, cacheDoArquivo(url));
    // Endereço de uma tela do site; com ponto no nome seria um arquivo que não existe
    if (inicial && painel && !/\.[a-z0-9]+$/i.test(url)) return enviarPronto(req, res, /^\/admin(\/|$)/.test(url) ? painel : inicial, 'no-cache');
    res.status(404).set('Cache-Control', 'no-store').type('text/plain').end('Página não encontrada.');
  });

  app.use((erro: unknown, req: Request, res: Response, _seguir: NextFunction) => {
    if (res.headersSent) return void res.destroy();
    res.set('Cache-Control', 'no-store');
    if (erro instanceof Erro) return void res.status(erro.http).json({ codigo: erro.codigo, mensagem: erro.message });
    const status = (erro as { status?: number }).status;
    if (status === 413) return void res.status(413).json({ codigo: 'dados-invalidos', mensagem: 'O envio está grande demais.' });
    if (status && status < 500) return void res.status(status).json({ codigo: 'dados-invalidos', mensagem: 'Dados inválidos.' });
    registrar('error', 'Falha ao atender', { metodo: req.method, caminho: req.path, erro: erro instanceof Error ? (erro.stack ?? erro.message) : String(erro) });
    res.status(500).json({ codigo: 'interno', mensagem: 'Algo deu errado. Tente de novo em instantes.' });
  });
  return app;
}
