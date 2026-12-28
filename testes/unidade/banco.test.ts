import { describe, expect, it, vi } from 'vitest';
import { repetir } from '../../servidor/base/banco';

const erro = (errno: number) => Object.assign(new Error(`erro ${errno}`), { errno });

describe('dois pedidos na mesma linha do banco', () => {
  it.each([1205, 1213, 1020])('repete quando o banco devolve o erro %i', async (errno) => {
    const f = vi.fn().mockRejectedValueOnce(erro(errno)).mockResolvedValue('gravado');
    await expect(repetir(f)).resolves.toBe('gravado');
    expect(f).toHaveBeenCalledTimes(2);
  });
  it('não repete os outros erros', async () => {
    const f = vi.fn().mockRejectedValue(erro(1062));
    await expect(repetir(f)).rejects.toThrow('1062');
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('desiste depois de seis tentativas', async () => {
    const f = vi.fn().mockRejectedValue(erro(1020));
    await expect(repetir(f)).rejects.toThrow('1020');
    expect(f).toHaveBeenCalledTimes(6);
  });
});
