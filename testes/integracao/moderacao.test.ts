import { getAuth } from 'firebase-admin/auth';
import { Timestamp } from 'firebase-admin/firestore';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from '../../functions/node_modules/sharp';
import type { Autoria } from '../../shared/tipos';
import { BALDE, CENTRO, HOSTING, aquecer, ate, balde, criarCidade, db, fecharTudo, ler, pessoa } from './apoio';

const C = 'cidade-painel';
const erro = (codigo: string) => expect.objectContaining({ code: `functions/${codigo}` });
type Pessoa = Awaited<ReturnType<typeof pessoa>>;
let admin: Pessoa;
let deFora: Pessoa;
let ana: Pessoa;

beforeAll(async () => {
  await Promise.all([
    criarCidade(C),
    aquecer('registrarOcorrencia', 'enviarFoto', 'moderarOcorrencia', 'definirAdministrador', 'lerFotoPendente', 'salvarInscricao', 'cartao', 'paginaOcorrencia'),
  ]);
  [admin, deFora, ana] = await Promise.all([
    pessoa(C, { papel: 'cidade', cidades: [C] }),
    pessoa(C, { papel: 'cidade', cidades: ['outra'] }),
    pessoa(C),
  ]);
});
afterAll(fecharTudo);

const autoria = async (id: string) =>
  (await db.doc(`cidades/${C}/ocorrencias/${id}/privado/autoria`).get()).data() as Autoria;
const existe = async (caminho: string) => (await balde.file(caminho).exists())[0];

/** JPEG com GPS dentro, como sai da câmera do celular. */
const fotoComGps = (width = 1600, height = 1200) =>
  sharp({ create: { width, height, channels: 3, background: '#888' } })
    .withExif({ IFD0: { Make: 'Camera Teste' }, IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '21/1 35/1 5958/100' } })
    .jpeg()
    .toBuffer();

const comFoto = async (bairroId: string, lat: number) => {
  const original = await fotoComGps();
  expect((await sharp(original).metadata()).exif).toBeDefined();
  const { ocorrenciaId: id } = await ana.registrar({ categoria: 'buracos', bairroId, gravidade: 'leve', local: { lat, lng: CENTRO.lng } });
  return { id, r: await ana.enviarFoto(id, original) };
};

