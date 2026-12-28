import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { MapaCidade } from '../../shared/tipos';
import { SENHA, SITE, ate, banco, criarAdmin, criarCidade, erro, fecharTudo, navegador, pessoa, type Pessoa } from './apoio';

const C = 'cidade-acesso';
const DESLIGADA = 'cidade-desligada';
let geral: Pessoa;
let daqui: Pessoa;
let outra: Pessoa;
let ana: Pessoa;

beforeAll(async () => {
  await Promise.all([criarCidade(C), criarCidade(DESLIGADA, { ativa: false })]);
  [geral, daqui, outra, ana] = await Promise.all([
    pessoa(C, { papel: 'geral', cidades: [] }), pessoa(C, { papel: 'cidade', cidades: [C] }), pessoa(C, { papel: 'cidade', cidades: ['mococa'] }), pessoa(C),
  ]);
});
afterAll(fecharTudo);

const rede = () => ({ 'x-forwarded-for': `198.51.100.${1 + Math.floor(Math.random() * 250)}` });
const comunicado = {
  titulo: 'Manutenção na rede', texto: 'Das 8h às 12h, sem água.', orgaoNome: 'Companhia', orgaoTipo: 'concessionaria', categoria: 'agua',
  bairros: [], link: '', publicado: true, inicioEm: 1_700_000_000_000, fimEm: null,
};

describe('o que cada um lê', () => {
  it('cidade desligada some inteira para o público', async () => {
    for (const p of ['mapa', 'resolvidas', 'ocorrencias/abcdefg'])
      await expect(ana.ler(`/api/cidades/${DESLIGADA}/${p}`)).rejects.toEqual(erro('nao-encontrado'));
    expect((await ana.ler<{ id: string }[]>('/api/cidades')).map((c) => c.id)).not.toContain(DESLIGADA);
    const eu = await geral.ler<{ cidades: { id: string }[] }>('/api/painel/eu');
    expect(eu.cidades.map((c) => c.id)).toContain(DESLIGADA);
  });
  it('o painel só abre para quem administra aquela cidade', async () => {
    const paginas = ['bairros', 'contatos', 'comunicados', 'ocorrencias?visao=todas', 'ocorrencia?id=abcdefg', 'fotos', 'pedidos-bairro', 'estatisticas?desde=0', 'visitas?desde=2020-01-01', 'chegando?desde=0'];
    for (const p of paginas) {
      await expect(ana.ler(`/api/painel/${C}/${p}`)).rejects.toEqual(erro('sem-sessao'));
      await expect(outra.ler(`/api/painel/${C}/${p}`)).rejects.toEqual(erro('sem-permissao'));
      if (!p.startsWith('ocorrencia?')) expect(await daqui.ler(`/api/painel/${C}/${p}`)).toBeInstanceOf(Array);
    }
    await expect(daqui.ler(`/api/painel/${C}/constructor`)).rejects.toEqual(erro('nao-encontrado'));
    expect(await ana.ler('/api/painel/eu')).toBeNull();
    for (const p of ['equipe', 'diagnostico']) {
      await expect(ana.ler(`/api/painel/${p}`)).rejects.toEqual(erro('sem-sessao'));
      await expect(daqui.ler(`/api/painel/${p}`)).rejects.toEqual(erro('sem-permissao'));
    }
    expect(JSON.stringify(await geral.ler('/api/painel/equipe'))).not.toMatch(/senha/i);
    expect(await geral.ler('/api/painel/diagnostico')).toMatchObject({ rede: null, conexao: expect.stringContaining('127.0.0.1') });
  });
  it('o mapa não se repete quando nada mudou, e muda na hora quando muda', async () => {
    const url = `/api/cidades/${C}/mapa`;
    const a = await ana.pedir(url);
    const etag = a.headers.get('etag')!;
    expect((await ana.pedir(url, { headers: { 'if-none-match': etag } })).status).toBe(304);
    await ana.registrar({ categoria: 'agua', bairroId: 'b0' });
    const b = await ana.pedir(url, { headers: { 'if-none-match': etag } });
    expect(b.status).toBe(200);
    expect(((await b.json()) as MapaCidade).abertas).toHaveLength(1);
  });
});

