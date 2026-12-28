import { describe, expect, it } from 'vitest';
import { acomodarNomes, espalhar, type Lugar, type No } from '../../src/recursos/mapa/espalhar';

const no = (id: string, x: number, y: number, cede = 1): No => ({ id, x, y, raio: 22, cede });
const opcoes = { limite: 44, raioGrupo: 26 };
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const seCobrem = (l: Lugar[]) => l.flatMap((a, i) => l.slice(i + 1).filter((b) => dist(a, b) < (a.raio + b.raio) * 0.85));
const de = (l: Lugar[], id: string) => l.find((x) => x.ids.includes(id))!;

describe('marcadores que se cobririam', () => {
  it('ficam onde estão quando há espaço', () => {
    expect(espalhar([no('a', 0, 0), no('b', 60, 0)], opcoes).map(({ x, y }) => [x, y])).toEqual([[0, 0], [60, 0]]);
  });

  it('no mesmo ponto, separam-se lado a lado, sempre do mesmo jeito', () => {
    const l = espalhar([no('agua', 100, 100), no('energia', 100, 100)], opcoes);
    expect(l).toHaveLength(2);
    expect(dist(l[0], l[1])).toBeGreaterThan(43);
    expect(l[0].x).toBeLessThan(l[1].x);
    expect(espalhar([no('agua', 100, 100), no('energia', 100, 100)], opcoes)).toEqual(l);
  });

  it('quem marca o bairro inteiro cede mais do que quem tem ponto exato', () => {
    const l = espalhar([no('agua', 0, 0, 4), no('lixo', 15, 5, 1)], opcoes);
    expect(seCobrem(l)).toHaveLength(0);
    expect(dist(de(l, 'agua'), { x: 0, y: 0 })).toBeGreaterThan(3 * dist(de(l, 'lixo'), { x: 15, y: 5 }));
  });

  it('o relato aberto na tela não sai do lugar nem some num grupo', () => {
    const l = espalhar([no('ativo', 0, 0, 0), ...Array.from({ length: 12 }, (_, i) => no(`n${i}`, i, i))], opcoes);
    expect(de(l, 'ativo')).toMatchObject({ ids: ['ativo'], x: 0, y: 0 });
  });

  it.each([5, 30, 120, 500])('com %i relatos espalhados na cidade, ninguém some e quase nada se cobre', (n) => {
    // Posições fixas, mais concentradas no centro
    const nos = Array.from({ length: n }, (_, i) => {
      const a = i * 2.39996;
      const r = 220 * ((i + 0.5) / n) ** 0.8;
      return no(`r${String(i).padStart(3, '0')}`, 250 + r * Math.cos(a), 250 + r * Math.sin(a));
    });
    const antes = performance.now();
    const l = espalhar(nos, opcoes);
    expect(performance.now() - antes).toBeLessThan(400);
    expect(l.flatMap((x) => x.ids).sort()).toEqual(nos.map((x) => x.id));
    expect(seCobrem(l)).toHaveLength(0);
    for (const x of l) if (x.ids.length === 1) expect(dist(x, nos.find((k) => k.id === x.ids[0])!)).toBeLessThanOrEqual(44.01);
  });

  it('bem perto da rua, todos aparecem sozinhos', () => {
    const l = espalhar(Array.from({ length: 9 }, (_, i) => no(`n${i}`, 0, 0)), { limite: 400, raioGrupo: null });
    expect(l).toHaveLength(9);
    expect(seCobrem(l)).toHaveLength(0);
  });
});

describe('nomes dos bairros', () => {
  const placa = (id: string, x: number, y: number) => ({ id, x, y, raio: 20, largura: 90, altura: 22 });
  it('embaixo, em cima se bater em outro, ou nenhum', () => {
    const m = acomodarNomes([placa('a', 0, 0), placa('b', 0, 42), placa('c', 300, 0)]);
    expect([m.get('a'), m.get('b'), m.get('c')]).toEqual(['cima', 'baixo', 'baixo']);
    expect(acomodarNomes([placa('a', 0, 0), placa('b', 0, 42), placa('c', 0, -42)]).get('a')).toBeNull();
  });
});