describe('fotos', () => {
  it('perde o GPS, diminui, espera aprovação e só então fica pública', async () => {
    const { id, r } = await comFoto('b0', -21.6);
    expect(r).toEqual({ emAnalise: true });
    expect(await ler(C, id)).toMatchObject({ fotos: [], fotosPendentes: 1 });

    const [pendente] = (await autoria(id)).fotosPendentes;
    const [bytes] = await balde.file(pendente.caminho).download();
    const meta = await sharp(bytes).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.width).toBe(1400);

    const pedido = { ocorrenciaId: id, caminho: pendente.caminho };
    await expect(ana.chamar('lerFotoPendente', pedido)).rejects.toEqual(erro('permission-denied'));
    expect((await admin.chamar<{ jpeg: string }>('lerFotoPendente', pedido)).jpeg.length).toBeGreaterThan(100);

    await admin.moderar(id, { tipo: 'foto', caminho: pendente.caminho, aprovar: true });
    const oc = (await ler(C, id))!;
    expect(oc.fotosPendentes).toBe(0);
    expect(oc.fotos[0].caminho).toMatch(new RegExp(`^publico/${C}/${id}/`));
    expect(await existe(pendente.caminho)).toBe(false);
    expect(await existe(oc.fotos[0].caminho)).toBe(true);
  });
  it('sai do ar junto com o relato e volta com ele', async () => {
    const caio = await pessoa(C);
    const { ocorrenciaId: id } = await caio.registrar({ categoria: 'lixo', bairroId: 'b2', local: { lat: -21.68, lng: CENTRO.lng } });
    await caio.enviarFoto(id, await fotoComGps(300, 200));
    const [p] = (await autoria(id)).fotosPendentes;
    await admin.moderar(id, { tipo: 'foto', caminho: p.caminho, aprovar: true });
    const publica = (await ler(C, id))!.fotos[0].caminho;
    const abrir = async (caminho: string) =>
      (await fetch(`http://127.0.0.1:9219/v0/b/${BALDE}/o/${encodeURIComponent(caminho)}?alt=media`)).status;
    expect(await abrir(publica)).toBe(200);

    await admin.moderar(id, { tipo: 'visibilidade', visivel: false });
    const oculta = (await ate(() => ler(C, id), (o) => o!.fotos[0].caminho.startsWith('ocultas/')))!.fotos[0].caminho;
    expect(await abrir(publica)).not.toBe(200);
    expect(await abrir(oculta)).toBe(403);
    const pedido = { ocorrenciaId: id, caminho: oculta };
    expect((await admin.chamar<{ jpeg: string }>('lerFotoPendente', pedido)).jpeg.length).toBeGreaterThan(100);
    await expect(caio.chamar('lerFotoPendente', pedido)).rejects.toEqual(erro('permission-denied'));

    await admin.moderar(id, { tipo: 'visibilidade', visivel: true });
    expect((await ate(() => ler(C, id), (o) => o!.fotos[0].caminho === publica))!.fotos[0].caminho).toBe(publica);
    expect(await abrir(publica)).toBe(200);
    expect(await existe(oculta)).toBe(false);
  });
  it('recusada é apagada', async () => {
    const { id } = await comFoto('b1', -21.61);
    const [p] = (await autoria(id)).fotosPendentes;
    await admin.moderar(id, { tipo: 'foto', caminho: p.caminho, aprovar: false });
    expect(await existe(p.caminho)).toBe(false);
    expect(await ler(C, id)).toMatchObject({ fotos: [], fotosPendentes: 0 });
  });
  it('recusa o que não é JPEG, o que é grande demais e a foto de quem não criou o relato', async () => {
    const buraco = (lat: number) => ({ categoria: 'buracos', bairroId: 'b2', gravidade: 'leve', local: { lat, lng: CENTRO.lng } }) as const;
    const { ocorrenciaId: id } = await ana.registrar(buraco(-21.63));
    await expect(ana.enviarFoto(id, Buffer.from('<script>alert(1)</script>'.repeat(9)))).rejects.toEqual(erro('invalid-argument'));
    await expect(ana.enviarFoto(id, await fotoComGps(2400, 1800))).rejects.toEqual(erro('invalid-argument'));
    await expect(ana.enviarFoto(id, Buffer.alloc(4 * 1024 * 1024 + 3, 0xff))).rejects.toEqual(erro('invalid-argument'));
    await expect(admin.enviarFoto(id, await fotoComGps())).rejects.toEqual(erro('permission-denied'));
    expect(await ler(C, id)).toMatchObject({ visivel: true, fotos: [], fotosPendentes: 0 });

    const velho = await ana.registrar(buraco(-21.64));
    await db.doc(`cidades/${C}/ocorrencias/${velho.ocorrenciaId}`).update({ criadaEm: Timestamp.fromMillis(Date.now() - 3_600_000) });
    await expect(ana.enviarFoto(velho.ocorrenciaId, await fotoComGps())).rejects.toEqual(erro('failed-precondition'));
  });
  it('cada relato aceita três fotos, mesmo com envios simultâneos', async () => {
    const { ocorrenciaId: id } = await (await pessoa(C)).registrar({ categoria: 'agua', bairroId: 'b8' });
    await expect(ana.enviarFoto(id, await fotoComGps(300, 200))).rejects.toEqual(erro('permission-denied'));

    const beto = await pessoa(C);
    const { ocorrenciaId } = await beto.registrar({ categoria: 'lixo', bairroId: 'b2', local: { lat: -21.67, lng: CENTRO.lng } });
    const jpg = await fotoComGps(300, 200);
    const r = await Promise.allSettled(Array.from({ length: 5 }, () => beto.enviarFoto(ocorrenciaId, jpg)));
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(3);
    expect((await ler(C, ocorrenciaId))!.fotosPendentes).toBe(3);
    const [guardadas] = await balde.getFiles({ prefix: `pendentes/${C}/${ocorrenciaId}/` });
    expect(guardadas).toHaveLength(3);
  }, 60_000);
});

