import { existsSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { get } from 'node:http';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../../servidor/base/config';
import { arquivoDaFoto } from '../../servidor/base/fotos';
import { caminhoPequena } from '../../shared/texto';
import { CENTRO, SITE, aparelhoFalso, banco, criarCidade, erro, fecharTudo, ler, pessoa, type Pessoa } from './apoio';

const C = 'cidade-painel';
let admin: Pessoa;
let deFora: Pessoa;
let ana: Pessoa;

beforeAll(async () => {
  await criarCidade(C);
  [admin, deFora, ana] = await Promise.all([
    pessoa(C, { papel: 'cidade', cidades: [C] }),
    pessoa(C, { papel: 'cidade', cidades: ['outra'] }),
    pessoa(C),
  ]);
});
afterAll(fecharTudo);

const pendentes = async (id: string) => (await admin.detalheAdmin(id)).autoria.fotosPendentes;
const pequenaDe = (caminho: string) => caminhoPequena(arquivoDaFoto(caminho));
/** A foto e a cópia leve andam juntas: ou as duas, ou nenhuma. */
const existe = (caminho: string) => {
  const [inteira, pequena] = [existsSync(arquivoDaFoto(caminho)), existsSync(pequenaDe(caminho))];
  expect(pequena).toBe(inteira);
  return inteira;
};
const abrir = async (p: Pessoa, caminho: string) => {
  const r = await p.pedir(`/fotos/${caminho}`);
  return { status: r.status, cache: r.headers.get('cache-control'), tipo: r.headers.get('content-type') };
};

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

    const [{ caminho }] = await pendentes(id);
    for (const [arquivo, largura] of [[arquivoDaFoto(caminho), 1600], [pequenaDe(caminho), 900]] as const) {
      const meta = await sharp(readFileSync(arquivo)).metadata();
      expect(meta).toMatchObject({ width: largura, format: 'webp' });
      expect(meta.exif).toBeUndefined();
    }

    // Nem quem enviou vê antes da aprovação; só a administração desta cidade
    for (const c of [caminho, caminhoPequena(caminho)]) {
      for (const p of [ana, deFora]) expect((await abrir(p, c)).status).toBe(404);
      expect(await abrir(admin, c)).toEqual({ status: 200, cache: 'private, no-store', tipo: 'image/webp' });
    }
    expect(await admin.ler(`/api/painel/${C}/fotos`)).toMatchObject([{ ocorrencia: { id }, pendentes: [{ caminho }] }]);

    await admin.moderar(id, { tipo: 'foto', caminho, aprovar: true });
    expect(await ler(C, id)).toMatchObject({ fotos: [{ caminho, largura: 1600 }], fotosPendentes: 0 });
    for (const c of [caminho, caminhoPequena(caminho)]) expect(await abrir(ana, c)).toEqual({ status: 200, cache: 'private, max-age=3600', tipo: 'image/webp' });
    await expect(admin.moderar(id, { tipo: 'foto', caminho, aprovar: false })).rejects.toEqual(erro('nao-encontrado'));
    expect(existe(caminho)).toBe(true);
  });
  it('as fotos antigas, em JPEG e sem cópia leve, continuam abrindo', async () => {
    const dora = await pessoa(C);
    const { ocorrenciaId: id } = await dora.registrar({ categoria: 'lixo', bairroId: 'b2', local: { lat: -21.69, lng: CENTRO.lng } });
    await dora.enviarFoto(id, await fotoComGps(300, 200));
    const [{ caminho }] = await pendentes(id);
    const antiga = caminho.replace('.webp', '.jpg');
    renameSync(arquivoDaFoto(caminho), arquivoDaFoto(antiga));
    rmSync(pequenaDe(caminho));
    await banco.mudar('UPDATE fotos SET caminho = ?, aprovada = 1 WHERE caminho = ?', [antiga, caminho]);
    for (const c of [antiga, caminhoPequena(antiga)]) expect(await abrir(dora, c)).toMatchObject({ status: 200, tipo: 'image/jpeg' });
    await admin.moderar(id, { tipo: 'removerFoto', caminho: antiga });
    expect(existe(antiga)).toBe(false);
  });
  it('sai do ar junto com o relato e volta com ele', async () => {
    const caio = await pessoa(C);
    const { ocorrenciaId: id } = await caio.registrar({ categoria: 'lixo', bairroId: 'b2', local: { lat: -21.68, lng: CENTRO.lng } });
    await caio.enviarFoto(id, await fotoComGps(300, 200));
    const [{ caminho }] = await pendentes(id);
    await admin.moderar(id, { tipo: 'foto', caminho, aprovar: true });
    expect((await abrir(caio, caminho)).status).toBe(200);

    await admin.moderar(id, { tipo: 'visibilidade', visivel: false });
    for (const p of [caio, deFora]) expect((await abrir(p, caminho)).status).toBe(404);
    expect((await abrir(admin, caminho)).status).toBe(200);

    await admin.moderar(id, { tipo: 'visibilidade', visivel: true });
    expect((await abrir(caio, caminho)).status).toBe(200);
    await admin.moderar(id, { tipo: 'removerFoto', caminho });
    expect((await abrir(caio, caminho)).status).toBe(404);
    expect(existe(caminho)).toBe(false);
  });
  it('recusada é apagada', async () => {
    const { id } = await comFoto('b1', -21.61);
    const [{ caminho }] = await pendentes(id);
    await admin.moderar(id, { tipo: 'foto', caminho, aprovar: false });
    expect(existe(caminho)).toBe(false);
    expect(await ler(C, id)).toMatchObject({ fotos: [], fotosPendentes: 0 });
  });
  it('recusa o que não é JPEG, o que é grande demais e a foto de quem não criou o relato', async () => {
    const buraco = (lat: number) => ({ categoria: 'buracos', bairroId: 'b2', gravidade: 'leve', local: { lat, lng: CENTRO.lng } }) as const;
    const { ocorrenciaId: id } = await ana.registrar(buraco(-21.63));
    await expect(ana.enviarFoto(id, Buffer.from('<script>alert(1)</script>'.repeat(9)))).rejects.toEqual(erro('dados-invalidos'));
    await expect(ana.enviarFoto(id, await fotoComGps(2400, 1800))).rejects.toEqual(erro('dados-invalidos'));
    await expect(ana.enviarFoto(id, Buffer.alloc(4 * 1024 * 1024 + 3, 0xff))).rejects.toEqual(erro('dados-invalidos'));
    await expect(ana.enviarFoto(id, Buffer.alloc(7 * 1024 * 1024, 0xff))).rejects.toMatchObject({ status: 413 });
    await expect(admin.enviarFoto(id, await fotoComGps())).rejects.toEqual(erro('sem-permissao'));
    expect(await ler(C, id)).toMatchObject({ visivel: true, fotos: [], fotosPendentes: 0 });

    const velho = await ana.registrar(buraco(-21.64));
    await banco.mudar('UPDATE ocorrencias SET criada_em = ? WHERE id = ?', [Date.now() - 3_600_000, velho.ocorrenciaId]);
    await expect(ana.enviarFoto(velho.ocorrenciaId, await fotoComGps())).rejects.toEqual(erro('fora-de-hora'));
  });
  it('cada relato aceita três fotos, mesmo com envios simultâneos', async () => {
    const { ocorrenciaId: id } = await (await pessoa(C)).registrar({ categoria: 'agua', bairroId: 'b8' });
    await expect(ana.enviarFoto(id, await fotoComGps(300, 200))).rejects.toEqual(erro('sem-permissao'));

    const beto = await pessoa(C);
    const { ocorrenciaId } = await beto.registrar({ categoria: 'lixo', bairroId: 'b2', local: { lat: -21.67, lng: CENTRO.lng } });
    const jpg = await fotoComGps(300, 200);
    const r = await Promise.allSettled(Array.from({ length: 5 }, () => beto.enviarFoto(ocorrenciaId, jpg)));
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(3);
    expect((await ler(C, ocorrenciaId))!.fotosPendentes).toBe(3);
    // Três fotos, cada uma com a cópia leve
    expect(readdirSync(join(config.pastaFotos, ocorrenciaId))).toHaveLength(6);
  });
  it('não abre nada fora da pasta de fotos', async () => {
    // Pedido cru: o fetch arrumaria o endereço antes de enviar
    const cru = (path: string) =>
      new Promise<number>((ok, falhar) => get({ host: '127.0.0.1', port: process.env.PORT, path }, (r) => ok(r.resume().statusCode!)).on('error', falhar));
    for (const c of ['..%2f..%2fpackage.json/x', 'abcdefg/..%2f..%2f..%2fpackage.json', 'abcdefg/../../../package.json', '%2e%2e/%2e%2e/package.json', '../../package.json'])
      expect(await cru(`/fotos/${c}`)).toBe(404);
  });
});

