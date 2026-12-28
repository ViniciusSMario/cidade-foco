import { createContext, use, useMemo, useState, type ReactNode } from 'react';
import type { Ponto } from '@shared/tipos';

/** Abaixo disso não dá para dizer em que ponto da rua está o problema. */
export const ZOOM_MARCAR = 16;

/** Liga o painel ao mapa: o registro pede a marcação de um ponto e o detalhe pede foco. */
interface Controle {
  marcando: { cor: string } | null;
  setMarcando: (m: { cor: string } | null) => void;
  ponto: Ponto | null;
  setPonto: (p: Ponto | null) => void;
  /** ponto null = enquadrar os problemas da cidade. */
  foco: { ponto: Ponto | null; zoom: number; n: number } | null;
  focar: (ponto: Ponto, zoom?: number) => void;
  enquadrar: () => void;
}
const Contexto = createContext<Controle | null>(null);

export function useControleMapa(): Controle {
  const v = use(Contexto);
  if (!v) throw new Error('useControleMapa fora do provedor');
  return v;
}

export function ControleMapa({ children }: { children: ReactNode }) {
  const [marcando, setMarcando] = useState<Controle['marcando']>(null);
  const [ponto, setPonto] = useState<Ponto | null>(null);
  const [foco, setFoco] = useState<Controle['foco']>(null);
  const valor = useMemo<Controle>(
    () => ({
      marcando,
      setMarcando,
      ponto,
      setPonto,
      foco,
      focar: (p, zoom = 17) => setFoco({ ponto: p, zoom, n: Date.now() }),
      enquadrar: () => setFoco({ ponto: null, zoom: 0, n: Date.now() }),
    }),
    [marcando, ponto, foco],
  );
  return <Contexto value={valor}>{children}</Contexto>;
}
