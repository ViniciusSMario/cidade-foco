import { describe, expect, it } from 'vitest';
import { diaBrasilia } from '../../shared/regras';
import { dividir, inicioDoPeriodo } from '../../src/recursos/admin/graficos';

describe('dias do gráfico', () => {
  it('seguem o horário de Brasília, inclusive tarde da noite', () => {
    expect(diaBrasilia(Date.parse('2026-12-28T23:59:00-03:00'))).toBe('2026-12-28');
    for (const h of ['00:01', '12:00', '20:59', '21:01', '23:59'])
      expect(inicioDoPeriodo(30, Date.parse(`2026-12-28T${h}:00-03:00`)), h).toBe(Date.parse('2026-11-28T00:00:00-03:00'));
  });
  it('põem hoje na última barra e o primeiro dia na primeira', () => {
    const agora = Date.parse('2026-12-28T22:00:00-03:00');
    for (const [dias, passo] of [[30, 1], [90, 7], [365, 28]]) {
      const inicio = inicioDoPeriodo(dias, agora);
      const { inicios, faixaDe } = dividir(inicio, dias, passo);
      expect(faixaDe(agora)).toBe(inicios.length - 1);
      expect(faixaDe(inicio)).toBe(0);
    }
  });
});
