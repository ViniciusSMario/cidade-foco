import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import { CATEGORIAS } from '@shared/categorias';
import { ICONES } from '@shared/icones';
import { CORES, nomeEmLinha } from '@shared/marca';
import { frasePessoas } from '@shared/texto';
import type { Cidade, Ocorrencia } from '@shared/tipos';

const fonte = (nome: string) => fileURLToPath(new URL(`../fontes/${nome}`, import.meta.url));

export const escapar = (t: string) =>
  t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const TINTA = CORES.marinho;
const AMARELO = CORES.amarelo;

/** Tamanho de letra que cabe na largura (Overpass Black ocupa perto de 0,56 do corpo por letra). */
const caber = (texto: string, largura: number, max: number, min: number) =>
  Math.round(Math.max(min, Math.min(max, largura / (texto.length * 0.56))));

/** Nome comprido vai em duas linhas, partido no espaço mais perto do meio, para a letra não encolher demais. */
function emLinhas(texto: string, largura: number, max: number, min: number): { linhas: string[]; corpo: number } {
  const meio = texto.length / 2;
  const cortes = [...texto.matchAll(/ /g)].map((m) => m.index).sort((a, b) => Math.abs(a - meio) - Math.abs(b - meio));
  if (texto.length * 0.56 * min <= largura || !cortes.length) return { linhas: [texto], corpo: caber(texto, largura, max, 16) };
  const linhas = [texto.slice(0, cortes[0]), texto.slice(cortes[0] + 1)];
  return { linhas, corpo: caber(linhas[0].length > linhas[1].length ? linhas[0] : linhas[1], largura, min, 16) };
}

const quando = (ms: number) =>
  new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
    .format(ms)
    .replace(',', ' às');

/**
 * Card de 1200x630 no formato de placa de advertência: fundo amarelo e losango na cor da categoria.
 * Resolvida troca o amarelo por branco, para não parecer alerta.
 */
export function svgCartao(oc: Ocorrencia, cidade: Pick<Cidade, 'nome' | 'uf'>): string {
  const cat = CATEGORIAS[oc.categoria];
  const resolvida = oc.status === 'resolvida';
  const titulo = resolvida ? cat.rotuloResolvida : cat.problema;
  const corpoTitulo = caber(titulo, 640, 104, 60);
  const bairro = emLinhas(oc.bairroNome, 640, 62, 42);
  const baseBairro = 132 + corpoTitulo * 0.72 + (bairro.linhas.length > 1 ? 34 : 40) + bairro.corpo * 0.72;
  const relatos = frasePessoas(oc.relatos);
  const larguraSelo = Math.round(relatos.length * 17.8 + 64);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" font-family="Overpass">
  <rect width="1200" height="630" fill="${resolvida ? '#FFFFFF' : AMARELO}"/>
  <rect x="18" y="18" width="1164" height="594" rx="34" fill="none" stroke="${TINTA}" stroke-width="10"/>
  <g transform="translate(258 268)">
    <rect x="-128" y="-128" width="256" height="256" rx="30" transform="rotate(45)" fill="${cat.cor}" stroke="${TINTA}" stroke-width="10"/>
    <g transform="translate(-93.600 -93.600) scale(7.800)" color="#FFFFFF">${ICONES[resolvida ? 'resolvido' : oc.categoria]}</g>
  </g>
  <g fill="${TINTA}">
    <text x="492" y="${132 + corpoTitulo * 0.72}" font-size="${corpoTitulo}" font-weight="900">${escapar(titulo)}</text>
    ${bairro.linhas.map((l, i) => `<text x="494" y="${baseBairro + i * bairro.corpo * 1.1}" font-size="${bairro.corpo}" font-weight="600">${escapar(l)}</text>`).join('')}
  </g>
  <rect x="492" y="352" width="${larguraSelo}" height="68" rx="12" fill="${TINTA}"/>
  <text x="${492 + larguraSelo / 2}" y="398" font-size="36" font-weight="600" fill="#FFFFFF" text-anchor="middle">${escapar(relatos)}</text>
  <rect x="18" y="500" width="1164" height="6" fill="${TINTA}"/>
  <g fill="${TINTA}">
    <g transform="translate(70 547.500) scale(.25)">${nomeEmLinha({ letra: TINTA, destaque: resolvida ? CORES.ciano : TINTA })}</g>
    <text x="372" y="572" font-size="30" font-weight="600">${escapar(`${cidade.nome}/${cidade.uf}`)}</text>
    <text x="1130" y="572" font-size="30" font-weight="600" text-anchor="end">${escapar(`Atualizado ${quando(oc.atualizadaEm.toMillis())}`)}</text>
  </g>
</svg>`;
}

const desenhar = (svg: string): Buffer =>
  new Resvg(svg, {
    font: {
      fontFiles: [fonte('Overpass_600SemiBold.ttf'), fonte('Overpass_900Black.ttf')],
      loadSystemFonts: false,
      defaultFontFamily: 'Overpass',
    },
  })
    .render()
    .asPng();

const MAX_PRONTOS = 100;
const prontos = new Map<string, Buffer>();

/**
 * Montar o SVG é barato, virar imagem não. O mesmo card fica pronto na memória, para uma enxurrada de acessos
 * (inclusive com ?v= inventado, que fura o cache do Hosting) não ocupar o servidor redesenhando.
 */
export function pngDoSvg(svg: string): Buffer {
  const png = prontos.get(svg) ?? desenhar(svg);
  prontos.delete(svg); // volta para o fim da fila: sai primeiro quem não é visto há mais tempo
  prontos.set(svg, png);
  if (prontos.size > MAX_PRONTOS) prontos.delete(prontos.keys().next().value!);
  return png;
}
