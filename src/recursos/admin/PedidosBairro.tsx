import { deleteDoc, limit, orderBy, query } from 'firebase/firestore';
import { useState } from 'react';
import { plural } from '@shared/texto';
import type { ComId, PedidoBairro } from '@shared/tipos';
import { haQuanto, useAgora } from '@/app/tempo';
import { Botao, Recado } from '@/componentes/basicos';
import { mensagemErro } from '@/firebase/chamadas';
import { col, documento, useConsulta } from '@/firebase/dados';

const MAX_PEDIDOS = 50;

/** Bairros que os moradores não acharam na lista, os mais pedidos primeiro. */
export const usePedidosBairro = (cidadeId: string | undefined) =>
  useConsulta<PedidoBairro>(cidadeId ? `admin/${cidadeId}/pedidosBairro` : null, () =>
    query(col<PedidoBairro>('cidades', cidadeId!, 'pedidosBairro'), orderBy('pedidos', 'desc'), limit(MAX_PEDIDOS)),
  ).dados;

export const apagarPedido = (cidadeId: string, id: string) => deleteDoc(documento('cidades', cidadeId, 'pedidosBairro', id));

export function PedidosBairro({ cidadeId, aoCadastrar }: { cidadeId: string; aoCadastrar: (p: ComId<PedidoBairro>) => void }) {
  const pedidos = usePedidosBairro(cidadeId);
  const agora = useAgora();
  const [erro, setErro] = useState('');
  if (!pedidos.length) return null;
  return (
    <section className="mb-6 rounded-lg bg-fundo px-4 pt-4 pb-1">
      <h2 className="text-lg leading-tight font-extrabold">Bairros pedidos pelos moradores</h2>
      <p className="mt-1 text-tinta-2">Eles não acharam estes nomes na lista. Confira se o bairro existe antes de cadastrar.</p>
      {erro && <div className="mt-3"><Recado tom="erro">{erro}</Recado></div>}
      <ul className="mt-2 divide-y divide-linha">
        {pedidos.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
            <span className="min-w-44 flex-1 leading-tight">
              <strong className="block break-words">{p.nome}</strong>
              <span className="text-sm text-tinta-2">{plural(p.pedidos, 'pedido', 'pedidos')}, {p.pedidos > 1 && 'o último '}{haQuanto(p.ultimoEm, agora)}</span>
            </span>
            <span className="flex gap-2">
              <Botao onClick={() => aoCadastrar(p)}>Cadastrar</Botao>
              <Botao tom="discreto" onClick={() => { setErro(''); apagarPedido(cidadeId, p.id).catch((e) => setErro(mensagemErro(e))); }}>Descartar</Botao>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
