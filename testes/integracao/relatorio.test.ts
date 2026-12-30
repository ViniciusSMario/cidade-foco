import { strFromU8, unzipSync } from 'fflate';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { diaBrasilia } from '../../shared/regras';
import { ARQUIVOS, caminhoDoArquivo, limitesDoPeriodo, periodoAnterior, periodoDe, type Arquivo, type Relatorio } from '../../shared/relatorio';
import { CENTRO, banco, criarCidade, erro, fecharTudo, pessoa, type Pessoa } from './apoio';

const C = 'cidade-relatorio';
const DIA = 86_400_000;
let admin: Pessoa;
let deFora: Pessoa;
let morador: Pessoa;
const ids: Record<string, string> = {};

const semana = periodoDe('semana', diaBrasilia(Date.now()));
const passada = periodoAnterior(semana);
const ler = (p: Pessoa, dia: string, tipo = 'semana') => p.ler<Relatorio>(`/api/painel/${C}/relatorio?tipo=${tipo}&dia=${dia}`);
const nomes = (l: { id: string }[]) => l.map((o) => Object.keys(ids).find((k) => ids[k] === o.id)).sort();

beforeAll(async () => {
  await criarCidade(C, { fotosExigemAprovacao: false });
  [admin, deFora, morador] = await Promise.all([pessoa(C, { papel: 'cidade', cidades: [C] }), pessoa(C, { papel: 'cidade', cidades: ['outra'] }), pessoa(C)]);
  const { inicio } = limitesDoPeriodo(semana);
  const antes = limitesDoPeriodo(passada).inicio;
  // Cada um com a hora do registro e, se já fechou, a do fechamento
  const casos: [string, number, string?, number?][] = [
    ['primeiro-minuto', inicio],
    ['ultimo-minuto-da-passada', inicio - 1],
    ['resolvida-nesta', antes + DIA, 'resolvida', inicio + 1000],
    ['resolvida-na-passada', antes + DIA, 'resolvida', antes + 2 * DIA],
    ['sem-confirmacao-nesta', antes - 5 * DIA, 'encerrada', inicio + 1000],
    ['fechada-ha-muito', antes - 5 * DIA, 'resolvida', antes - 2 * DIA],
    ['escondida', inicio],
  ];
  for (const [i, [nome, criada, status = 'aberta', fechada = criada]] of casos.entries()) {
    const autor = i % 6 ? morador : await pessoa(C);
    const r = await autor.registrar({ categoria: 'buracos', bairroId: `b${i}`, gravidade: 'leve', local: { lat: -21.5 - i * 0.01, lng: CENTRO.lng }, descricao: nome });
    ids[nome] = r.ocorrenciaId;
    if (nome === 'primeiro-minuto') {
      const jpg = await sharp({ create: { width: 400, height: 300, channels: 3, background: '#b55' } }).jpeg().toBuffer();
      await autor.enviarFoto(r.ocorrenciaId, jpg);
      await autor.enviarFoto(r.ocorrenciaId, jpg);
    }
    await banco.mudar('UPDATE ocorrencias SET criada_em = ?, status = ?, atualizada_em = ?, resolvida_em = ?, visivel = ? WHERE id = ?', [
      criada, status, fechada, status === 'resolvida' ? fechada : null, nome !== 'escondida', r.ocorrenciaId,
    ]);
  }
});
afterAll(fecharTudo);

