import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { definicao } from '@shared/categorias';
import {
  contar, contarPorBairro, diasAberta, ehDia, inicioDoDia, limitesDoPeriodo, nomeDoPeriodo, nomeDaImagem, periodoAnterior, periodoDe, periodoSeguinte, resumirBalanco, situacao, type Relatorio,
} from '@shared/relatorio';
import { DIAS_FOTO_DEPOIS, fotosAceitas } from '@shared/regras';
import { tituloOcorrencia } from '@shared/texto';
import type { Cidade, ComId, Ocorrencia } from '@shared/tipos';
import { svgBalanco } from '../../servidor/paginas/balanco';
import { pdfDoRelatorio } from '../../servidor/relatorio/pdf';
import { planilhaDoRelatorio } from '../../servidor/relatorio/planilha';

const em = (t: string) => Date.parse(`${t}-03:00`);
const cidade = { id: 'sao-jose', nome: 'São José do Rio Pardo', uf: 'SP', categorias: ['agua', 'energia', 'buracos', 'terrenos', 'lixo'] } as unknown as ComId<Cidade>;
const oc = (id: string, extras: Partial<Ocorrencia> = {}): ComId<Ocorrencia> => ({
  id, cidadeId: 'sao-jose', bairroId: 'centro', bairroNome: 'Centro', categoria: 'buracos', descricao: '', gravidade: null, situacoes: [], local: { lat: -21.5958, lng: -46.9 },
  noPonto: true, status: 'aberta', visivel: true, relatos: 1, votosResolvido: 0, fotos: [], fotosPendentes: 0, criadaEm: em('2026-12-29T10:00'), atualizadaEm: em('2026-12-29T10:00'),
  ultimoRelatoEm: em('2026-12-29T10:00'), perguntadaEm: null, resolvidaEm: null, ...extras,
});

describe('períodos do relatório', () => {
  it('semana de segunda a domingo, mesmo virando o ano', () => {
    for (const dia of ['2026-12-28', '2026-12-31', '2027-01-03'])
      expect(periodoDe('semana', dia), dia).toEqual({ tipo: 'semana', de: '2026-12-28', ate: '2027-01-03' });
    expect(periodoDe('semana', '2027-01-04').de).toBe('2027-01-04');
  });
  it('quinzena do 1 ao 15 e do 16 ao fim do mês; mês inteiro, com fevereiro', () => {
    expect(periodoDe('quinzena', '2026-12-15')).toEqual({ tipo: 'quinzena', de: '2026-12-01', ate: '2026-12-15' });
    expect(periodoDe('quinzena', '2027-02-16')).toEqual({ tipo: 'quinzena', de: '2027-02-16', ate: '2027-02-28' });
    expect(periodoDe('mes', '2028-02-10')).toEqual({ tipo: 'mes', de: '2028-02-01', ate: '2028-02-29' });
  });
  it('andar para trás e para a frente não pula nem repete dia', () => {
    for (const tipo of ['semana', 'quinzena', 'mes'] as const) {
      let p = periodoDe(tipo, '2026-11-20');
      for (let i = 0; i < 40; i++) {
        const s = periodoSeguinte(p);
        expect(limitesDoPeriodo(s).inicio).toBe(limitesDoPeriodo(p).fim);
        expect(periodoAnterior(s)).toEqual(p);
        p = s;
      }
    }
  });
  it('começa à meia-noite de Brasília', () => {
    expect(inicioDoDia('2026-12-28')).toBe(em('2026-12-28T00:00'));
    expect(limitesDoPeriodo(periodoDe('mes', '2026-12-10'))).toEqual({ inicio: em('2026-12-01T00:00'), fim: em('2027-01-01T00:00') });
    // Quando havia horário de verão, o dia começava uma hora antes
    expect(inicioDoDia('2018-12-28')).toBe(Date.parse('2018-12-28T00:00:00-02:00'));
  });
  it('nomes por extenso', () => {
    expect(nomeDoPeriodo(periodoDe('semana', '2026-12-29'))).toBe('28 de dezembro de 2026 a 3 de janeiro de 2027');
    expect(nomeDoPeriodo(periodoDe('semana', '2027-02-01'))).toBe('1º a 7 de fevereiro de 2027');
    expect(nomeDoPeriodo(periodoDe('semana', '2027-04-27'))).toBe('26 de abril a 2 de maio de 2027');
    expect(nomeDoPeriodo(periodoDe('quinzena', '2026-12-29'))).toBe('16 a 31 de dezembro de 2026');
    expect(nomeDoPeriodo(periodoDe('mes', '2026-12-29'))).toBe('dezembro de 2026');
  });
  it('recusa dia que não existe', () => {
    expect(['2026-12-29', '2026-02-30', '2026-13-01', '29/12/2026', "2026-12-29' OR 1"].map(ehDia)).toEqual([true, false, false, false, false]);
  });
});

