import { describe, expect, it } from 'vitest';
import { LISTA_CATEGORIAS, definicao } from '../../shared/categorias';
import { devePerguntar, horaDePerguntar, perguntaAntecipada, perguntaSeguinte } from '../../shared/regras';

const energia = { categoria: 'energia', noPonto: false } as const;
const agua = { categoria: 'agua', noPonto: false } as const;
const H = 3_600_000;
const T = Date.parse('2026-12-28T12:00:00-03:00');

describe('quando perguntar "já voltou?"', () => {
  it('espera o dobro a cada pergunta sem resposta', () => {
    const horas: number[] = [];
    for (let agora = T + 3 * H; horas.length < 3; ) {
      const seguinte = perguntaSeguinte(energia, T, agora);
      horas.push((seguinte - T) / H);
      agora = seguinte;
    }
    expect(horas).toEqual([6, 12, 24]);
  });

  it('o que venceu de madrugada vira uma pergunta só, e a próxima não vem em seguida', () => {
    const oitoDaManha = T + 20 * H;
    expect(perguntaSeguinte(energia, T, oitoDaManha)).toBe(T + 24 * H);
    // 24 h chegaria em 6 minutos: respeita a folga mínima
    expect(perguntaSeguinte(energia, T, T + 23.9 * H)).toBe(T + 23.9 * H + 1.5 * H);
  });

  it('todas perguntam pelo menos duas vezes antes de o relato encerrar por prazo', () => {
    for (const { id } of LISTA_CATEGORIAS)
      for (const noPonto of [false, true]) {
        const c = definicao({ categoria: id, noPonto });
        expect(c.perguntarAposH * 2, `${id} ${noPonto}`).toBeLessThan(c.horasSemRelato);
      }
  });

  it('adianta quando um vizinho diz que acabou, sem repetir logo depois', () => {
    expect(perguntaAntecipada(agua, null, T)).toBe(T);
    expect(perguntaAntecipada(agua, T - H, T)).toBe(T + 2 * H);
    expect(perguntaAntecipada(agua, T - 10 * H, T)).toBe(T);
  });

  it('só das 8h às 21h, no horário de Brasília', () => {
    const as = (h: string) => horaDePerguntar(Date.parse(`2026-12-28T${h}:00-03:00`));
    expect([as('07:59'), as('08:00'), as('20:59'), as('21:00'), as('00:10')]).toEqual([false, true, true, false, false]);
  });
});

describe('a quem perguntar', () => {
  const oc = { categoria: 'agua', noPonto: false, status: 'aberta', perguntadaEm: null } as const;
  const minha = { autor: true, relatou: true, resolvido: false, em: T };
  it('a quem relatou há tempo suficiente, ou foi perguntado depois de falar', () => {
    expect(devePerguntar(minha, oc, T + 5 * H)).toBe(false);
    expect(devePerguntar(minha, oc, T + 6 * H)).toBe(true);
    expect(devePerguntar(minha, { ...oc, perguntadaEm: T + H }, T + 2 * H)).toBe(true);
    expect(devePerguntar({ ...minha, em: T + H + 1 }, { ...oc, perguntadaEm: T + H }, T + 2 * H)).toBe(false);
  });
  it('nunca a quem não relatou, já disse que acabou, ou quando o relato fechou', () => {
    const depois = T + 50 * H;
    expect(devePerguntar(null, oc, depois)).toBe(false);
    expect(devePerguntar({ ...minha, relatou: false }, oc, depois)).toBe(false);
    expect(devePerguntar({ ...minha, resolvido: true }, oc, depois)).toBe(false);
    expect(devePerguntar(minha, { ...oc, status: 'resolvida' }, depois)).toBe(false);
    expect(devePerguntar(minha, { ...oc, status: 'em_andamento' }, depois)).toBe(true);
  });
});
