import { useSyncExternalStore } from 'react';
import type { Instante } from '@shared/tipos';

/** Um relógio só para a página inteira: "há 5 min" se atualiza sozinho. */
let agora = Date.now();
const ouvintes = new Set<() => void>();
setInterval(() => {
  agora = Date.now();
  ouvintes.forEach((f) => f());
}, 30_000);

export const useAgora = () =>
  useSyncExternalStore(
    (f) => {
      ouvintes.add(f);
      return () => ouvintes.delete(f);
    },
    () => agora,
  );

export function haQuanto(i: Instante, ref: number): string {
  const min = Math.max(0, Math.round((ref - i.toMillis()) / 60_000));
  if (min < 1) return 'agora mesmo';
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  if (d < 45) return d === 1 ? 'há 1 dia' : `há ${d} dias`;
  return `em ${dia(i)}`;
}

const fmt = (o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', ...o });
const fDia = fmt({ day: '2-digit', month: '2-digit', year: 'numeric' });
const fDiaHora = fmt({ day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export const dia = (i: Instante) => fDia.format(i.toMillis());
export const diaHora = (i: Instante) => fDiaHora.format(i.toMillis()).replace(',', ' às');
