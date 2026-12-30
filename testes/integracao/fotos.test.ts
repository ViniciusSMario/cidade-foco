import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../../servidor/base/config';
import { arquivoDaFoto } from '../../servidor/base/fotos';
import { CENTRO, ate, banco, criarCidade, erro, fecharTudo, ler, pessoa, type Pessoa } from './apoio';

/** Fotos que chegam depois: dos vizinhos, de quem conserta e do painel. */
const C = 'cidade-fotos';
const DIA = 86_400_000;
let admin: Pessoa;
let deFora: Pessoa;
let autor: Pessoa;
let vizinho: Pessoa;
let jpg: Buffer;

beforeAll(async () => {
  await criarCidade(C);
  [admin, deFora, autor, vizinho] = await Promise.all([
    pessoa(C, { papel: 'cidade', cidades: [C] }),
    pessoa(C, { papel: 'cidade', cidades: ['outra'] }),
    pessoa(C),
    pessoa(C),
  ]);
  jpg = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#a63' } }).jpeg().toBuffer();
});
afterAll(fecharTudo);

let n = 0;
/** Um buraco de dias atrás, sempre em um ponto novo. */
const buraco = async (dias = 5, quem = autor) => {
  const { ocorrenciaId: id } = await quem.registrar({ categoria: 'buracos', bairroId: 'b1', gravidade: 'leve', local: { lat: -21.5 - ++n * 0.005, lng: CENTRO.lng } });
  await banco.mudar('UPDATE ocorrencias SET criada_em = ? WHERE id = ?', [Date.now() - dias * DIA, id]);
  return id;
};
const pendentes = async (id: string) => (await admin.detalheAdmin(id)).autoria.fotosPendentes;
const uidGuardado = async (id: string) => (await banco.linhas<{ uid: string | null }>('SELECT uid FROM fotos WHERE ocorrencia_id = ?', [id])).map((f) => f.uid);

describe('fotos depois do registro', () => {
  it('o vizinho junta uma foto dias depois, e a administração é avisada', async () => {
    const id = await buraco();
    expect(await vizinho.enviarFoto(id, jpg)).toEqual({ emAnalise: true });
    expect(await uidGuardado(id)).toEqual([vizinho.uid()]);
    const [foto] = await pendentes(id);
    expect(foto).toMatchObject({ depois: false, temAutor: true });

    const avisos = await ate(
      () => banco.linhas<{ caminho: string }>("SELECT caminho FROM avisos WHERE cidade_id = ? AND para_admin = 1 AND id LIKE 'fotos\\_%'", [C]),
      (l) => l.length > 0,
    );
    expect(avisos).toEqual([{ caminho: `/admin/${C}/fotos` }]);

    await admin.moderar(id, { tipo: 'foto', caminho: foto.caminho, aprovar: true });
    // Avaliada, a foto não guarda mais de quem veio
    expect(await uidGuardado(id)).toEqual([null]);
    const { ocorrencia } = await vizinho.ler<{ ocorrencia: { fotos: object[] } }>(`/api/cidades/${C}/ocorrencias/${id}`);
    expect(ocorrencia.fotos).toEqual([{ caminho: foto.caminho, largura: 300, altura: 200, depois: false }]);
  });
  it('a foto que chega com o relato não gera outro aviso', async () => {
    await criarCidade('cidade-fotos-aviso');
    const ana = await pessoa('cidade-fotos-aviso');
    const { ocorrenciaId } = await ana.registrar({ categoria: 'lixo', bairroId: 'b1', local: CENTRO });
    await ana.enviarFoto(ocorrenciaId, jpg);
    const ids = await ate(() => banco.linhas<{ id: string }>("SELECT id FROM avisos WHERE cidade_id = 'cidade-fotos-aviso' AND para_admin = 1"), (l) => l.length > 0);
    await new Promise((r) => setTimeout(r, 300));
    expect(ids).toEqual([{ id: `${ocorrenciaId}_admin` }]);
    expect(await banco.linhas("SELECT id FROM avisos WHERE cidade_id = 'cidade-fotos-aviso' AND id LIKE 'fotos%'")).toEqual([]);
  });
  it('resolvido, o relato só aceita foto de como ficou, e por 30 dias', async () => {
    const id = await buraco();
    await autor.enviarFoto(id, jpg);
    await admin.moderar(id, { tipo: 'status', status: 'resolvida' });
    await expect(vizinho.enviarFoto(id, jpg)).rejects.toEqual(erro('fora-de-hora'));
    await vizinho.enviarFoto(id, jpg, true);
    expect((await pendentes(id)).map((f) => f.depois)).toEqual([false, true]);

    await banco.mudar('UPDATE ocorrencias SET resolvida_em = ? WHERE id = ?', [Date.now() - 31 * DIA, id]);
    await expect(vizinho.enviarFoto(id, jpg, true)).rejects.toEqual(erro('fora-de-hora'));
  });
  it('sem confirmação, ou na falta de água do bairro, não há como ficou', async () => {
    const id = await buraco();
    await admin.moderar(id, { tipo: 'status', status: 'encerrada' });
    for (const depois of [false, true]) await expect(vizinho.enviarFoto(id, jpg, depois)).rejects.toEqual(erro('fora-de-hora'));

    const { ocorrenciaId: agua } = await autor.registrar({ categoria: 'agua', bairroId: 'b3' });
    await expect(vizinho.enviarFoto(agua, jpg, true)).rejects.toEqual(erro('fora-de-hora'));
    expect(await vizinho.enviarFoto(agua, jpg)).toEqual({ emAnalise: true });
  });
  it('as do problema vêm antes das do conserto, e o painel corrige a que veio trocada', async () => {
    const id = await buraco();
    await vizinho.enviarFoto(id, jpg, true);
    await vizinho.enviarFoto(id, jpg);
    for (const f of await pendentes(id)) await admin.moderar(id, { tipo: 'foto', caminho: f.caminho, aprovar: true });
    const { fotos } = (await ler(C, id))!;
    expect(fotos.map((f) => f.depois)).toEqual([false, true]);

    await admin.moderar(id, { tipo: 'marcarFoto', caminho: fotos[1].caminho, depois: false });
    expect((await ler(C, id))!.fotos.map((f) => f.depois)).toEqual([false, false]);
  });
  it('cabem seis do problema e quatro do conserto, mesmo com envios simultâneos', async () => {
    const id = await buraco();
    const gente = await Promise.all(Array.from({ length: 4 }, () => pessoa(C)));
    const envios = await Promise.allSettled(gente.flatMap((p) => [0, 1, 2].map(() => p.enviarFoto(id, jpg))));
    expect(envios.filter((e) => e.status === 'fulfilled')).toHaveLength(6);
    expect(await pendentes(id)).toHaveLength(6);
    // As recusadas não deixam arquivo para trás
    expect(readdirSync(join(config.pastaFotos, id))).toHaveLength(12);

    const depois = await Promise.allSettled(gente.map((p) => p.enviarFoto(id, jpg, true)));
    expect(depois.filter((e) => e.status === 'fulfilled')).toHaveLength(4);
    await expect(vizinho.enviarFoto(id, jpg, true)).rejects.toEqual(erro('muitos-envios'));
  });
  it('quem manda foto indevida é suspenso sem derrubar o relato dos outros', async () => {
    const id = await buraco();
    const abusado = await pessoa(C);
    await abusado.enviarFoto(id, jpg);
    const [{ caminho }] = await pendentes(id);
    await admin.moderar(id, { tipo: 'foto', caminho, aprovar: false, suspender: true });
    expect(existsSync(arquivoDaFoto(caminho))).toBe(false);
    await expect(abusado.enviarFoto(id, jpg)).rejects.toEqual(erro('sem-permissao'));
    await expect(abusado.votar(id, 'continua')).rejects.toEqual(erro('sem-permissao'));
    expect(await ler(C, id)).toMatchObject({ visivel: true, status: 'aberta', fotosPendentes: 0 });
    expect(await autor.enviarFoto(id, jpg)).toEqual({ emAnalise: true });

    // De antes de este dado existir: dá para recusar, não para suspender
    const [velha] = await pendentes(id);
    await banco.mudar('UPDATE fotos SET uid = NULL WHERE caminho = ?', [velha.caminho]);
    expect((await pendentes(id))[0].temAutor).toBe(false);
    await expect(admin.moderar(id, { tipo: 'foto', caminho: velha.caminho, aprovar: false, suspender: true })).rejects.toEqual(erro('fora-de-hora'));
    expect(await pendentes(id)).toHaveLength(1);
  });
  it('relato fora do ar não recebe foto de morador', async () => {
    const id = await buraco();
    await admin.moderar(id, { tipo: 'visibilidade', visivel: false });
    await expect(autor.enviarFoto(id, jpg)).rejects.toEqual(erro('nao-encontrado'));
  });
});