describe('painel', () => {
  it('morador e administrador de outra cidade não moderam', async () => {
    const { ocorrenciaId } = await ana.registrar({ categoria: 'agua', bairroId: 'b3' });
    for (const p of [ana, deFora])
      await expect(p.moderar(ocorrenciaId, { tipo: 'visibilidade', visivel: false })).rejects.toEqual(erro('permission-denied'));
    await expect(admin.chamar('definirAdministrador', { nome: 'Xis', email: 'x@exemplo.test', papel: 'geral', cidades: [] })).rejects.toEqual(erro('permission-denied'));
  });
  it('muda status com nota, reabre zerando votos, corrige bairro', async () => {
    const beto = await pessoa(C);
    const { ocorrenciaId: id } = await ana.registrar({ categoria: 'energia', bairroId: 'b3' });
    await beto.votar(id, 'resolvido');
    await admin.moderar(id, { tipo: 'status', status: 'em_andamento', nota: 'Equipe a caminho' });
    await admin.moderar(id, { tipo: 'status', status: 'resolvida' });
    await admin.moderar(id, { tipo: 'status', status: 'aberta' });
    expect(await ler(C, id)).toMatchObject({ status: 'aberta', votosResolvido: 0, resolvidaEm: null });
    expect(await beto.votar(id, 'resolvido')).toMatchObject({ status: 'aberta', faltam: 1 });
    const h = await db.collection(`cidades/${C}/ocorrencias/${id}/historico`).orderBy('em').get();
    expect(h.docs.map((d) => [d.get('para'), d.get('origem')])).toEqual([
      ['aberta', 'moradores'], ['em_andamento', 'administracao'], ['resolvida', 'administracao'], ['aberta', 'administracao'],
    ]);
    await admin.moderar(id, { tipo: 'editar', descricao: 'Corrigida', bairroId: 'b4' });
    expect(await ler(C, id)).toMatchObject({ bairroId: 'b4', bairroNome: 'Bairro 4', descricao: 'Corrigida' });
  });
  it('suspende quem relatou e exclui tudo, fotos inclusive', async () => {
    const spam = await pessoa(C);
    const { ocorrenciaId } = await spam.registrar({ categoria: 'agua', bairroId: 'b5' });
    await admin.moderar(ocorrenciaId, { tipo: 'bloquearAutor' });
    expect((await ler(C, ocorrenciaId))!.visivel).toBe(false);
    await expect(spam.registrar({ categoria: 'agua', bairroId: 'b6' })).rejects.toEqual(erro('permission-denied'));

    const { id } = await comFoto('b6', -21.65);
    const [p] = (await autoria(id)).fotosPendentes;
    await admin.moderar(id, { tipo: 'excluir' });
    expect(await ler(C, id)).toBeUndefined();
    expect(await autoria(id)).toBeUndefined();
    expect(await existe(p.caminho)).toBe(false);
  });
});

