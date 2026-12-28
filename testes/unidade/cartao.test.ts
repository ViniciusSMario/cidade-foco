import { describe, expect, it } from 'vitest';
import { pngDoSvg, svgCartao } from '../../functions/src/paginas/desenho';
import type { Ocorrencia } from '../../shared/tipos';

const instante = (ms: number) => ({ toMillis: () => ms });
const oc = (relatos: number) =>
  ({ categoria: 'agua', status: 'aberta', bairroNome: 'Centro', relatos, atualizadaEm: instante(1_798_000_000_000) }) as Ocorrencia;
const card = (relatos: number) => pngDoSvg(svgCartao(oc(relatos), { nome: 'São José do Rio Pardo', uf: 'SP' }));

describe('imagem de compartilhamento', () => {
  it('é desenhada uma vez só enquanto nada muda', () => {
    const primeira = card(1);
    expect(primeira.subarray(1, 4).toString()).toBe('PNG');
    expect(card(1)).toBe(primeira);
    expect(card(2)).not.toBe(primeira);
    expect(card(1)).toBe(primeira);
  });
  it('não guarda imagens sem fim', () => {
    const primeira = card(1000);
    for (let i = 1; i <= 100; i++) pngDoSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${i}" height="1"/>`);
    expect(card(1000)).not.toBe(primeira);
  });
});
