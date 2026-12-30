import { LoaderCircle } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { rotuloStatus } from '@shared/texto';
import type { Ocorrencia } from '@shared/tipos';

type Tom = 'principal' | 'escuro' | 'contorno' | 'discreto' | 'perigo';
export const TONS: Record<Tom, string> = {
  principal: 'bg-amarelo text-tinta hover:bg-amarelo-forte',
  escuro: 'bg-tinta text-white hover:bg-black',
  contorno: 'bg-white text-tinta ring-1 ring-inset ring-tinta hover:bg-fundo',
  discreto: 'text-tinta-2 hover:bg-fundo hover:text-tinta',
  perigo: 'bg-white text-perigo ring-1 ring-inset ring-perigo hover:bg-red-50',
};
export const FORMA =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 pt-0.5 text-center font-bold leading-tight transition-colors disabled:cursor-not-allowed disabled:opacity-55';

export function Botao({
  tom = 'contorno',
  ocupado,
  className = '',
  children,
  ...resto
}: ButtonHTMLAttributes<HTMLButtonElement> & { tom?: Tom; ocupado?: boolean }) {
  return (
    <button type="button" {...resto} disabled={resto.disabled || ocupado} className={`${FORMA} ${TONS[tom]} ${className}`}>
      {ocupado && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

export const BotaoLink = ({ tom = 'contorno', className = '', ...resto }: LinkProps & { tom?: Tom }) => (
  <Link {...resto} className={`${FORMA} ${TONS[tom]} ${className}`} />
);

export function SeloStatus({ oc }: { oc: Pick<Ocorrencia, 'categoria' | 'status'> }) {
  const tom = {
    aberta: 'bg-amarelo text-tinta',
    em_andamento: 'bg-tinta text-white',
    resolvida: 'bg-white text-tinta ring-1 ring-inset ring-tinta',
    encerrada: 'bg-fundo text-tinta-2',
  }[oc.status];
  return (
    <span className={`inline-block shrink-0 rounded px-1.5 pt-1 pb-0.5 text-[0.8125rem] leading-none font-bold ${tom}`}>
      {rotuloStatus(oc)}
    </span>
  );
}

export const CAMPO =
  'w-full rounded-lg border border-tinta-3 bg-white px-3 pt-2.5 pb-2 text-base text-tinta placeholder:text-tinta-3 focus:border-tinta';

export function Campo(p: { rotulo: string; ajuda?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block font-bold">{p.rotulo}</span>
      {p.children}
      {p.ajuda && <span className="mt-1 block text-sm text-tinta-2">{p.ajuda}</span>}
    </label>
  );
}

export const Recado = ({ tom = 'info', children }: { tom?: 'info' | 'erro'; children: ReactNode }) => (
  <p
    role={tom === 'erro' ? 'alert' : 'status'}
    className={`rounded-lg px-3 pt-2.5 pb-2 ${tom === 'erro' ? 'bg-red-50 font-semibold text-perigo' : 'bg-fundo text-tinta-2'}`}
  >
    {children}
  </p>
);

export const Vazio = ({ titulo, children }: { titulo: string; children?: ReactNode }) => (
  <div className="rounded-lg bg-fundo px-4 py-5">
    <p className="font-bold">{titulo}</p>
    {children && <div className="mt-1 text-tinta-2">{children}</div>}
  </div>
);

export const Espera = ({ texto = 'Carregando' }: { texto?: string }) => (
  <p className="flex items-center justify-center gap-2 py-6 text-tinta-2" role="status">
    <LoaderCircle className="size-5 animate-spin" aria-hidden="true" /> {texto}
  </p>
);