describe('contas do relatório', () => {
  const agora = em('2027-01-01T12:00');
  const fechada = oc('b', { status: 'resolvida', resolvidaEm: em('2026-12-31T09:00'), bairroId: 'b2', bairroNome: 'Água Branca' });
  const parada = oc('c', { status: 'encerrada', atualizadaEm: em('2026-12-30T11:00') });
  it('separa resolvida, aberta e sem confirmação', () => {
    expect(contar([oc('a'), oc('d', { status: 'em_andamento' }), fechada, parada])).toEqual({ total: 4, resolvidas: 1, abertas: 2, encerradas: 1 });
    expect(contarPorBairro([fechada, oc('a'), parada]).map((b) => [b.bairro, b.total])).toEqual([['Centro', 2], ['Água Branca', 1]]);
  });
  it('conta os dias até fechar, ou até agora', () => {
    expect([oc('a'), fechada, parada].map((o) => diasAberta(o, agora))).toEqual([3, 1, 1]);
    expect([oc('a'), oc('d', { status: 'em_andamento', criadaEm: agora - 5000 }), fechada, parada].map((o) => situacao(o, agora))).toEqual([
      'Em aberto há 3 dias', 'Em andamento há menos de 1 dia', 'Resolvida em 31/12/2026', 'Sem confirmação desde 30/12/2026',
    ]);
  });
});

describe('água e energia em um ponto só', () => {
  it('mudam de nome, de prazo e de modo; as outras categorias ficam iguais', () => {
    expect(tituloOcorrencia({ categoria: 'agua', noPonto: true })).toBe('Ponto sem água');
    expect(tituloOcorrencia({ categoria: 'agua', noPonto: false })).toBe('Falta de água');
    expect(definicao({ categoria: 'energia', noPonto: true })).toMatchObject({ modo: 'local', acaoResolvido: 'A energia voltou', raioDuplicataM: 25 });
    expect(definicao({ categoria: 'lixo', noPonto: true })).toBe(definicao({ categoria: 'lixo', noPonto: false }));
  });
});

describe('arquivos do relatório', () => {
  const relatorio = (novas: ComId<Ocorrencia>[], anteriores: ComId<Ocorrencia>[] = []): Relatorio => ({
    periodo: periodoDe('semana', '2026-12-29'), geradoEm: em('2026-12-29T22:00'), novas, anteriores, cortado: false,
  });
  const golpe = '=HYPERLINK("http://golpe.exemplo","clique") <b>&\u0007 🕳️';
  it('a planilha guarda o que o morador escreveu como texto, nunca como fórmula', () => {
    const zip = unzipSync(planilhaDoRelatorio(relatorio([oc('abc_-1', { descricao: golpe })], [oc('def', { categoria: 'agua', noPonto: false })]), cidade));
    const folha = strFromU8(zip['xl/worksheets/sheet2.xml']);
    expect(folha).toContain('<t xml:space="preserve">=HYPERLINK(&quot;http://golpe.exemplo&quot;,&quot;clique&quot;) &lt;b&gt;&amp; 🕳️</t>');
    expect([...folha.matchAll(/<f>(.*?)<\/f>/g)].map((m) => m[1])).toEqual([
      'HYPERLINK("https://www.google.com/maps?q=-21.5958,-46.9","Ver no mapa")',
      'HYPERLINK("https://cidadeinfoco.online/sao-jose/ocorrencia/abc_-1","Ver no site")',
      'HYPERLINK("https://cidadeinfoco.online/sao-jose/ocorrencia/def","Ver no site")',
    ]);
    // 29/12/2026 às 10h, na conta de dias do Excel
    expect(Number(/r="F2" s="2"><v>([\d.]+)/.exec(folha)?.[1])).toBeCloseTo(46385 + 10 / 24, 8);
  });
  it('o PDF sai com qualquer conteúdo: vazio, texto no limite, emoji e muitas páginas', async () => {
    const muitas = Array.from({ length: 120 }, (_, i) => oc(`x${i}`, { bairroId: `b${i}`, bairroNome: `Bairro com um nome bem comprido ${i}`, descricao: i % 3 ? golpe : 'palavra '.repeat(50) }));
    const paginas = async (r: Relatorio) => {
      const pdf = await pdfDoRelatorio(r, cidade, true);
      expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
      return [...pdf.toString('latin1').matchAll(/\/Type \/Page\b/g)].length;
    };
    expect(await paginas(relatorio([]))).toBe(1);
    expect(await paginas(relatorio([oc('a')]))).toBe(1);
    expect(await paginas(relatorio(muitas, [oc('z')]))).toBeGreaterThan(8);
  });
});

