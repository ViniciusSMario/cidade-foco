import { useEffect, useRef, type ReactNode } from 'react';
import { Botao } from '@/componentes/basicos';

export const Titulo = ({ children, acao, sobre }: { children: ReactNode; acao?: ReactNode; sobre?: ReactNode }) => (
  <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
    <div>
      <h1 className="text-2xl leading-tight font-extrabold">{children}</h1>
      {sobre && <p className="mt-1 max-w-prose text-tinta-2">{sobre}</p>}
    </div>
    {acao}
  </header>
);

/** Janela nativa: prende o foco e fecha com Esc sem código extra. */
export function Janela(p: { aberta: boolean; aoFechar: () => void; titulo: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (p.aberta && !d.open) d.showModal();
    if (!p.aberta && d.open) d.close();
  }, [p.aberta]);
  return (
    <dialog
      ref={ref}
      // O aviso de fechamento chega um quadro depois: se a janela já reabriu, não vale mais
      onClose={(e) => !e.currentTarget.open && p.aoFechar()}
      aria-label={p.titulo}
      // No celular, sobe do rodapé e usa a largura toda; o título e o "Fechar" ficam sempre à vista
      className="m-auto max-h-[92dvh] w-[min(36rem,calc(100vw-1.5rem))] overflow-y-auto overscroll-contain rounded-xl px-5 pb-5 backdrop:bg-tinta/55 max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none max-sm:px-4 max-sm:pb-[max(1.25rem,env(safe-area-inset-bottom))]"
    >
      {p.aberta && (
        <>
          <div className="sticky top-0 z-[1100] -mx-5 mb-3 flex items-center justify-between gap-3 border-b border-linha bg-white px-5 py-1.5 max-sm:-mx-4 max-sm:px-4">
            <h2 className="pt-0.5 text-xl leading-tight font-extrabold">{p.titulo}</h2>
            <Botao tom="discreto" className="-mr-3" onClick={p.aoFechar}>Fechar</Botao>
          </div>
          {p.children}
        </>
      )}
    </dialog>
  );
}
