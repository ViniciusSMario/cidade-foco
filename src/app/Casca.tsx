import { Bell, ClipboardList, Info, Map as IconeMapa, Megaphone, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useMatch, useNavigate, useSearchParams } from 'react-router';
import { CATEGORIAS } from '@shared/categorias';
import type { ComId, DetalheOcorrencia, Ocorrencia } from '@shared/tipos';
import { Losango, Marca, NomeDaMarca } from '@/componentes/simbolos';
import { filtrar, useResolvidas } from '@/recursos/inicio/Inicio';
import { useControleMapa } from '@/recursos/mapa/controle';
import { Mapa } from '@/recursos/mapa/Mapa';
import { useBusca } from '@/servidor/dados';
import { useCidade } from './CidadeProvedor';
import { useFiltros } from './filtros';
import { useContarVisita } from './visita';

const ALTURA_MAPA = {
  inicio: 'relative h-[56svh] min-h-76',
  detalhe: 'relative h-[34svh]',
  registrar: 'relative h-[46svh]',
  oculto: 'relative h-0 overflow-hidden',
};

export function Casca() {
  const { cidade, bairros, resumos, abertas } = useCidade();
  useContarVisita(cidade.id);
  const { filtros, mudar } = useFiltros();
  const { marcando, focar, enquadrar } = useControleMapa();
  const [params] = useSearchParams();
  const navegar = useNavigate();
  const { pathname } = useLocation();
  const [modo, setModo] = useState<'problemas' | 'bairros'>('problemas');

  const noInicio = useMatch('/:cidade') !== null;
  const detalhe = useMatch('/:cidade/ocorrencia/:id');
  const registrando = useMatch('/:cidade/registrar') !== null;
  const tela = noInicio ? 'inicio' : detalhe ? 'detalhe' : registrando && marcando ? 'registrar' : 'oculto';

  const resolvidas = useResolvidas(filtros.ver === 'resolvidas');
  // A ocorrência aberta pelo link pode não estar na lista (já resolvida, ou fora do filtro)
  const aberta = useBusca<DetalheOcorrencia>(detalhe ? `/api/cidades/${cidade.id}/ocorrencias/${detalhe.params.id}` : null).dados?.ocorrencia;
  const itens: ComId<Ocorrencia>[] = filtrar(filtros.ver === 'resolvidas' ? resolvidas.dados : abertas, filtros.categorias, filtros.bairroId);
  if (aberta && !itens.some((o) => o.id === aberta.id)) itens.push(aberta);

  const tinhaBairro = useRef(false);
  useEffect(() => {
    if (!noInicio) return;
    const b = bairros.find((x) => x.id === filtros.bairroId);
    if (b) focar(b.centro, 16);
    else if (tinhaBairro.current) enquadrar();
    tinhaBairro.current = Boolean(b);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtros.bairroId, bairros.length > 0]);

  // Cada tela começa do topo
  useEffect(() => {
    scrollTo(0, 0);
    document.querySelector('.painel')?.scrollTo(0, 0);
  }, [pathname]);

  const busca = params.toString();
  const links = [
    { para: `/${cidade.id}`, nome: 'Mapa', Icone: IconeMapa, fim: true },
    { para: `/${cidade.id}/comunicados`, nome: 'Oficiais', Icone: Megaphone },
    { para: `/${cidade.id}/alertas`, nome: 'Alertas', Icone: Bell },
    { para: `/${cidade.id}/sobre`, nome: 'Sobre', Icone: Info },
  ];
  const itemRodape = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg pt-0.5 text-xs font-bold ${isActive ? 'text-tinta' : 'text-tinta-3'}`;

  return (
    <div className="casca">
      <header className="topo bg-tinta text-white">
        <div className="flex items-center justify-between gap-3 px-4 py-1.5 baixa:py-0">
          <Link to={`/${cidade.id}`} className="flex min-h-11 min-w-0 items-center gap-2.5">
            <Marca negativo />
            <span className="min-w-0 leading-tight">
              <NomeDaMarca negativo />
              <span className="mt-1 block truncate text-sm text-white/80">{cidade.nome}/{cidade.uf}</span>
            </span>
          </Link>
          <NavLink
            to={`/${cidade.id}/meus`}
            className={({ isActive }) =>
              `-mr-2 flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-2 pt-0.5 text-sm leading-tight font-bold hover:bg-white/10 focus-visible:outline-white ${isActive ? 'text-amarelo' : ''}`
            }
          >
            <ClipboardList className="-mt-0.5 size-5 max-[22rem]:hidden" aria-hidden="true" />
            <span>Meus <span className="block lado:inline">relatos</span></span>
          </NavLink>
        </div>
        <nav className="hidden border-t border-white/15 px-2 lado:flex" aria-label="Principal">
          {links.map((l) => (
            <NavLink
              key={l.para}
              to={l.para}
              end={l.fim}
              className={({ isActive }) =>
                `flex-1 border-b-4 px-2 pt-3 pb-1.5 text-center font-bold baixa:pt-2 baixa:pb-0.5 ${isActive ? 'border-amarelo text-white' : 'border-transparent text-white/75 hover:text-white'}`
              }
            >
              {l.nome}
            </NavLink>
          ))}
        </nav>
      </header>

      <div className={`mapa lado:h-full! ${ALTURA_MAPA[tela]}`}>
        <Mapa
          cidade={cidade}
          bairros={bairros}
          resumos={resumos}
          ocorrencias={itens}
          categorias={filtros.categorias}
          modo={noInicio ? modo : 'problemas'}
          noInicio={noInicio}
          ativaId={detalhe?.params.id}
          aoAbrir={(id) => !marcando && navegar({ pathname: `/${cidade.id}/ocorrencia/${id}`, search: busca })}
          aoAbrirBairro={(id) => {
            setModo('problemas');
            mudar({ bairroId: id });
          }}
        />
        {noInicio && (
          <>
            <FiltroCategorias />
            <div className="absolute bottom-6 left-3 z-[1000] flex rounded-lg bg-white p-1 shadow-md lado:bottom-3" role="group" aria-label="Como mostrar no mapa">
              {(['problemas', 'bairros'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={modo === m}
                  onClick={() => {
                    setModo(m);
                    if (m === 'bairros') enquadrar();
                  }}
                  className={`min-h-10 rounded-md px-3 pt-0.5 text-sm font-bold ${modo === m ? 'bg-tinta text-white' : 'text-tinta-2 hover:text-tinta'}`}
                >
                  {m === 'problemas' ? 'Problemas' : 'Por bairro'}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      <main className="painel px-4 pt-5 pb-28 lado:px-6 lado:pb-10">
        <Outlet />
      </main>

      {!registrando && (
        <nav
          className="fixed inset-x-0 bottom-0 z-[1100] grid grid-cols-[1fr_1fr_minmax(7.25rem,1.7fr)_1fr_1fr] items-center gap-0.5 border-t border-linha bg-white px-1 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] lado:hidden"
          aria-label="Principal"
        >
          {links.slice(0, 2).map((l) => (
            <NavLink key={l.para} to={l.para} end={l.fim} className={itemRodape}><l.Icone className="size-6" aria-hidden="true" />{l.nome}</NavLink>
          ))}
          <Link
            to={`/${cidade.id}/registrar`}
            className="flex min-h-12 items-center justify-center gap-1.5 rounded-lg bg-amarelo px-2 pt-0.5 text-[0.9375rem] leading-[1.05] font-extrabold hover:bg-amarelo-forte"
          >
            <Plus className="size-6 shrink-0" strokeWidth={3} aria-hidden="true" /> Registrar problema
          </Link>
          {links.slice(2).map((l) => (
            <NavLink key={l.para} to={l.para} className={itemRodape}><l.Icone className="size-6" aria-hidden="true" />{l.nome}</NavLink>
          ))}
        </nav>
      )}
    </div>
  );
}

function FiltroCategorias() {
  const { cidade, bairros } = useCidade();
  const { filtros, mudar } = useFiltros();
  return (
    <div className="absolute inset-x-0 top-0 z-[1000] flex gap-1.5 overflow-x-auto overscroll-x-contain p-3 [scrollbar-width:none]" role="group" aria-label="Filtrar">
      <select
        aria-label="Bairro"
        value={filtros.bairroId ?? ''}
        onChange={(e) => mudar({ bairroId: e.target.value || null })}
        className={`min-h-11 max-w-40 shrink-0 [field-sizing:content] rounded-lg px-2.5 pt-0.5 font-bold shadow-md ${filtros.bairroId ? 'bg-tinta text-white' : 'bg-white'}`}
      >
        <option value="">Bairros</option>
        {bairros.map((b) => (
          <option key={b.id} value={b.id}>{b.nome}</option>
        ))}
      </select>
      {cidade.categorias.map((c) => {
        const ativa = filtros.categorias.includes(c);
        return (
          <button
            key={c}
            type="button"
            aria-pressed={ativa}
            onClick={() => mudar({ categorias: ativa ? filtros.categorias.filter((x) => x !== c) : [...filtros.categorias, c] })}
            className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg pt-0.5 pr-3 pl-1.5 font-bold shadow-md ${ativa ? 'bg-tinta text-white' : 'bg-white'}`}
          >
            <Losango categoria={c} tamanho={30} />
            {CATEGORIAS[c].nome}
          </button>
        );
      })}
    </div>
  );
}