describe('imagem do balanço', () => {
  const periodo = periodoDe('semana', '2026-12-23');
  const r: Relatorio = {
    periodo, geradoEm: em('2026-12-30T10:00'), cortado: false,
    novas: [
      oc('a', { criadaEm: em('2026-12-22T10:00') }),
      oc('b', { criadaEm: em('2026-12-22T10:00'), status: 'resolvida', resolvidaEm: em('2026-12-27T23:59'), categoria: 'agua' }),
      // Resolvida, mas só na semana seguinte
      oc('c', { criadaEm: em('2026-12-22T10:00'), status: 'resolvida', resolvidaEm: em('2026-12-28T00:00') }),
    ],
    anteriores: [
      oc('d', { criadaEm: em('2026-12-01T10:00'), status: 'resolvida', resolvidaEm: em('2026-12-21T00:00'), bairroId: 'vila', bairroNome: 'Vila <Formosa>' }),
      oc('e', { criadaEm: em('2026-12-01T10:00'), status: 'encerrada', bairroId: 'vila', bairroNome: 'Vila <Formosa>' }),
    ],
  };
  it('conta os resolvidos dentro do período, e os bairros com tudo o que existiu nele', () => {
    expect(resumirBalanco(r, cidade.categorias)).toEqual({
      registrados: 3,
      resolvidos: 2,
      abertos: 1,
      categorias: [{ categoria: 'agua', total: 1 }, { categoria: 'buracos', total: 4 }],
      bairros: [{ bairro: 'Centro', total: 3 }, { bairro: 'Vila <Formosa>', total: 2 }],
    });
    expect(nomeDaImagem('sao-jose', periodo, 'feed')).toBe('balanco-sao-jose-2026-12-21-a-2026-12-27-feed.png');
  });
  it('só tem somas, e avisa quando o período ainda corre', () => {
    const b = resumirBalanco(r, cidade.categorias);
    const pronta = svgBalanco(b, r, cidade, 'feed');
    expect(pronta).toContain('21 a 27 de dezembro de 2026');
    expect(pronta).toContain('Vila &lt;Formosa&gt;');
    expect(pronta).not.toContain('Parcial');
    expect(svgBalanco(b, { ...r, geradoEm: em('2026-12-24T10:00') }, cidade, 'story')).toContain('Parcial, até 24/12/2026 às 10:00');
  });
  it('cabe com todas as categorias e muitos bairros, e com quase nada', () => {
    const partes = (svg: string) => [...svg.matchAll(/^ {2}<g transform="translate\(0 ([\d.]+)\)">/gm)].map((m) => Number(m[1]));
    const muito = {
      registrados: 12345, resolvidos: 999, abertos: 1000, categorias: cidade.categorias.map((categoria) => ({ categoria, total: 1234 })),
      bairros: Array.from({ length: 30 }, (_, i) => ({ bairro: `Loteamento Jardim São José do Vale do Rio Pardo ${i}`, total: 30 - i })),
    };
    const nada = { registrados: 0, resolvidos: 0, abertos: 0, categorias: [], bairros: [] };
    for (const formato of ['feed', 'story'] as const)
      for (const b of [muito, nada]) {
        const p = partes(svgBalanco(b, { ...r, geradoEm: em('2026-12-24T10:00') }, cidade, formato));
        const topo = formato === 'story' ? 512 : 362;
        const blocos = p.filter((y) => y > topo);
        // Em ordem, abaixo do cabeçalho, e nenhum por cima do outro
        for (let i = 1; i < blocos.length; i++) expect(blocos[i] - blocos[i - 1]).toBeGreaterThan(160);
        expect(blocos.length).toBeGreaterThanOrEqual(2);
      }
  });
});

describe('que fotos um relato aceita', () => {
  const agora = em('2026-12-30T10:00');
  const DIA = 86_400_000;
  it.each([
    ['buraco aberto', {}, true, true],
    ['em andamento', { status: 'em_andamento' }, true, true],
    ['resolvido há pouco', { status: 'resolvida', resolvidaEm: agora - DIA }, false, true],
    ['resolvido há muito', { status: 'resolvida', resolvidaEm: agora - (DIAS_FOTO_DEPOIS + 1) * DIA }, false, false],
    ['sem confirmação', { status: 'encerrada' }, false, false],
    ['falta de água no bairro', { categoria: 'agua', noPonto: false }, true, false],
    ['praça sem água', { categoria: 'agua', noPonto: true }, true, true],
  ] as [string, Partial<Ocorrencia>, boolean, boolean][])('%s', (_, extras, antes, depois) => {
    expect(fotosAceitas(oc('x', extras), agora)).toEqual({ antes, depois });
  });
});