describe('painel', () => {
  it('morador e administrador de outra cidade não moderam', async () => {
    const { ocorrenciaId } = await ana.registrar({ categoria: 'agua', bairroId: 'b3' });
    await expect(ana.moderar(ocorrenciaId, { tipo: 'visibilidade', visivel: false })).rejects.toEqual(erro('sem-sessao'));
    await expect(deFora.moderar(ocorrenciaId, { tipo: 'visibilidade', visivel: false })).rejects.toEqual(erro('sem-permissao'));
    // Dizer que o relato é da própria cidade não adianta
    await expect(deFora.enviar('moderarOcorrencia', { cidadeId: 'outra', ocorrenciaId, acao: { tipo: 'excluir' } })).rejects.toEqual(erro('nao-encontrado'));
    expect((await ler(C, ocorrenciaId))!.visivel).toBe(true);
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
    const { historico } = await admin.detalheAdmin(id);
    // Do mais novo para o mais antigo, mesmo quando caem no mesmo instante
    expect(historico.map((h) => [h.para, h.origem, h.nota])).toEqual([
      ['aberta', 'administracao', ''], ['resolvida', 'administracao', ''], ['em_andamento', 'administracao', 'Equipe a caminho'], ['aberta', 'moradores', ''],
    ]);
    await admin.moderar(id, { tipo: 'editar', descricao: 'Corrigida', bairroId: 'b4' });
    expect(await ler(C, id)).toMatchObject({ bairroId: 'b4', bairroNome: 'Bairro 4', descricao: 'Corrigida' });
  });
  it('transforma a falta do bairro em um ponto só, e corrige o ponto de um buraco', async () => {
    const { ocorrenciaId: id } = await (await pessoa(C)).registrar({ categoria: 'agua', bairroId: 'b12', descricao: 'Sem água na praça' });
    expect(await ler(C, id)).toMatchObject({ noPonto: false });
    const corrigir = (local: object) => admin.moderar(id, { tipo: 'editar', descricao: 'Sem água na praça', bairroId: 'b12', local } as never);
    await corrigir({ lat: -21.61234, lng: -46.88123 });
    const oc = (await ler(C, id))!;
    expect(oc).toMatchObject({ noPonto: true, local: { lat: -21.6123, lng: -46.8812 } });
    // Ganha o prazo de um ponto: um dia até a pergunta, e não seis horas
    expect(oc.perguntarEm - oc.ultimoRelatoEm).toBe(24 * 3_600_000);
    await expect(corrigir({ lat: -23.5, lng: -46.6 })).rejects.toEqual(erro('dados-invalidos'));

    const { ocorrenciaId: bur } = await (await pessoa(C)).registrar({ categoria: 'buracos', bairroId: 'b12', gravidade: 'leve', local: { lat: -21.5, lng: CENTRO.lng } });
    await admin.moderar(bur, { tipo: 'editar', descricao: '', bairroId: 'b12', local: { lat: -21.501, lng: CENTRO.lng } });
    expect(await ler(C, bur)).toMatchObject({ noPonto: true, local: { lat: -21.501 } });
    // O ponto novo é o que vale para achar relatos repetidos
    const outro = { categoria: 'buracos', bairroId: 'b12', gravidade: 'leve', local: { lat: -21.501, lng: CENTRO.lng } } as const;
    expect(await (await pessoa(C)).registrar(outro)).toMatchObject({ resultado: 'parecida', ocorrenciaId: bur });
  });
  it('suspende quem relatou e exclui tudo, fotos inclusive', async () => {
    const spam = await pessoa(C);
    const { ocorrenciaId } = await spam.registrar({ categoria: 'agua', bairroId: 'b5' });
    await admin.moderar(ocorrenciaId, { tipo: 'bloquearAutor' });
    expect((await ler(C, ocorrenciaId))!.visivel).toBe(false);
    await expect(spam.registrar({ categoria: 'agua', bairroId: 'b6' })).rejects.toEqual(erro('sem-permissao'));

    const { id } = await comFoto('b6', -21.65);
    const [{ caminho }] = await pendentes(id);
    await admin.moderar(id, { tipo: 'excluir' });
    expect(await ler(C, id)).toBeUndefined();
    await expect(admin.detalheAdmin(id)).rejects.toEqual(erro('nao-encontrado'));
    for (const t of ['fotos', 'confirmacoes', 'historico']) expect(await banco.linhas(`SELECT 1 FROM ${t} WHERE ocorrencia_id = ?`, [id])).toEqual([]);
    expect(existe(caminho)).toBe(false);
  });
  it('as listas mostram o que o morador não vê', async () => {
    const { ocorrenciaId: id } = await (await pessoa(C)).registrar({ categoria: 'agua', bairroId: 'b9' });
    await admin.moderar(id, { tipo: 'visibilidade', visivel: false });
    const lista = async (visao: string) => (await admin.ler<{ id: string; denuncias: number }[]>(`/api/painel/${C}/ocorrencias?visao=${visao}`)).map((o) => o.id);
    for (const v of ['ativas', 'ocultas', 'todas']) expect(await lista(v)).toContain(id);
    for (const v of ['denunciadas', 'resolvidas']) expect(await lista(v)).not.toContain(id);
    await expect(lista('constructor')).rejects.toEqual(erro('dados-invalidos'));
  });
});

