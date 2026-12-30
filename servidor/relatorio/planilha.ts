import { strToU8, zipSync } from 'fflate';
import { CATEGORIAS, ROTULO_GRAVIDADE, ROTULO_SITUACAO, definicao } from '@shared/categorias';
import { PERIODOS, contar, contarPorBairro, contarPorCategoria, diasAberta, fechadaEm, linkDoMapa, noDiaHora, nomeDoPeriodo, type Relatorio } from '@shared/relatorio';
import { tituloOcorrencia } from '@shared/texto';
import { ROTULO_STATUS, type Cidade, type ComId } from '@shared/tipos';
import { config } from '../base/config';
import { escapar } from '../paginas/desenho';

/**
 * Um arquivo do Excel é um zip com algumas páginas em XML. Abre também no Google Planilhas, no LibreOffice e no iPhone.
 * O texto dos moradores entra sempre como texto: nunca vira fórmula.
 */
type Celula = string | number | null | { dia: number } | { link: string; texto: string } | { forte: string };

const ESTILO = { forte: 1, dia: 2, link: 3, texto: 4 };
const letra = (i: number) => String.fromCharCode(65 + i);

const partes = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
/** O Excel conta dias desde 30/12/1899, sem fuso: vale a hora de Brasília. */
const serial = (ms: number) => Date.parse(`${partes.format(ms).replace(', ', 'T')}:00Z`) / 86_400_000 + 25_569;

/** Caracteres de controle deixariam o arquivo inválido. */
const limpo = (t: string) => escapar(t.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, ''));

function celula(v: Celula, ref: string): string {
  if (v === null || v === '') return '';
  if (typeof v === 'number') return `<c r="${ref}"><v>${v}</v></c>`;
  if (typeof v === 'string') return `<c r="${ref}" s="${ESTILO.texto}" t="inlineStr"><is><t xml:space="preserve">${limpo(v)}</t></is></c>`;
  if ('dia' in v) return `<c r="${ref}" s="${ESTILO.dia}"><v>${serial(v.dia)}</v></c>`;
  // Só endereços montados aqui, sem nada escrito por moradores
  if ('link' in v) return `<c r="${ref}" s="${ESTILO.link}" t="str"><f>HYPERLINK("${escapar(v.link)}","${escapar(v.texto)}")</f><v>${escapar(v.texto)}</v></c>`;
  return `<c r="${ref}" s="${ESTILO.forte}" t="inlineStr"><is><t>${limpo(v.forte)}</t></is></c>`;
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
function folha(linhas: Celula[][], larguras: number[], comFiltro: boolean): string {
  const corpo = linhas.map((l, i) => `<row r="${i + 1}">${l.map((c, j) => celula(c, `${letra(j)}${i + 1}`)).join('')}</row>`).join('');
  return `${XML}<worksheet ${NS}>${
    comFiltro ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : ''
  }<cols>${larguras.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${corpo}</sheetData>${
    comFiltro ? `<autoFilter ref="A1:${letra(larguras.length - 1)}${linhas.length}"/>` : ''
  }</worksheet>`;
}

export function planilhaDoRelatorio(r: Relatorio, cidade: ComId<Cidade>): Buffer {
  const f = (forte: string) => ({ forte });
  const conta = (c: ReturnType<typeof contar>) => [c.total, c.resolvidas, c.abertas, c.encerradas];
  const cabeca = (n: string) => [n, 'Registradas', 'Resolvidas', 'Em aberto', 'Sem confirmação'].map(f);
  const antes = contar(r.anteriores);
  const resumo: Celula[][] = [
    [f(`Relatório ${PERIODOS[r.periodo.tipo].toLowerCase()} de ocorrências`)],
    [`${cidade.nome}/${cidade.uf}, ${nomeDoPeriodo(r.periodo)}`],
    [`Emitido em ${noDiaHora(r.geradoEm)}. A situação é a desta hora.`],
    [],
    cabeca('Assunto'),
    ...contarPorCategoria(r.novas, cidade.categorias).map((l) => [CATEGORIAS[l.categoria].nome, ...conta(l)]),
    [f('Total'), ...conta(contar(r.novas))],
    [],
    cabeca('Bairro'),
    ...contarPorBairro(r.novas).map((l) => [l.bairro, ...conta(l)]),
    [],
    [f('Vindas de períodos anteriores'), null, antes.resolvidas, antes.abertas, antes.encerradas],
    ...(r.cortado ? [[f('Há mais ocorrências do que este relatório comporta. As mais antigas ficaram de fora.')]] : []),
  ];

  const titulos = [
    'Nº', 'Período', 'Assunto', 'Problema', 'Bairro', 'Registrada em', 'Situação', 'Fechada em', 'Dias em aberto', 'Moradores que relataram',
    'Gravidade', 'No terreno', 'Descrição', 'Fotos', 'Mapa', 'Site',
  ];
  const linhas = [...r.novas.map((o) => ({ o, grupo: 'Deste período' })), ...r.anteriores.map((o) => ({ o, grupo: 'De antes' }))];
  const lista: Celula[][] = [
    titulos.map(f),
    ...linhas.map(({ o, grupo }, i): Celula[] => {
      const fechada = fechadaEm(o);
      return [
        i + 1, grupo, CATEGORIAS[o.categoria].nome, tituloOcorrencia(o), o.bairroNome, { dia: o.criadaEm }, ROTULO_STATUS[o.status],
        fechada === null ? null : { dia: fechada }, diasAberta(o, r.geradoEm), o.relatos, o.gravidade && ROTULO_GRAVIDADE[o.gravidade].nome,
        o.situacoes.map((s) => ROTULO_SITUACAO[s]).join(', '), o.descricao, o.fotos.length,
        definicao(o).modo === 'local' ? { link: linkDoMapa(o), texto: 'Ver no mapa' } : 'Bairro todo',
        { link: `${config.urlPublica}/${cidade.id}/ocorrencia/${o.id}`, texto: 'Ver no site' },
      ];
    }),
  ];

  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const PACOTE = 'http://schemas.openxmlformats.org/package/2006';
  const TIPO = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const arquivos = {
    '[Content_Types].xml': `${XML}<Types xmlns="${PACOTE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TIPO}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${TIPO}.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${TIPO}.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="${TIPO}.worksheet+xml"/></Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="${PACOTE}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${XML}<workbook ${NS} xmlns:r="${REL}"><sheets><sheet name="Resumo" sheetId="1" r:id="rId1"/><sheet name="Ocorrências" sheetId="2" r:id="rId2"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${XML}<Relationships xmlns="${PACOTE}/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    // Na ordem de ESTILO: comum, negrito, dia e hora, link, texto que quebra linha
    'xl/styles.xml': `${XML}<styleSheet ${NS}><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy\\ hh:mm"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><u/><sz val="11"/><color rgb="FF006F8F"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left" vertical="top"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    'xl/worksheets/sheet1.xml': folha(resumo, [34, 13, 13, 13, 17], false),
    'xl/worksheets/sheet2.xml': folha(lista, [5, 14, 18, 20, 28, 17, 26, 17, 15, 24, 12, 26, 60, 7, 13, 13], true),
  };
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(arquivos).map(([n, t]) => [n, strToU8(t)]))));
}
