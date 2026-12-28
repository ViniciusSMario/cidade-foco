import { describe, expect, it } from 'vitest';
import { lerEnderecoDoBanco } from '../../servidor/base/config';

describe('endereço do banco criado pela hospedagem', () => {
  const base = { host: '127.0.0.1', port: 3306, user: 'u123456789_infoco', database: 'u123456789_infoco' };
  it.each([
    ['simples', 'abc123', 'abc123'],
    ['com sinais escritos em código', 'a%40b%23c', 'a@b#c'],
    ['com sinais soltos', 'a@b#c/d:e%', 'a@b#c/d:e%'],
  ])('senha %s', (_, escrita, senha) =>
    expect(lerEnderecoDoBanco(`mysql://${base.user}:${escrita}@localhost:3306/${base.database}`)).toEqual({ ...base, password: senha }));
  it('sem porta usa a do MySQL, e sem endereço não inventa', () => {
    expect(lerEnderecoDoBanco(`mysql://${base.user}:x@127.0.0.1/${base.database}?ssl=false`)).toEqual({ ...base, password: 'x' });
    expect(lerEnderecoDoBanco('')).toBeNull();
    expect(lerEnderecoDoBanco('postgres://a:b@c/d')).toBeNull();
  });
});
