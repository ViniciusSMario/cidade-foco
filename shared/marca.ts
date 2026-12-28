/**
 * A logo, em vetor. Fonte única do site, do painel, dos ícones (functions/icones.mjs) e das imagens de compartilhamento.
 * As letras foram contornadas da arte original; não são texto, então não dependem de fonte instalada.
 */
export const NOME = 'Cidade InFoco';
export const LEMA = 'Sua cidade, seus relatos, problemas à vista.';

export const CORES = { marinho: '#142348', ciano: '#05B2D5', coral: '#FF5535', amarelo: '#FFB504', branco: '#FFFFFF' };

const CIDADE = 'M84 80.6L75.5 72.2C74.8 72.7 74 73.2 73.2 73.7C71.4 75 69.7 76.8 67.8 78C59.8 83.1 50 84.3 40.9 82.3C16.7 77.1 6.6 48.1 19.2 27.5C28.1 12.9 48.6 7.1 64 14.6C68.2 16.7 71.5 19.9 74.9 23.1L83.8 14.2C83.2 13.4 82.6 12.7 82 11.9C80.1 10.1 78 8.2 75.9 6.7C67.3 0.7 56.8 -1.1 46.5 -0.8C-9.9 0.8 -17.6 82.2 36.7 94.4C50 97.4 64.5 95.7 75.9 87.8C78.9 85.8 81.3 83.1 84 80.6ZM102.3 0.2L102.3 94.5L116.3 94.5L116.3 0.2L102.3 0.2ZM142.7 0L182.7 0C212.2 0 231.3 19.3 231.3 47.3C231.3 75.3 212.2 94.6 182.7 94.6L142.7 94.6ZM156.5 12.2L156.5 82.4L181.9 82.4C203.7 82.4 217.1 68.4 217.1 47.3C217.1 26.2 203.7 12.2 181.9 12.2ZM277.2 0L235.9 94.6L250.3 94.6L260 71.4L308.6 71.4L318.4 94.6L333.4 94.6L291.4 0L277.2 0ZM284.1 14.4L303.8 60.1L265.1 60.1L284.1 14.4ZM346.4 0L386.4 0C415.9 0 435 19.3 435 47.3C435 75.3 415.9 94.6 386.4 94.6L346.4 94.6ZM360.3 12.2L360.3 82.4L385.6 82.4C407.4 82.4 420.9 68.4 420.9 47.3C420.9 26.2 407.4 12.2 385.6 12.2ZM454.1 0L454.1 94.6L522.1 94.6L522.1 82.2L468.2 82.2L468.2 52.6L514.4 52.6L514.4 40.7L468.2 40.7L468.2 12.1L520.2 12.1L520.2 0L454.1 0Z';
const IN = 'M0 0L0 94.3L22.1 94.3L22.1 0L0 0ZM41.6 22.3L62.6 22.3L62.6 30.9C67.2 24.5 74.4 21.1 83 21.1C101.8 21.1 115.3 32.1 115.3 53.3L115.3 94.4L93.4 94.4L93.4 57.3C93.4 45.9 88 40.1 79 40.1C69.6 40.1 63.5 46.3 63.5 58.3L63.5 94.4L41.6 94.4Z';
const FOCO = 'M134.1 0.1L134.1 94.4L156.2 94.4L156.2 60.2L198.7 60.2L198.7 42.1L156.2 42.1L156.2 18.1L204.3 18.1L204.3 0.1L134.1 0.1ZM255.7 -1.4C227.4 2 208.7 25.7 212.1 54C215.4 81.5 242.4 99.5 269.2 95.9C296.9 92.2 316.7 68.7 312.6 40.4C308.5 12.6 283.2 -4.7 255.7 -1.4ZM254.6 18.7C270.5 14.7 286.2 23.1 289.8 39.5C293 54.5 285.9 72.2 270 76.1C253.9 80 238.6 71 235.1 54.8C231.9 39.8 238.7 22.7 254.6 18.7ZM411.9 78.3L398.2 65.6C389.3 73.9 381.6 78.8 368.8 76.4C338.6 70.8 337.9 23.2 368.5 18.3C381.4 16.3 389 20.3 398.2 28.7L411.9 15.8C411.3 15.1 410.8 14.3 410.2 13.5C408.3 11.3 405.9 9.2 403.6 7.5C393 -0.3 378.5 -3.1 365.6 -1.1C309.8 7.8 308.4 84.8 364.2 95.3C379.2 98.2 397.7 94.4 408.5 82.8C409.7 81.3 410.8 79.8 411.9 78.3ZM462.6 -1.4C434.3 2 415.6 25.7 419 54C422.3 81.5 449.3 99.5 476.1 95.9C503.8 92.2 523.6 68.7 519.5 40.4C515.4 12.6 490.1 -4.7 462.6 -1.4ZM461.5 18.7C477.4 14.7 493.1 23.1 496.7 39.5C499.9 54.5 492.8 72.2 476.9 76.1C460.8 80 445.5 71 442 54.8C438.8 39.8 445.6 22.7 461.5 18.7Z';
/** A mira dentro do primeiro "O". Some nos tamanhos pequenos, onde vira borrão. */
const MIRA =
  '<circle cx="262.700" cy="47.300" r="17.300"/><path d="M262.700 18v19M262.700 57.600v19M233.400 47.300h19M273 47.300h19"/>';

interface Tons {
  /** Cor de "CIDADE" e "FOCO". */
  letra: string;
  /** Cor de "In". */
  destaque: string;
}

