import { readFile } from 'node:fs/promises';
import PDFDocument from 'pdfkit';
import sharp from 'sharp';
import { CATEGORIAS, ROTULO_GRAVIDADE, ROTULO_SITUACAO, definicao, type CategoriaId } from '@shared/categorias';
import { ICONES } from '@shared/icones';
import { CAIXA_SIMBOLO, CORES, NOME, nomeEmLinha, simboloSimples } from '@shared/marca';
import {
  PERIODOS, contar, contarPorBairro, contarPorCategoria, limitesDoPeriodo, linkDoMapa, noDiaHora, nomeDoPeriodo, situacao, type Conta, type Relatorio,
} from '@shared/relatorio';
import { frasePessoas, plural, tituloOcorrencia } from '@shared/texto';
import type { Cidade, ComId, Ocorrencia, StatusOcorrencia } from '@shared/tipos';
import { config } from '../base/config';
import { arquivoParaMostrar } from '../base/fotos';
import { fonte, pngDoSvg } from '../paginas/desenho';

type Doc = InstanceType<typeof PDFDocument>;

const TINTA = CORES.marinho;
const CINZA = '#475071';
const LINHA = '#D9DDE7';
const FUNDO = '#F3F5F9';
const ESQ = 42;
const LARGURA = 511;
const DIR = ESQ + LARGURA;
const TOPO = 44;
const FIM = 786;
/** Cada foto pesa pouco, mas centenas juntas deixariam o arquivo grande demais para e-mail e WhatsApp. */
const MAX_FOTOS = 240;

/** A fonte não tem emojis: sairiam como quadrados vazios. */
const semEmoji = (t: string) => t.replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D\u20E3]/gu, '').replace(/ {2,}/g, ' ').trim();
const porcento = (n: number, t: number) => (t ? `${Math.round((n / t) * 100)}%` : '0%');

const losango = (c: CategoriaId) =>
  pngDoSvg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 40 40"><rect x="5.850" y="5.850" width="28.300" height="28.300" rx="5" transform="rotate(45 20 20)" fill="${CATEGORIAS[c].cor}"/><g transform="translate(10 10) scale(.8333)" color="#fff">${ICONES[c]}</g></svg>`,
  );
const logo = () =>
  pngDoSvg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1020" height="180" viewBox="0 0 340 60"><svg width="56" height="56" y="2" viewBox="${CAIXA_SIMBOLO}">${simboloSimples('r')}</svg><g transform="translate(70 21.500) scale(.2)">${nomeEmLinha({ letra: TINTA, destaque: CORES.ciano })}</g></svg>`,
  );