describe('equipe', () => {
  const conta = async (acao: 'signUp' | 'signInWithPassword', email: string, password: string) => {
    const r = await fetch(`http://127.0.0.1:9209/identitytoolkit.googleapis.com/v1/accounts:${acao}?key=teste`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    });
    return (await r.json()) as { localId?: string; idToken?: string; error?: { message: string } };
  };
  it('quem cadastrou antes o e-mail de outra pessoa não herda o acesso dela', async () => {
    const geral = await pessoa(C, { papel: 'geral', cidades: [] });
    const email = 'prefeitura@exemplo.test';
    const intruso = await conta('signUp', email, 'senha-do-intruso');
    expect(intruso.localId).toBeTruthy();

    const dar = (papel: string) =>
      geral.chamar<{ linkSenha: string | null }>('definirAdministrador', { nome: 'Prefeitura', email, papel, cidades: papel === 'geral' ? [] : [C] });
    expect((await dar('cidade')).linkSenha).toMatch(/^http/);
    expect((await conta('signInWithPassword', email, 'senha-do-intruso')).error).toBeDefined();
    expect((await db.doc(`administradores/${intruso.localId}`).get()).exists).toBe(false);
    // A sessão que ele já tinha aberta também não vale nada
    const r = await fetch('http://127.0.0.1:5211/demo-cidade-alerta-teste/southamerica-east1/moderarOcorrencia', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${intruso.idToken}` },
      body: JSON.stringify({ data: { cidadeId: C, ocorrenciaId: 'qualquer1', acao: { tipo: 'excluir' } } }),
    });
    expect(r.status).toBe(403);

    // Mudar o papel de quem já é da equipe mantém a conta e a senha
    const { uid } = await getAuth().getUserByEmail(email);
    expect((await dar('geral')).linkSenha).toBeNull();
    expect((await getAuth().getUserByEmail(email)).uid).toBe(uid);
    expect((await db.doc(`administradores/${uid}`).get()).get('papel')).toBe('geral');
  });
});

describe('WhatsApp', () => {
  it('gera o card e a prévia do link; relato oculto não vaza', async () => {
    const { ocorrenciaId: id } = await ana.registrar({ categoria: 'agua', bairroId: 'b7' });
    await db.doc(`cidades/${C}/ocorrencias/${id}`).update({ bairroNome: 'Vila "A" <b>' });
    const card = await fetch(`${HOSTING}/cartao/${C}/${id}.png`);
    expect(card.headers.get('content-type')).toBe('image/png');
    expect(await sharp(Buffer.from(await card.arrayBuffer())).metadata()).toMatchObject({ width: 1200, height: 630 });

    const html = await (await fetch(`${HOSTING}/${C}/ocorrencia/${id}`)).text();
    expect(html).toContain('<meta property="og:title" content="Falta de água: Vila &quot;A&quot; &lt;b&gt;">');
    expect(html).toContain(`/cartao/${C}/${id}.png?v=`);
    expect(html).toContain('id="raiz"');

    await admin.moderar(id, { tipo: 'visibilidade', visivel: false });
    // ?x= evita a cópia guardada pelo Hosting
    expect((await fetch(`${HOSTING}/cartao/${C}/${id}.png?x=1`)).status).toBe(404);
    expect(await (await fetch(`${HOSTING}/${C}/ocorrencia/${id}?x=1`)).text()).not.toContain('Falta de água');
  });
});

describe('inscrição', () => {
  const token = 'token-de-teste-1234567890';
  it('salva, troca e cancela', async () => {
    const ref = db.doc(`cidades/${C}/inscricoes/${ana.uid}`);
    await ana.chamar('salvarInscricao', { token, bairros: ['b0', 'b1'], categorias: ['agua', 'energia'], comunicados: true });
    expect((await ref.get()).get('topicos')).toHaveLength(5);
    await ana.chamar('salvarInscricao', { token, bairros: [], categorias: ['agua'], comunicados: false });
    expect((await ref.get()).get('topicos')).toEqual([`oc_${C}_~todos_agua`]);
    await expect(ana.chamar('salvarInscricao', { token, bairros: [], categorias: [], comunicados: false })).rejects.toEqual(erro('invalid-argument'));
    await ana.chamar('cancelarInscricao', {});
    expect((await ref.get()).exists).toBe(false);
  });
});