describe('WhatsApp', () => {
  it('gera o card e a prévia do link; relato oculto não vaza', async () => {
    const { ocorrenciaId: id } = await (await pessoa(C)).registrar({ categoria: 'agua', bairroId: 'b7' });
    await banco.mudar('UPDATE ocorrencias SET bairro_nome = ? WHERE id = ?', ['Vila "A" <b>', id]);
    const card = await fetch(`${SITE}/cartao/${C}/${id}.png`);
    expect(card.headers.get('content-type')).toBe('image/png');
    expect(await sharp(Buffer.from(await card.arrayBuffer())).metadata()).toMatchObject({ width: 1200, height: 630 });

    const html = await (await fetch(`${SITE}/${C}/ocorrencia/${id}`)).text();
    expect(html).toContain('<meta property="og:title" content="Falta de água: Vila &quot;A&quot; &lt;b&gt;">');
    expect(html).toContain(`https://teste.exemplo/cartao/${C}/${id}.png?v=`);
    expect(html).toContain('id="raiz"');

    await admin.moderar(id, { tipo: 'visibilidade', visivel: false });
    expect((await fetch(`${SITE}/cartao/${C}/${id}.png`)).status).toBe(404);
    const oculta = await fetch(`${SITE}/${C}/ocorrencia/${id}`);
    expect(oculta.status).toBe(200);
    expect(await oculta.text()).not.toContain('Falta de água:');
  });
});