describe('fotos pelo painel', () => {
  const mandar = (p: Pessoa, ocorrenciaId: string, foto = jpg) => p.chamar('enviarFotoDoPainel', { ocorrenciaId, jpeg: foto.toString('base64'), depois: true });
  it('entram já aprovadas, também em relato fechado', async () => {
    const id = await buraco(5, vizinho);
    await admin.moderar(id, { tipo: 'status', status: 'resolvida' });
    // Maior que o limite dos outros envios
    const ruido = await sharp({ create: { width: 900, height: 700, channels: 3, background: '#777', noise: { type: 'gaussian', mean: 128, sigma: 40 } } }).jpeg({ quality: 95 }).toBuffer();
    expect(ruido.length).toBeGreaterThan(64 * 1024);
    expect(await mandar(admin, id, ruido)).toEqual({ emAnalise: false });
    expect(await ler(C, id)).toMatchObject({ fotos: [{ depois: true, largura: 900 }], fotosPendentes: 0 });
  });
  it('só de quem administra a cidade', async () => {
    const id = await buraco(5, vizinho);
    await expect(mandar(vizinho, id)).rejects.toEqual(erro('sem-sessao'));
    await expect(mandar(deFora, id)).rejects.toEqual(erro('sem-permissao'));
    expect((await ler(C, id))!.fotos).toEqual([]);
  });
});

describe('cidade que não exige análise', () => {
  it('publica na hora e não guarda de quem veio', async () => {
    const D = 'cidade-fotos-livre';
    await criarCidade(D, { fotosExigemAprovacao: false });
    const [ana, beto] = await Promise.all([pessoa(D), pessoa(D)]);
    const { ocorrenciaId } = await ana.registrar({ categoria: 'lixo', bairroId: 'b1', local: CENTRO });
    expect(await beto.enviarFoto(ocorrenciaId, jpg)).toEqual({ emAnalise: false });
    expect(await uidGuardado(ocorrenciaId)).toEqual([null]);
    expect((await ler(D, ocorrenciaId))!.fotos).toHaveLength(1);
  });
});
