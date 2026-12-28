import { useMemo, useSyncExternalStore } from 'react';

/**
 * Quais ocorrências este aparelho relatou. É só um índice, guardado aqui e nunca enviado:
 * o que a pessoa respondeu continua valendo pelo que está no banco.
 */
const chave = (cidadeId: string) => `cidade-alerta:relatos:${cidadeId}`;
const MAXIMO = 40;
const ouvintes = new Set<() => void>();

const lerTexto = (cidadeId: string): string => {
  try {
    return localStorage.getItem(chave(cidadeId)) ?? '[]';
  } catch {
    return '[]'; // navegação privada ou armazenamento bloqueado
  }
};
const lista = (texto: string): string[] => {
  try {
    const l: unknown = JSON.parse(texto);
    return Array.isArray(l) ? l.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

export function lembrarRelato(cidadeId: string, ocorrenciaId: string): void {
  const atuais = lista(lerTexto(cidadeId));
  if (atuais[0] === ocorrenciaId) return;
  try {
    localStorage.setItem(chave(cidadeId), JSON.stringify([ocorrenciaId, ...atuais.filter((x) => x !== ocorrenciaId)].slice(0, MAXIMO)));
  } catch {
    return;
  }
  ouvintes.forEach((f) => f());
}

export function useMeusRelatos(cidadeId: string): string[] {
  const texto = useSyncExternalStore(
    (f) => {
      ouvintes.add(f);
      addEventListener('storage', f);
      return () => {
        ouvintes.delete(f);
        removeEventListener('storage', f);
      };
    },
    () => lerTexto(cidadeId),
  );
  return useMemo(() => lista(texto), [texto]);
}
