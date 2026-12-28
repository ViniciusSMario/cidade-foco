import { limit, query } from 'firebase/firestore';
import { Phone } from 'lucide-react';
import { CATEGORIAS } from '@shared/categorias';
import { linkTelefone } from '@shared/texto';
import type { ComId, Contato } from '@shared/tipos';
import { col, useConsulta } from '@/firebase/dados';

/** Na ordem das categorias que cada um atende: água, energia, buracos... Os que não atendem nenhuma ficam por último. */
const ordem = (c: Contato) => Math.min(...c.categorias.map((x) => CATEGORIAS[x].ordem), 99);

export function useContatos(cidadeId: string): ComId<Contato>[] {
  const { dados } = useConsulta<Contato>(`${cidadeId}/contatos`, () => query(col<Contato>('cidades', cidadeId, 'contatos'), limit(30)));
  return [...dados].sort((a, b) => ordem(a) - ordem(b) || a.nome.localeCompare(b.nome, 'pt-BR'));
}

export const Telefones = ({ contatos }: { contatos: ComId<Contato>[] }) => (
  <ul className="mt-2 divide-y divide-linha border-y border-linha">
    {contatos.map((c) => (
      <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5">
        <span className="min-w-40 flex-1 leading-tight">
          <strong className="block">{c.nome}</strong>
          {c.sobre && <span className="text-sm text-tinta-2">{c.sobre}</span>}
        </span>
        <a
          href={linkTelefone(c.telefone) ?? undefined}
          aria-label={`Ligar para ${c.nome}: ${c.telefone}`}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 pt-0.5 font-bold whitespace-nowrap ring-1 ring-tinta ring-inset hover:bg-fundo"
        >
          <Phone className="size-4" aria-hidden="true" /> {c.telefone}
        </a>
      </li>
    ))}
  </ul>
);
