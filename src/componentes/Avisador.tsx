import { createContext, use, useCallback, useMemo, useState, type ReactNode } from 'react';

const Contexto = createContext<(texto: string) => void>(() => undefined);
export const useAvisar = () => use(Contexto);

/** Confirmação curta no rodapé, lida também por leitores de tela. */
export function Avisador({ children }: { children: ReactNode }) {
  const [aviso, setAviso] = useState<{ texto: string; n: number } | null>(null);
  const avisar = useCallback((texto: string) => {
    const n = Date.now();
    setAviso({ texto, n });
    setTimeout(() => setAviso((a) => (a?.n === n ? null : a)), 5000);
  }, []);
  const valor = useMemo(() => avisar, [avisar]);
  return (
    <Contexto value={valor}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-[2000] flex justify-center px-4 lado:bottom-6">
        {aviso && (
          <p key={aviso.n} className="surgir max-w-md rounded-lg bg-tinta px-4 pt-3 pb-2.5 font-semibold text-white shadow-lg">
            {aviso.texto}
          </p>
        )}
      </div>
    </Contexto>
  );
}
