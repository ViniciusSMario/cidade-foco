import type { ReactNode } from 'react';
import { Logo } from './simbolos';

/** Tela inteira com a logo, tudo no centro: abertura do site e do painel, e cidade não encontrada. */
export const Tela = ({ children }: { children: ReactNode }) => (
  <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
    <Logo largura={150} />
    {children}
  </main>
);
