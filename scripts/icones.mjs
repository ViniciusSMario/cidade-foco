/** Gera os ícones do app, a prévia do link inicial e arte/logo.svg, a partir de shared/marca.ts. Rode com: node scripts/icones.mjs */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import { CORES, LEMA, nomeEmpilhado, PINO, FURO, simboloCompleto, simboloSimples } from '../shared/marca.ts';

const saida = fileURLToPath(new URL('../public/icones/', import.meta.url));
const fonte = (n) => fileURLToPath(new URL(`../servidor/fontes/${n}`, import.meta.url));
mkdirSync(saida, { recursive: true });

const svg = (dentro, caixa) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${caixa}">${dentro}</svg>`;
/** Fundo branco: sem ele, o canto marinho some em abas e telas escuras. */
const cartela = '<rect x="0" y="-7" width="1202" height="1202" rx="270" fill="#FFFFFF"/>';
const cheio = '<rect x="-600" y="-600" width="2400" height="2400" fill="#FFFFFF"/>';

const aba = svg(cartela + simboloSimples('a'), '0 -7 1202 1202');
const normal = svg(cartela + simboloCompleto('b'), '0 -7 1202 1202');
const apple = svg(cheio + simboloCompleto('c'), '-99 -106 1400 1400');
// O Android recorta em círculo: o símbolo inteiro fica dentro dos 80% do meio
const mascara = svg(cheio + simboloCompleto('d'), '-224 -231 1650 1650');
// Painel: fundo marinho, para não confundir com o ícone do site na tela do celular
const noPainel = (caixa) => svg(cheio.replace('#FFFFFF', CORES.marinho) + simboloSimples('g', CORES.branco), caixa);
const painel = noPainel('-99 -106 1400 1400');
// Selo da notificação: o Android só usa a silhueta
const selo = svg(`<path d="${PINO}${FURO}" fill="#FFFFFF" fill-rule="evenodd"/>`, '452 470 298 298');

const png = (s, w) =>
  new Resvg(s, {
    fitTo: { mode: 'width', value: w },
    font: { fontFiles: [fonte('Overpass_600SemiBold.ttf')], loadSystemFonts: false, defaultFontFamily: 'Overpass' },
  })
    .render()
    .asPng();

writeFileSync(`${saida}icone.svg`, aba);
writeFileSync(`${saida}icone-192.png`, png(normal, 192));
writeFileSync(`${saida}icone-512.png`, png(normal, 512));
writeFileSync(`${saida}icone-mascara-512.png`, png(mascara, 512));
writeFileSync(`${saida}icone-180.png`, png(apple, 180));
writeFileSync(`${saida}painel-180.png`, png(painel, 180));
writeFileSync(`${saida}painel-192.png`, png(painel, 192));
writeFileSync(`${saida}painel-512.png`, png(painel, 512));
writeFileSync(`${saida}painel-mascara-512.png`, png(noPainel('-224 -231 1650 1650'), 512));
writeFileSync(`${saida}selo-96.png`, png(selo, 96));
writeFileSync(
  `${saida}previa.png`,
  png(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" font-family="Overpass"><rect width="1200" height="630" fill="#FFFFFF"/><g transform="translate(470.500 48) scale(.232) translate(-42 -36)">${simboloCompleto('e')}</g><g transform="translate(391 340) scale(.8)">${nomeEmpilhado({ letra: CORES.marinho, destaque: CORES.ciano })}</g><text x="600" y="582" font-size="36" font-weight="600" fill="${CORES.marinho}" text-anchor="middle">${LEMA}</text></svg>`,
    1200,
  ),
);
writeFileSync(
  fileURLToPath(new URL('../arte/logo.svg', import.meta.url)),
  svg(
    `<g transform="translate(38 0) scale(.4) translate(-42 -36)">${simboloCompleto('f')}</g><g transform="translate(0 517)">${nomeEmpilhado({ letra: CORES.marinho, destaque: CORES.ciano })}</g>`,
    '0 0 523 740',
  ),
);
console.log('Ícones em public/icones e logo em arte/');
