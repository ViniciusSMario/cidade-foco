import { Link, useSearchParams } from 'react-router';
import { plural, tituloOcorrencia } from '@shared/texto';
import type { ComId, Ocorrencia } from '@shared/tipos';
import { haQuanto, useAgora } from '@/app/tempo';
import { SeloStatus } from '@/componentes/basicos';
import { Losango } from '@/componentes/simbolos';

export function ListaOcorrencias({ itens, nota }: { itens: ComId<Ocorrencia>[]; nota?: (o: ComId<Ocorrencia>) => string }) {
  const agora = useAgora();
  const [params] = useSearchParams();
  const busca = params.toString();
  return (
    <ul className="-mx-2">
      {itens.map((o) => {
        const fechada = o.status === 'resolvida' || o.status === 'encerrada';
        return (
          <li key={o.id} className="border-b border-linha last:border-0">
            <Link
              to={{ pathname: `/${o.cidadeId}/ocorrencia/${o.id}`, search: busca }}
              className="flex items-center gap-3 rounded-lg px-2 py-3 hover:bg-fundo"
            >
              <Losango categoria={o.categoria} resolvido={fechada} />
              <span className="min-w-0 flex-1">
                <span className="block leading-tight font-bold">{o.bairroNome}</span>
                <span className="block text-sm text-tinta-2">
                  {tituloOcorrencia(o)}, {plural(o.relatos, 'relato', 'relatos')}, {haQuanto(o.resolvidaEm ?? o.ultimoRelatoEm, agora)}
                </span>
                {nota && <span className="block text-sm font-semibold">{nota(o)}</span>}
              </span>
              {o.status !== 'aberta' && <SeloStatus oc={o} />}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
