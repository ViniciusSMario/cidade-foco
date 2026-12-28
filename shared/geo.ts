import type { Limites, Ponto } from './tipos';

const RAIO_TERRA_M = 6_371_000;
const rad = (g: number) => (g * Math.PI) / 180;

export function distanciaM(a: Ponto, b: Ponto): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * RAIO_TERRA_M * Math.asin(Math.sqrt(h));
}

/** 4 casas decimais: cerca de 11 m. Identifica o trecho da rua, não a porta de uma casa. */
export const aproximar = (p: Ponto): Ponto => ({
  lat: Math.round(p.lat * 1e4) / 1e4,
  lng: Math.round(p.lng * 1e4) / 1e4,
});

/** Quadrados de 0,001 grau (cerca de 110 m), para achar vizinhos sem varrer a cidade. */
const PASSO = 0.001;
const indice = (v: number) => Math.floor(v / PASSO + 1e-6);
export const celula = (p: Ponto): string => `${indice(p.lat)}_${indice(p.lng)}`;

export function celulasVizinhas(p: Ponto): string[] {
  const la = indice(p.lat);
  const ln = indice(p.lng);
  const saida: string[] = [];
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) saida.push(`${la + i}_${ln + j}`);
  return saida;
}

export const dentroDosLimites = (p: Ponto, l: Limites): boolean =>
  p.lat >= l.sul && p.lat <= l.norte && p.lng >= l.oeste && p.lng <= l.leste;

export function maisProximo<T extends { centro: Ponto }>(p: Ponto, itens: T[]): T | null {
  let melhor: T | null = null;
  let menor = Infinity;
  for (const item of itens) {
    const d = distanciaM(p, item.centro);
    if (d < menor) {
      menor = d;
      melhor = item;
    }
  }
  return melhor;
}