describe('inscrição', () => {
  const caminho = `/api/cidades/${C}/inscricao`;
  it('salva, troca e cancela', async () => {
    const aparelho = aparelhoFalso('ana');
    await ana.chamar('salvarInscricao', { aparelho, bairros: ['b0', 'b1', 'b1'], categorias: ['agua', 'energia'], comunicados: true });
    expect(await ana.ler(caminho)).toEqual({ bairros: ['b0', 'b1'], categorias: ['agua', 'energia'], comunicados: true, perguntas: false });
    await ana.chamar('salvarInscricao', { aparelho, bairros: [], categorias: ['agua'], comunicados: false });
    expect(await ana.ler(caminho)).toMatchObject({ bairros: [], categorias: ['agua'], comunicados: false });
    await expect(ana.chamar('salvarInscricao', { aparelho, bairros: [], categorias: [], comunicados: false })).rejects.toEqual(erro('dados-invalidos'));
    // Quem limpou os dados do site e ativou de novo no mesmo aparelho não recebe em dobro
    const mesma = await pessoa(C);
    await mesma.chamar('salvarInscricao', { aparelho, bairros: [], categorias: ['agua'], comunicados: false });
    expect(await ana.ler(caminho)).toBeNull();
    await mesma.chamar('cancelarInscricao', {});
    expect(await mesma.ler(caminho)).toBeNull();
  });
  it('só aceita o endereço de um serviço de avisos de verdade', async () => {
    const bom = aparelhoFalso('x');
    for (const endpoint of [
      'http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://localhost:3306/', 'https://fcm.googleapis.com.exemplo.com/x',
      'https://exemplo.com/?fcm.googleapis.com', 'https://fcm.googleapis.com:8080/x', 'https://a@fcm.googleapis.com/x', 'file:///etc/passwd', 'x',
    ])
      await expect(ana.chamar('salvarInscricao', { aparelho: { ...bom, endpoint }, bairros: [], categorias: ['agua'], comunicados: false })).rejects.toEqual(erro('dados-invalidos'));
  });
});