/** O nome em uma linha, em uma caixa de 1086 x 97. */
export const nomeEmLinha = (t: Tons) =>
  `<path d="${CIDADE}" fill="${t.letra}"/><g transform="translate(566)"><path d="${IN}" fill="${t.destaque}"/><path d="${FOCO}" fill="${t.letra}"/></g>`;

/** O nome em duas linhas, como na arte original, em uma caixa de 523 x 221. */
export const nomeEmpilhado = (t: Tons) =>
  `<path d="${CIDADE}" fill="${t.letra}"/><g transform="translate(4.100 124.100)"><path d="${IN}" fill="${t.destaque}"/><path d="${FOCO}" fill="${t.letra}"/><g fill="none" stroke="${t.letra}" stroke-width="2.600">${MIRA}</g></g>`;

const moldura = (canto: string) =>
  `<path d="M42 525V268A232 232 0 0 1 274 36H532V139H276A130 130 0 0 0 146 269V525Z" fill="${canto}"/>` +
  `<path d="M669 36H928A232 232 0 0 1 1160 268V525H1056V269A130 130 0 0 0 926 139H669Z" fill="${CORES.ciano}"/>` +
  `<path d="M42 663H146V920A130 130 0 0 0 276 1050H396L483 1152H274A232 232 0 0 1 42 920Z" fill="${CORES.coral}"/>` +
  `<path d="M1160 663V920A232 232 0 0 1 928 1152H719L806 1050H926A130 130 0 0 0 1056 920V663Z" fill="${CORES.amarelo}"/>`;

export const PINO = 'M601 757C596 757 592 752 588 746C560 700 501 640 501 580A99.500 99.500 0 0 1 700 580C700 640 642 700 614 746C610 752 606 757 601 757Z';
export const FURO = 'M553 580a47.500 47.500 0 1 0 95 0a47.500 47.500 0 1 0-95 0Z';
const corDoPino = (id: string) =>
  `<radialGradient id="${id}p" gradientUnits="userSpaceOnUse" cx="555" cy="515" r="225"><stop stop-color="#FCB32B"/><stop offset=".45" stop-color="#FF8A2C"/><stop offset="1" stop-color="#FF5035"/></radialGradient>`;

/** Só a moldura e o pino, maior: para o topo do site e a aba do navegador. Caixa: CAIXA_SIMBOLO. */
export const simboloSimples = (id: string, canto = CORES.marinho) =>
  `<defs>${corDoPino(id)}</defs>${moldura(canto)}<path transform="translate(601 594) scale(2.250) translate(-601 -619)" d="${PINO}${FURO}" fill="url(#${id}p)" fill-rule="evenodd"/>`;

/** O símbolo inteiro, com as ruas e a casa: de uns 100 px para cima, sobre fundo claro. Caixa: CAIXA_SIMBOLO. */
export const simboloCompleto = (id: string) => `<defs>${corDoPino(id)}
<radialGradient id="${id}r" gradientUnits="userSpaceOnUse" cx="601" cy="580" r="245"><stop offset=".57" stop-color="${CORES.marinho}" stop-opacity=".12"/><stop offset=".97" stop-color="${CORES.marinho}"/></radialGradient>
<radialGradient id="${id}s" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(601 772) scale(92 50)"><stop stop-color="#FF5035" stop-opacity=".75"/><stop offset="1" stop-color="#FF5035" stop-opacity="0"/></radialGradient>
<linearGradient id="${id}a" gradientUnits="userSpaceOnUse" x1="0" y1="620" x2="0" y2="722"><stop stop-color="#FDCDC5"/><stop offset="1" stop-color="#FDCDC5" stop-opacity="0"/></linearGradient><clipPath id="${id}c"><path d="M197 190H1004V1200H197Z"/></clipPath></defs>${moldura(CORES.marinho)}
<g fill="none" stroke="url(#${id}r)" stroke-width="16.500" stroke-miterlimit="8" clip-path="url(#${id}c)"><path d="M329 294L410 370L583 170M645 170L583 243L665 320M289 342L369 420L243 568L180 512M640 354L552 281L449 405L513 465M470 512L405 455L279 605L428 742L492 673M212 692L245 645L396 780L313 878M357 925L443 824L594 965L495 1085M538 710L474 787L626 925L740 792L661 713M712 679L781 742L1015 468M1021 532L911 665L980 731M957 773L879 702L816 777L900 857M860 905L776 825L663 960L743 1037M713 1073L632 998L530 1122"/></g>
<path d="M197 584L223 610L197 638Z" fill="${CORES.marinho}"/>
<path d="M641 354L765 253L848 327V270H911V380L961 425" fill="none" stroke="${CORES.marinho}" stroke-width="25" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M469 713A187 187 0 1 1 733 713" fill="none" stroke="url(#${id}a)" stroke-width="16"/>
<g fill="none" stroke="#FA7F58" stroke-width="16"><path d="M513 471A140 140 0 0 1 689 471M483 504A140 140 0 0 0 495 671M713 497A140 140 0 0 1 705 673"/></g>
<ellipse cx="601" cy="772" rx="92" ry="50" fill="url(#${id}s)"/>
<path d="${PINO}" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="42" stroke-linejoin="round"/>
<path d="${PINO}${FURO}" fill="url(#${id}p)" fill-rule="evenodd"/>`;

export const CAIXA_SIMBOLO = '42 36 1118 1116';
