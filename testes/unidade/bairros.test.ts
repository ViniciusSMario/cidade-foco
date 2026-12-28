import { describe, expect, it } from 'vitest';
import { dentroDosLimites, maisProximo } from '../../shared/geo';
import { gerarSlug } from '../../shared/texto';
import { bairros, cidade } from '../../servidor/cidades/sao-jose-do-rio-pardo';
import { procurar } from '../../src/app/busca';

const lista = bairros.map((b) => ({ ...b, id: gerarSlug(b.nome) }));
const perto = (lat: number, lng: number) => maisProximo({ lat, lng }, lista)?.nome;

describe('bairros de São José do Rio Pardo', () => {
  it('sem repetição e todos dentro do município', () => {
    expect(new Set(lista.map((b) => b.id)).size).toBe(lista.length);
    expect(lista.filter((b) => !dentroDosLimites(b.centro, cidade.limites)).map((b) => b.nome)).toEqual([]);
  });

  it('nenhum bairro em cima do outro', () => {
    const colados = lista.flatMap((a, i) =>
      lista.slice(i + 1).filter((b) => Math.hypot(a.centro.lat - b.centro.lat, a.centro.lng - b.centro.lng) < 0.0005).map((b) => `${a.nome} e ${b.nome}`),
    );
    expect(colados).toEqual([]);
  });

  it('lugares conhecidos caem no bairro certo', () => {
    // Endereços com o bairro anotado no OpenStreetMap
    expect(perto(-21.58695, -46.8859)).toBe('Vila Formosa'); // paróquia, Avenida Bela Vista
    expect(perto(-21.6109, -46.93377)).toMatch(/Carlos Cassucci|Professor Rehder/); // Rua Fernando Fernandes, na divisa
    expect(perto(-21.59225, -46.90199)).toMatch(/Santo Antônio|Parque Novo Mundo/); // Rua Hermenegildo Landini, na divisa
  });
});

describe('procurar bairro', () => {
  it('ignora acento, maiúscula e a ordem das palavras', () => {
    expect(procurar(lista, 'joao machado').map((b) => b.nome)).toEqual(['Parque Residencial Dr. João Oliveira Machado']);
    expect(procurar(lista, 'REDENTOR')).toHaveLength(4);
    expect(procurar(lista, '  ')).toHaveLength(lista.length);
    expect(procurar(lista, 'xyz')).toEqual([]);
  });
});