describe('o que cada um muda', () => {
  it('telefones, no formato certo e só na própria cidade', async () => {
    const c = { id: 'ouvidoria', nome: 'Ouvidoria', telefone: '(19) 3682-7803', sobre: '', categorias: ['lixo'] };
    await daqui.chamar('salvarContato', c);
    await daqui.chamar('salvarContato', { ...c, sobre: 'Dias úteis' });
    expect((await ana.mapa()).contatos).toEqual([{ ...c, sobre: 'Dias úteis' }]);
    for (const ruim of [{ telefone: 'javascript:alert(1)' }, { telefone: '12' }, { nome: '' }, { sobre: 'x'.repeat(121) }, { categorias: ['barulho'] }, { categorias: 'lixo' }, { id: 'A B' }])
      await expect(daqui.chamar('salvarContato', { ...c, ...ruim })).rejects.toEqual(erro('dados-invalidos'));
    await expect(outra.chamar('salvarContato', c)).rejects.toEqual(erro('sem-permissao'));
    await expect(ana.chamar('apagarContato', c)).rejects.toEqual(erro('sem-sessao'));
    await daqui.chamar('apagarContato', c);
    expect((await ana.mapa()).contatos).toEqual([]);
  });
  it('bairros e pedidos de bairro', async () => {
    const b = { id: 'vila-nova', nome: 'Vila Nova', centro: { lat: -21.6, lng: -46.9 }, tipo: 'rural', ativo: true };
    await expect(outra.chamar('salvarBairro', b)).rejects.toEqual(erro('sem-permissao'));
    await expect(daqui.chamar('salvarBairro', { ...b, centro: { lat: 500, lng: 0 } })).rejects.toEqual(erro('dados-invalidos'));
    await daqui.chamar('salvarBairro', b);
    expect((await ana.mapa()).bairros.find((x) => x.id === b.id)).toEqual(b);
    await daqui.chamar('salvarBairro', { ...b, ativo: false });
    expect((await ana.mapa()).bairros.some((x) => x.id === b.id)).toBe(false);
    await ana.chamar('pedirBairro', { nome: 'Fartura' });
    await expect(outra.chamar('apagarPedidoBairro', { id: 'fartura' })).rejects.toEqual(erro('sem-permissao'));
    await daqui.chamar('apagarPedidoBairro', { id: 'fartura' });
    expect(await daqui.ler(`/api/painel/${C}/pedidos-bairro`)).toEqual([]);
  });
  it('a administração da cidade ajusta, mas não liga, desliga, renomeia nem cria cidade', async () => {
    await daqui.chamar('ajustarCidade', { relatosParaAvisar: 3, categorias: ['agua', 'lixo'], emailContato: 'contato@cidade.online', nome: 'Outra', ativa: false });
    expect((await ana.mapa()).cidade).toMatchObject({ relatosParaAvisar: 3, categorias: ['agua', 'lixo'], emailContato: 'contato@cidade.online', nome: 'São José do Rio Pardo', ativa: true });
    for (const ruim of [{ categorias: ['barulho'] }, { emailContato: 'contato' }, { emailContato: 'a@b.com?bcc=x@y.com' }, { emailContato: 7 }, { relatosParaAvisar: 0 }, {}])
      await expect(daqui.chamar('ajustarCidade', ruim)).rejects.toEqual(erro('dados-invalidos'));
    await expect(outra.chamar('ajustarCidade', { relatosParaAvisar: 1 })).rejects.toEqual(erro('sem-permissao'));
    const nova = {
      cidadeId: 'mococa-nova', nome: 'Mococa', uf: 'SP', codigoIbge: '3530508', centro: { lat: -21.46, lng: -47 }, zoom: 13,
      limites: { sul: -21.7, oeste: -47.2, norte: -21.3, leste: -46.8 }, categorias: ['agua'], ativa: true, fotosExigemAprovacao: true, relatosParaAvisar: 1, emailContato: '',
    };
    await expect(daqui.enviar('salvarCidade', { ...nova, cidadeId: C })).rejects.toEqual(erro('sem-permissao'));
    await geral.enviar('salvarCidade', nova);
    expect((await ana.ler<{ id: string }[]>('/api/cidades')).map((c) => c.id)).toContain('mococa-nova');
    await expect(geral.enviar('salvarCidade', { ...nova, limites: { sul: 1, norte: 0, oeste: 0, leste: 1 } })).rejects.toEqual(erro('dados-invalidos'));
    await geral.enviar('salvarCidade', { ...nova, ativa: false });
  });
  it('comunicado: válido entra e avisa uma vez, link sem https não', async () => {
    const quemQuer = await pessoa(C);
    const { aparelhoFalso } = await import('./apoio');
    await quemQuer.chamar('salvarInscricao', { aparelho: aparelhoFalso('c'), bairros: [], categorias: [], comunicados: true });
    for (const ruim of [{ link: 'javascript:alert(1)' }, { link: 'http://x.com' }, { titulo: 'x' }, { orgaoTipo: 'golpe' }, { inicioEm: 'hoje' }])
      await expect(daqui.chamar('salvarComunicado', { ...comunicado, ...ruim })).rejects.toEqual(erro('dados-invalidos'));
    await expect(outra.chamar('salvarComunicado', comunicado)).rejects.toEqual(erro('sem-permissao'));

    const { id } = await daqui.chamar<{ id: string }>('salvarComunicado', { ...comunicado, publicado: false });
    expect((await ana.mapa()).comunicados).toEqual([]);
    await daqui.chamar('salvarComunicado', { ...comunicado, id });
    await daqui.chamar('salvarComunicado', { ...comunicado, id, texto: 'Texto corrigido depois.' });
    expect((await ana.mapa()).comunicados).toMatchObject([{ id, texto: 'Texto corrigido depois.', orgaoNome: 'Companhia' }]);
    const avisos = () => banco.linhas("SELECT titulo, aparelhos FROM avisos WHERE cidade_id = ? AND id LIKE '%\\_oficial' AND situacao <> 'enviando'", [C]);
    expect(await ate(avisos, (l) => l.length > 0)).toEqual([{ titulo: 'Comunicado oficial: Companhia', aparelhos: 1 }]);
    // De outra cidade não mexe, nem dizendo que é da própria
    await expect(outra.enviar('salvarComunicado', { ...comunicado, cidadeId: 'mococa', id })).rejects.toEqual(erro('nao-encontrado'));
    await outra.enviar('apagarComunicado', { cidadeId: 'mococa', id });
    expect((await ana.mapa()).comunicados).toHaveLength(1);
    await daqui.chamar('apagarComunicado', { id });
    expect((await ana.mapa()).comunicados).toEqual([]);
  });
});