describe('relatório', () => {
  it('traz as do período, resolvidas ou não, e as que já estavam abertas', async () => {
    const r = await ler(admin, semana.ate);
    expect(r).toMatchObject({ periodo: semana, cortado: false });
    expect(nomes(r.novas)).toEqual(['primeiro-minuto']);
    expect(nomes(r.anteriores)).toEqual(['resolvida-nesta', 'sem-confirmacao-nesta', 'ultimo-minuto-da-passada']);
    // Nada que identifique quem relatou, nem para a administração, porque o relatório sai daqui
    expect(JSON.stringify(r)).not.toMatch(/autor|denuncias/i);

    const p = await ler(admin, passada.de);
    expect(nomes(p.novas)).toEqual(['resolvida-na-passada', 'resolvida-nesta', 'ultimo-minuto-da-passada']);
    expect(nomes(p.anteriores)).toEqual(['sem-confirmacao-nesta']);
  });
  it('período que ainda não chegou vem sem ocorrências novas', async () => {
    expect((await ler(admin, '2090-01-01')).novas).toEqual([]);
  });
  it('sai em PDF, com e sem fotos, e em planilha', async () => {
    const baixar = async (qual: Arquivo) => {
      const r = await admin.pedir(caminhoDoArquivo(C, semana, qual));
      expect(r.status).toBe(200);
      expect(r.headers.get('cache-control')).toBe('no-store');
      return { tipo: r.headers.get('content-type'), nome: r.headers.get('content-disposition'), corpo: Buffer.from(await r.arrayBuffer()) };
    };
    const com = await baixar('pdf');
    expect(com).toMatchObject({ tipo: 'application/pdf', nome: `attachment; filename="relatorio-${C}-${semana.de}-a-${semana.ate}.pdf"` });
    expect(com.corpo.subarray(0, 5).toString()).toBe('%PDF-');
    const imagens = (b: Buffer) => [...b.toString('latin1').matchAll(/\/Filter \/DCTDecode/g)].length;
    expect([imagens(com.corpo), imagens((await baixar('pdf-sem-fotos')).corpo)]).toEqual([2, 0]);

    const xlsx = await baixar('planilha');
    expect(xlsx.tipo).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    const folha = strFromU8(unzipSync(xlsx.corpo)['xl/worksheets/sheet2.xml']);
    expect(folha).toContain('primeiro-minuto');
    expect(folha).not.toContain('escondida');
  });
  it('vira imagem para postar, nos dois formatos', async () => {
    for (const [formato, height] of [['feed', 1350], ['story', 1920]] as const) {
      const r = await admin.pedir(caminhoDoArquivo(C, semana, formato));
      expect([r.status, r.headers.get('content-type'), r.headers.get('cache-control')]).toEqual([200, 'image/png', 'no-store']);
      expect(await sharp(Buffer.from(await r.arrayBuffer())).metadata()).toMatchObject({ format: 'png', width: 1080, height });
    }
  });
  it('o endereço dos arquivos não depende de "?" nem termina como imagem', () => {
    // No site, a rede da hospedagem trata ".png" à parte e entrega o pedido sem o que vem depois do "?"
    for (const a of ARQUIVOS) expect(caminhoDoArquivo(C, semana, a)).toMatch(/^[a-z0-9/-]+$/);
  });
  it('só para quem administra a cidade, e só com período válido', async () => {
    const caminhos = [(tipo: string, dia: string) => `/api/painel/${C}/relatorio?tipo=${tipo}&dia=${dia}`];
    for (const a of ARQUIVOS) caminhos.push((tipo, dia) => `/api/painel/${C}/arquivos/${tipo}/${dia}/${a}`);
    for (const c of caminhos) {
      await expect(morador.ler(c('semana', semana.de))).rejects.toEqual(erro('sem-sessao'));
      await expect(deFora.ler(c('semana', semana.de))).rejects.toEqual(erro('sem-permissao'));
      await expect(admin.ler(c('ano', semana.de))).rejects.toEqual(erro('dados-invalidos'));
      await expect(admin.ler(c('mes', '2026-02-31'))).rejects.toEqual(erro('dados-invalidos'));
    }
    for (const a of ['exe', 'constructor']) await expect(admin.ler(`/api/painel/${C}/arquivos/mes/${semana.de}/${a}`)).rejects.toEqual(erro('nao-encontrado'));
  });
});