export async function pdfDoRelatorio(r: Relatorio, cidade: ComId<Cidade>, comFotos: boolean): Promise<Buffer> {
  const periodo = nomeDoPeriodo(r.periodo);
  const titulo = `Relatório ${PERIODOS[r.periodo.tipo].toLowerCase()} de ocorrências`;
  const normal = fonte('Overpass_400Regular.ttf');
  const doc: Doc = new PDFDocument({
    size: 'A4',
    // A quebra de página é decidida aqui, bloco a bloco: um relato nunca é partido ao meio
    margins: { top: 0, bottom: 0, left: ESQ, right: ESQ },
    bufferPages: true,
    // Vazia de propósito: se a primeira fonte for a mesma de 'normal', o pdfkit abre o arquivo dela de novo a cada texto
    font: '',
    lang: 'pt-BR',
    info: { Title: `${titulo}: ${cidade.nome}/${cidade.uf}, ${periodo}`, Author: NOME },
  });
  doc.registerFont('normal', normal).registerFont('forte', fonte('Overpass_600SemiBold.ttf')).registerFont('titulo', fonte('Overpass_900Black.ttf'));
  const partes: Buffer[] = [];
  const pronto = new Promise<Buffer>((ok, falha) => {
    doc.on('data', (p: Buffer) => partes.push(p));
    doc.on('end', () => ok(Buffer.concat(partes)));
    doc.on('error', falha);
  });

  // O mesmo desenho entra uma vez só no arquivo, por mais que se repita
  const abertos = new Map<CategoriaId, PDFKit.Mixins.ImageSrc>();
  const simbolo = (c: CategoriaId, x: number, yy: number, width: number) => {
    if (!abertos.has(c)) abertos.set(c, (doc as unknown as { openImage(b: Buffer): PDFKit.Mixins.ImageSrc }).openImage(losango(c)));
    doc.image(abertos.get(c)!, x, yy, { width });
  };

  let y = TOPO;
  const novaPagina = () => {
    doc.addPage();
    y = TOPO;
  };
  const caber = (altura: number) => {
    if (y + altura > FIM) novaPagina();
  };
  const texto = (t: string, x: number, yy: number, o: { f?: string; t?: number; cor?: string; largura?: number; lado?: 'left' | 'right' | 'center'; link?: string } = {}) => {
    doc.font(o.f ?? 'normal').fontSize(o.t ?? 9.5).fillColor(o.cor ?? TINTA);
    doc.text(t, x, yy, { width: o.largura ?? DIR - x, align: o.lado ?? 'left', link: o.link, underline: Boolean(o.link), lineGap: 1 });
    return doc.y;
  };
  const altura = (t: string, f: string, tamanho: number, largura: number) => doc.font(f).fontSize(tamanho).heightOfString(t, { width: largura, lineGap: 1 });
  const subtitulo = (t: string, reserva: number) => {
    caber(34 + reserva);
    y = texto(t, ESQ, y + 12, { f: 'titulo', t: 14 }) + 6;
  };

  /* ---------- Capa ---------- */
  doc.image(logo(), ESQ, y, { height: 34 });
  texto(config.urlPublica.replace(/^https?:\/\//, ''), ESQ + 260, y + 12, { cor: CINZA, largura: LARGURA - 260, lado: 'right' });
  y += 48;
  doc.rect(ESQ, y, LARGURA, 3).fill(TINTA);
  y = texto(titulo, ESQ, y + 18, { f: 'titulo', t: 22 });
  y = texto(`${cidade.nome}/${cidade.uf}, ${periodo}`, ESQ, y + 1, { f: 'forte', t: 13 });
  const aindaCorre = r.geradoEm < limitesDoPeriodo(r.periodo).fim;
  y = texto(`Emitido em ${noDiaHora(r.geradoEm)}. ${aindaCorre ? 'O período ainda não terminou. ' : ''}A situação de cada ocorrência é a desta hora.`, ESQ, y + 5, { cor: CINZA });
  y = texto(
    'Problemas registrados por moradores no Cidade InFoco. O site é independente, e os relatos não foram conferidos em campo. Os que a moderação tirou do ar não entram.',
    ESQ, y + 3, { cor: CINZA },
  );

  const novas = contar(r.novas);
  const antes = contar(r.anteriores);
  const numeros: [string, number, string][] = [
    ['Registradas', novas.total, plural(r.novas.reduce((s, o) => s + o.relatos, 0), 'relato de morador', 'relatos de moradores')],
    ['Resolvidas', novas.resolvidas, `${porcento(novas.resolvidas, novas.total)} das registradas`],
    ['Em aberto', novas.abertas, `${porcento(novas.abertas, novas.total)} das registradas`],
    ['Abertas desde antes', antes.abertas, 'registradas em outros períodos'],
  ];
  y += 16;
  const coluna = (LARGURA - 3 * 14) / 4;
  numeros.forEach(([nome, n, nota], i) => {
    const x = ESQ + i * (coluna + 14);
    doc.rect(x, y, coluna, 2.5).fill(TINTA);
    texto(nome, x, y + 9, { f: 'forte', t: 9.5, largura: coluna });
    texto(n.toLocaleString('pt-BR'), x, y + 21, { f: 'titulo', t: 26, largura: coluna });
    texto(nota, x, y + 52, { t: 8, cor: CINZA, largura: coluna });
  });
  y += 78;

  /* ---------- Tabelas ---------- */
  const COLUNAS: [keyof Conta, string][] = [['total', 'Registradas'], ['resolvidas', 'Resolvidas'], ['abertas', 'Em aberto'], ['encerradas', 'Sem confirmação']];
  const LARG_COLUNA = 78;
  const tabela = (nome: string, primeira: string, linhas: ({ nome: string; categoria?: CategoriaId } & Conta)[]) => {
    const cabeca = () => {
      texto(primeira, ESQ, y, { f: 'forte', t: 8.5 });
      COLUNAS.forEach(([, c], i) => texto(c, DIR - (COLUNAS.length - i) * LARG_COLUNA, y, { f: 'forte', t: 8.5, largura: LARG_COLUNA, lado: 'right' }));
      y += 13;
      doc.rect(ESQ, y, LARGURA, 1.2).fill(TINTA);
      y += 1.2;
    };
    subtitulo(nome, 60);
    cabeca();
    for (const l of linhas) {
      if (y + 20 > FIM) {
        novaPagina();
        cabeca();
      }
      if (l.categoria) simbolo(l.categoria, ESQ - 1, y + 1.5, 17);
      texto(l.nome, ESQ + (l.categoria ? 21 : 0), y + 5, { f: 'forte', largura: 190 });
      COLUNAS.forEach(([k], i) => texto(l[k].toLocaleString('pt-BR'), DIR - (COLUNAS.length - i) * LARG_COLUNA, y + 5, { largura: LARG_COLUNA, lado: 'right' }));
      y += 20;
      doc.rect(ESQ, y - 0.5, LARGURA, 0.5).fill(LINHA);
    }
  };
  if (r.novas.length) {
    tabela('Por assunto', 'Assunto', contarPorCategoria(r.novas, cidade.categorias).map((l) => ({ ...l, nome: CATEGORIAS[l.categoria].nome })));
    tabela('Por bairro', 'Bairro', contarPorBairro(r.novas).map((l) => ({ ...l, nome: l.bairro })));
    y = texto('Sem confirmação: ninguém confirmou o relato por muito tempo, e ele saiu do mapa sem que se saiba se o problema acabou.', ESQ, y + 6, { t: 8, cor: CINZA });
  }

  /* ---------- Lista ---------- */
  let fotosPostas = 0;
  let fotosDeFora = false;
  const miniatura = async (caminho: string): Promise<Buffer | null> => {
    try {
      const bytes = await readFile(await arquivoParaMostrar(caminho, true));
      return await sharp(bytes).resize(330, 248, { fit: 'cover' }).jpeg({ quality: 78 }).toBuffer();
    } catch {
      return null; // apagada pela moderação enquanto o relatório era feito
    }
  };
  const SELOS: Record<StatusOcorrencia, { fundo: string; letra: string; borda?: string }> = {
    aberta: { fundo: CORES.amarelo, letra: TINTA },
    em_andamento: { fundo: TINTA, letra: '#FFFFFF' },
    resolvida: { fundo: '#FFFFFF', letra: TINTA, borda: TINTA },
    encerrada: { fundo: FUNDO, letra: CINZA },
  };
  const X = ESQ + 30;
  const item = async (o: ComId<Ocorrencia>, numero: number) => {
    const largura = DIR - X;
    const selo = situacao(o, r.geradoEm);
    doc.font('forte').fontSize(8.5);
    const larguraSelo = doc.widthOfString(selo) + 12;
    const nome = `${numero}. ${tituloOcorrencia(o)}, ${o.bairroNome}`;
    const larguraNome = largura - larguraSelo - 10;
    const detalhes = [
      `Registrada em ${noDiaHora(o.criadaEm)}`,
      frasePessoas(o.relatos),
      o.gravidade && `Gravidade ${ROTULO_GRAVIDADE[o.gravidade].nome.toLowerCase()}`,
      o.situacoes.length > 0 && o.situacoes.map((s) => ROTULO_SITUACAO[s]).join(', '),
    ].filter(Boolean).join('. ') + '.';
    const descricao = semEmoji(o.descricao);
    const exato = definicao(o).modo === 'local';
    let fotos: { imagem: Buffer; depois: boolean }[] = [];
    if (comFotos && o.fotos.length) {
      if (fotosPostas + o.fotos.length > MAX_FOTOS) fotosDeFora = true;
      else
        fotos = (await Promise.all(o.fotos.map(async (f) => ({ imagem: await miniatura(f.caminho), depois: f.depois })))).filter(
          (f): f is { imagem: Buffer; depois: boolean } => f.imagem !== null,
        );
      fotosPostas += fotos.length;
    }
    const aNome = altura(nome, 'forte', 11, larguraNome);
    const aDetalhes = altura(detalhes, 'normal', 9, largura);
    const aDescricao = descricao ? altura(descricao, 'normal', 10, largura) + 3 : 0;
    const LADO = 110;
    const ALTURA_FOTO = LADO * 0.75;
    const POR_FILEIRA = 4;
    const aFotos = Math.ceil(fotos.length / POR_FILEIRA) * (ALTURA_FOTO + 8);
    caber(10 + aNome + 2 + aDetalhes + aDescricao + 16 + aFotos + 8);

    y += 10;
    simbolo(o.categoria, ESQ - 1, y - 3, 24);
    texto(nome, X, y, { f: 'forte', t: 11, largura: larguraNome });
    const s = SELOS[o.status];
    doc.roundedRect(DIR - larguraSelo, y - 2, larguraSelo, 15, 3);
    if (s.borda) doc.lineWidth(0.8).fillAndStroke(s.fundo, s.borda);
    else doc.fill(s.fundo);
    texto(selo, DIR - larguraSelo, y + 1.8, { f: 'forte', t: 8.5, cor: s.letra, largura: larguraSelo, lado: 'center' });
    y += aNome + 2;
    texto(detalhes, X, y, { t: 9, cor: CINZA, largura });
    y += aDetalhes;
    if (descricao) {
      texto(descricao, X, y + 3, { t: 10, largura });
      y += aDescricao;
    }
    y += 3;
    const site = 'Ver no site';
    if (exato) {
      const onde = `Ver no mapa (${o.local.lat.toFixed(4)}, ${o.local.lng.toFixed(4)})`;
      texto(onde, X, y, { t: 9, link: linkDoMapa(o), largura: 190 });
      texto(site, X + 200, y, { t: 9, link: `${config.urlPublica}/${cidade.id}/ocorrencia/${o.id}`, largura: 80 });
    } else {
      texto('Vale para o bairro todo.', X, y, { t: 9, cor: CINZA, largura: 190 });
      texto(site, X + 200, y, { t: 9, link: `${config.urlPublica}/${cidade.id}/ocorrencia/${o.id}`, largura: 80 });
    }
    y += 13;
    if (fotos.length) {
      y += 4;
      const comparar = fotos.some((f) => f.depois);
      fotos.forEach((f, i) => {
        const x = X + (i % POR_FILEIRA) * (LADO + 8);
        const topo = y + Math.floor(i / POR_FILEIRA) * (ALTURA_FOTO + 8);
        doc.image(f.imagem, x, topo, { width: LADO });
        if (!comparar) return;
        doc.rect(x, topo + ALTURA_FOTO - 13, 38, 13).fill(TINTA);
        texto(f.depois ? 'Depois' : 'Antes', x, topo + ALTURA_FOTO - 10, { f: 'forte', t: 8, cor: '#FFFFFF', largura: 38, lado: 'center' });
      });
      y += aFotos - 4;
    }
    y += 8;
    doc.rect(ESQ, y - 0.5, LARGURA, 0.5).fill(LINHA);
  };

  let numero = 0;
  const lista = async (nome: string, sobre: string, itens: ComId<Ocorrencia>[]) => {
    subtitulo(`${nome} (${itens.length.toLocaleString('pt-BR')})`, 100);
    y = texto(sobre, ESQ, y - 3, { cor: CINZA }) + 2;
    for (const o of itens) await item(o, ++numero);
  };
  if (r.novas.length) await lista('Registradas no período', 'Todas, resolvidas ou não.', r.novas);
  else {
    subtitulo('Registradas no período', 30);
    y = texto('Nenhuma ocorrência foi registrada neste período.', ESQ, y, { cor: CINZA });
  }
  if (r.anteriores.length) {
    const quanto = `${plural(antes.abertas, 'continua aberta', 'continuam abertas')} e ${plural(antes.resolvidas, 'foi resolvida', 'foram resolvidas')} desde então.`;
    await lista('Vindas de períodos anteriores', `Já estavam abertas quando este período começou. ${quanto}`, r.anteriores);
  }
  const notas = [
    r.cortado && 'Há mais ocorrências do que este relatório comporta. As mais antigas ficaram de fora.',
    fotosDeFora && 'Para o arquivo não ficar grande demais, parte das fotos ficou de fora. Elas estão no link de cada ocorrência.',
  ].filter((n) => typeof n === 'string');
  for (const n of notas) {
    caber(30);
    y = texto(n, ESQ, y + 10, { f: 'forte' });
  }

  /* ---------- Rodapé ---------- */
  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    texto(`${NOME}, ${cidade.nome}/${cidade.uf}, ${periodo}`, ESQ, 806, { t: 8, cor: CINZA, largura: 400 });
    texto(`Página ${i + 1} de ${count}`, DIR - 100, 806, { t: 8, cor: CINZA, largura: 100, lado: 'right' });
  }
  doc.end();
  return pronto;
}