describe('equipe e senha', () => {
  it('convida por link, a pessoa cria a senha, e tirar o acesso vale na hora', async () => {
    const email = `prefeitura-${randomUUID().slice(0, 8)}@exemplo.test`;
    const dar = (papel: string, extra = {}) =>
      geral.enviar<{ linkSenha: string | null }>('definirAdministrador', { nome: 'Prefeitura', email: email.toUpperCase(), papel, cidades: papel === 'geral' ? [] : [C], ...extra });
    await expect(daqui.enviar('definirAdministrador', { nome: 'Xis', email, papel: 'geral', cidades: [] })).rejects.toEqual(erro('sem-permissao'));
    const { linkSenha } = await dar('cidade');
    expect(linkSenha).toMatch(/^https:\/\/teste\.exemplo\/admin\/senha#[A-Za-z0-9_-]{43}$/);
    const chave = linkSenha!.split('#')[1];

    const p = navegador();
    await expect(p.enviar('entrar', { email, senha: SENHA }, rede())).rejects.toEqual(erro('sem-permissao')); // ainda sem senha
    await expect(p.enviar('definirSenha', { chave, senha: 'curta' }, rede())).rejects.toEqual(erro('dados-invalidos'));
    await p.enviar('definirSenha', { chave, senha: 'uma-senha-boa' }, rede());
    expect(await p.ler('/api/painel/eu')).toMatchObject({ admin: { email, papel: 'cidade' }, cidades: [{ id: C }] });
    await expect(p.enviar('definirSenha', { chave, senha: 'outra-senha-boa' }, rede())).rejects.toEqual(erro('nao-encontrado')); // vale uma vez

    // Mudar o papel mantém a senha; senha nova derruba as sessões abertas
    expect((await dar('geral')).linkSenha).toBeNull();
    expect(await p.ler('/api/painel/eu')).toMatchObject({ admin: { papel: 'geral' } });
    const novo = (await dar('geral', { novoLink: true })).linkSenha!.split('#')[1];
    const q = navegador();
    await q.enviar('definirSenha', { chave: novo, senha: 'senha-trocada-1' }, rede());
    expect(await p.ler('/api/painel/eu')).toBeNull();
    await expect(p.enviar('entrar', { email, senha: 'uma-senha-boa' }, rede())).rejects.toEqual(erro('sem-permissao'));

    const { admin } = await q.ler<{ admin: { id: string } }>('/api/painel/eu');
    await geral.enviar('removerAdministrador', { uid: admin.id });
    expect(await q.ler('/api/painel/eu')).toBeNull();
    await expect(geral.enviar('removerAdministrador', { uid: geral.id })).rejects.toEqual(erro('fora-de-hora'));
  });
  it('sair encerra a sessão no servidor, não só no navegador', async () => {
    const { email } = await criarAdmin('cidade', [C]);
    const p = navegador();
    await p.enviar('entrar', { email, senha: SENHA }, rede());
    const copia = p.cookies.get('painel')!;
    expect(await banco.linhas('SELECT hash FROM sessoes WHERE hash = ?', [copia])).toEqual([]); // no banco fica só o resumo
    await p.enviar('sair', {});
    expect(p.cookies.has('painel')).toBe(false);
    expect(await (await fetch(`${SITE}/api/painel/eu`, { headers: { cookie: `painel=${copia}` } })).json()).toBeNull();
  });
  it('quem tenta adivinhar a senha é barrado, mesmo trocando de rede', async () => {
    const { email } = await criarAdmin('cidade', [C]);
    const p = navegador();
    const errar = (senha: string) => p.enviar('entrar', { email, senha }, rede());
    for (let i = 0; i < 10; i++) await expect(errar(`errada-${i}`)).rejects.toEqual(erro('sem-permissao'));
    await expect(errar(SENHA)).rejects.toEqual(erro('muitos-envios'));
    // E-mail que não existe recebe a mesma resposta
    await expect(p.enviar('entrar', { email: 'ninguem@exemplo.test', senha: 'x' }, rede())).rejects.toMatchObject({ message: 'E-mail ou senha incorretos.' });
  });
  it('primeiro acesso só com a chave da hospedagem', async () => {
    const p = navegador();
    const eu = { nome: 'Vinícius', email: 'dono@exemplo.test', senha: 'senha-do-dono-1' };
    await expect(p.enviar('primeiroAcesso', { ...eu, chave: 'errada' }, rede())).rejects.toEqual(erro('sem-permissao'));
    await p.enviar('primeiroAcesso', { ...eu, chave: process.env.CHAVE_INSTALACAO }, rede());
    expect(await p.ler('/api/painel/eu')).toMatchObject({ admin: { email: eu.email, papel: 'geral' } });
  });
});

describe('pedidos de fora do site', () => {
  const enviar = (headers: Record<string, string>, body = '{"cidadeId":"x"}') => fetch(`${SITE}/api/contarVisita`, { method: 'POST', headers, body });
  it('outro site não envia nada em nome da pessoa', async () => {
    const json = { 'content-type': 'application/json' };
    expect((await enviar({ ...json, origin: 'https://golpe.exemplo' })).status).toBe(403);
    expect((await enviar({ ...json, origin: 'null' })).status).toBe(403);
    expect((await enviar({ ...json, 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    // Formulário comum, que o navegador deixaria outro site enviar
    expect((await enviar({ 'content-type': 'text/plain', origin: SITE })).status).toBe(400);
    expect((await enviar({ ...json, origin: SITE }, '{quebrado')).status).toBe(400);
    expect((await enviar({ ...json, origin: SITE }, 'null')).status).toBe(400);
  });
  it('ação que não existe, inclusive com nome de coisa interna', async () => {
    for (const nome of ['naoExiste', 'constructor', '__proto__', 'toString'])
      await expect(ana.enviar(nome, {})).rejects.toEqual(erro('nao-encontrado'));
  });
  it('os cookies não são lidos por scripts nem vão a outro site', async () => {
    const { email } = await criarAdmin('cidade', [C]);
    const r = await fetch(`${SITE}/api/entrar`, { method: 'POST', headers: { 'content-type': 'application/json', ...rede() }, body: JSON.stringify({ email, senha: SENHA }) });
    expect(r.headers.get('set-cookie')).toMatch(/^painel=[A-Za-z0-9_-]{43}; .*HttpOnly; SameSite=Strict$/);
  });
});

describe('entrega do site', () => {
  it('telas, arquivos, cache e proteção', async () => {
    const pedir = async (caminho: string) => {
      const r = await fetch(SITE + caminho);
      return { status: r.status, tipo: r.headers.get('content-type'), cache: r.headers.get('cache-control'), texto: await r.text(), h: r.headers };
    };
    const inicio = await pedir('/');
    expect(inicio).toMatchObject({ status: 200, tipo: 'text/html; charset=utf-8', cache: 'no-cache' });
    expect(inicio.texto).toContain('content="https://teste.exemplo/icones/previa.png"');
    expect(inicio.h.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(inicio.h.get('x-content-type-options')).toBe('nosniff');
    expect(inicio.h.get('x-powered-by')).toBeNull();
    expect(await pedir('/qualquer-cidade/alertas')).toMatchObject({ status: 200, texto: inicio.texto });
    // O painel vira outro atalho na tela de início do celular
    for (const tela of ['/admin', '/admin/qualquer/tela']) {
      const painel = await pedir(tela);
      expect(painel).toMatchObject({ status: 200, tipo: 'text/html; charset=utf-8', cache: 'no-cache' });
      expect(painel.texto).toBe(inicio.texto.replace('/manifest.webmanifest', '/painel.webmanifest').replace('icone-180', 'painel-180'));
      expect(painel.texto).not.toBe(inicio.texto);
    }
    expect((await pedir('/administrar')).texto).toBe(inicio.texto);
    expect(await pedir('/sw.js')).toMatchObject({ status: 200, cache: 'no-cache' });
    const js = await pedir('/assets/a.js');
    expect(js).toMatchObject({ status: 200, cache: 'public, max-age=31536000, immutable' });
    for (const [aceita, vem] of [['gzip, deflate, br', 'br'], ['gzip', 'gzip'], ['identity', null]] as const) {
      const r = await fetch(`${SITE}/assets/a.js`, { headers: { 'accept-encoding': aceita } });
      expect(r.headers.get('content-encoding')).toBe(vem);
      expect(await r.text()).toBe(js.texto);
    }
    for (const nao of ['/assets/velho.js', '/.env', '/..%2f..%2fpackage.json', '/%2e%2e/package.json']) expect((await pedir(nao)).status).toBe(404);
    expect(await pedir('/api/naoExiste')).toMatchObject({ status: 404, tipo: 'application/json; charset=utf-8' });
  });
});
