import { ExternalLink, LogOut } from 'lucide-react';
import { createContext, use, useEffect, useRef } from 'react';
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation, useNavigate, useParams } from 'react-router';
import type { Bairro, Cidade, ComId, EuNoPainel } from '@shared/tipos';
import { Botao, Espera, Recado } from '@/componentes/basicos';
import { Marca, NomeDaMarca } from '@/componentes/simbolos';
import { Tela } from '@/componentes/Tela';
import { sairDoPainel } from '@/servidor/acoes';
import { EU, useBusca } from '@/servidor/dados';
import { Bairros } from './Bairros';
import { Cidades } from './Cidades';
import { ComunicadosAdmin } from './ComunicadosAdmin';
import { Contatos } from './Contatos';
import { Centro, DefinirSenha, Entrar, PrimeiroAcesso } from './Entrar';
import { Equipe } from './Equipe';
import { Estatisticas } from './Estatisticas';
import { FotosPendentes } from './FotosPendentes';
import { Ocorrencias } from './Ocorrencias';
import { usePedidosBairro } from './PedidosBairro';
import { RelatoChegando } from './RelatosNovos';
import { Relatorios } from './Relatorios';

const Contexto = createContext<EuNoPainel | null>(null);
export const useAdmin = () => use(Contexto)!;

interface ContextoCidade {
  cidade: ComId<Cidade>;
  bairros: ComId<Bairro>[];
}
const CidadeCtx = createContext<ContextoCidade | null>(null);
export const useCidadeAdmin = () => use(CidadeCtx)!;

export default function Admin() {
  return (
    <Routes>
      <Route path="senha" element={<DefinirSenha />} />
      <Route path="primeiro-acesso" element={<PrimeiroAcesso />} />
      <Route path="*" element={<Painel />} />
    </Routes>
  );
}

function Painel() {
  const { dados: eu, carregando, semConexao, erro } = useBusca<EuNoPainel>(EU, 60_000);
  if (semConexao || erro)
    return (
      <Centro>
        <Recado tom="erro">O painel não respondeu. Confira a internet: ele abre sozinho quando voltar.</Recado>
      </Centro>
    );
  if (carregando) return <Tela><Espera /></Tela>;
  if (!eu) return <Entrar />;
  const { admin, cidades } = eu;
  if (!cidades.length && admin.papel !== 'geral')
    return (
      <Centro>
        <h1 className="text-2xl font-extrabold">Sem acesso</h1>
        <p className="mt-1 text-tinta-2">A conta {admin.email} não administra nenhuma cidade no ar. Peça o acesso a um administrador geral.</p>
        <Botao className="mt-5" onClick={sairDoPainel}>Sair</Botao>
      </Centro>
    );
  const primeira = cidades[0]?.id;
  return (
    <Contexto value={eu}>
      <Routes>
        <Route index element={primeira ? <Navigate to={primeira} replace /> : <Navigate to="cidades" replace />} />
        <Route element={<Moldura />}>
          {admin.papel === 'geral' && <Route path="cidades" element={<Cidades />} />}
          {admin.papel === 'geral' && <Route path="equipe" element={<Equipe />} />}
          <Route path=":cidade" element={<RotaCidadeAdmin />}>
            <Route index element={<Ocorrencias />} />
            <Route path="fotos" element={<FotosPendentes />} />
            <Route path="comunicados" element={<ComunicadosAdmin />} />
            <Route path="bairros" element={<Bairros />} />
            <Route path="contatos" element={<Contatos />} />
            <Route path="relatorios" element={<Relatorios />} />
            <Route path="estatisticas" element={<Estatisticas />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </Contexto>
  );
}

function RotaCidadeAdmin() {
  const { cidade: id = '' } = useParams();
  const { pathname } = useLocation();
  const { cidades } = useAdmin();
  const cidade = cidades.find((c) => c.id === id);
  const { dados: bairros } = useBusca<ComId<Bairro>[]>(cidade ? `/api/painel/${id}/bairros` : null, 60_000);
  if (!cidade) return <Navigate to="/admin" replace />;
  if (!bairros) return <Espera />;
  return (
    <CidadeCtx value={{ cidade, bairros }}>
      <RelatoChegando key={cidade.id} cidadeId={cidade.id} />
      {!cidade.emailContato && !pathname.endsWith('/contatos') && (
        <div className="mb-5">
          <Recado>
            Falta o e-mail de contato, que aparece nos termos de uso.{' '}
            <Link to={`/admin/${cidade.id}/contatos`} className="font-bold text-tinta underline underline-offset-4">Colocar agora</Link>
          </Recado>
        </div>
      )}
      <Outlet />
    </CidadeCtx>
  );
}

function Moldura() {
  const { admin, cidades } = useAdmin();
  const navegar = useNavigate();
  const { cidade } = useParams();
  const atual = cidade ?? cidades[0]?.id;
  const pedidos = usePedidosBairro(atual).length;
  const { pathname } = useLocation();
  const refAbas = useRef<HTMLElement>(null);
  // No celular as abas rolam para o lado: a aberta fica sempre à vista
  useEffect(() => {
    scrollTo(0, 0);
    const abas = refAbas.current;
    const aba = abas?.querySelector<HTMLElement>('[aria-current]');
    if (abas && aba) abas.scrollLeft = aba.offsetLeft - (abas.clientWidth - aba.offsetWidth) / 2;
  }, [pathname]);
  const item = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-11 shrink-0 items-center rounded-lg px-3 pt-0.5 font-bold ${isActive ? 'bg-amarelo text-tinta' : 'text-white/85 hover:bg-white/10'}`;
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[15.5rem_1fr]">
      <aside className="topo bg-tinta text-white lg:sticky lg:top-0 lg:h-dvh">
        {/* No celular, marca, cidade e saída cabem em uma linha */}
        <div className="flex items-center gap-1 px-3 pt-2 pb-1.5 lg:flex-wrap lg:gap-2.5 lg:pt-3">
          <span className="flex shrink-0 items-center gap-2.5 lg:w-full lg:px-1">
            <Marca negativo />
            <span className="sr-only leading-tight lg:not-sr-only">
              <NomeDaMarca altura={13} negativo />
              <span className="mt-1 block text-sm text-white/75">Administração</span>
            </span>
          </span>
          {cidades.length > 0 ? (
            <select
              aria-label="Cidade administrada"
              value={atual}
              onChange={(e) => navegar(`/admin/${e.target.value}`)}
              className="ml-1 min-h-11 min-w-0 flex-1 rounded-lg border border-white/40 bg-tinta px-3 pt-0.5 font-bold text-ellipsis lg:ml-0"
            >
              {cidades.map((c) => (
                <option key={c.id} value={c.id}>{c.nome}/{c.uf}{c.ativa ? '' : ' (desligada)'}</option>
              ))}
            </select>
          ) : (
            <span className="flex-1 lg:hidden" />
          )}
          {atual && (
            <Link to={`/${atual}`} aria-label="Ver o site" className="grid size-11 shrink-0 place-items-center rounded-lg text-white/85 lg:hidden">
              <ExternalLink className="size-5" aria-hidden="true" />
            </Link>
          )}
          <button type="button" aria-label="Sair" onClick={sairDoPainel} className="grid size-11 shrink-0 place-items-center rounded-lg text-white/85 lg:hidden">
            <LogOut className="size-5" aria-hidden="true" />
          </button>
        </div>
        <nav ref={refAbas} className="relative flex gap-1 overflow-x-auto overscroll-x-contain px-3 pb-2 [scrollbar-width:none] lg:flex-col lg:pb-3" aria-label="Administração">
          {atual && (
            <>
              <NavLink end to={`/admin/${atual}`} className={item}>Ocorrências</NavLink>
              <NavLink to={`/admin/${atual}/fotos`} className={item}>Fotos</NavLink>
              <NavLink to={`/admin/${atual}/comunicados`} className={item}>Comunicados</NavLink>
              <NavLink to={`/admin/${atual}/relatorios`} className={item}>Relatórios</NavLink>
              <NavLink to={`/admin/${atual}/estatisticas`} className={item}>Estatísticas</NavLink>
              <NavLink to={`/admin/${atual}/bairros`} className={item}>
                Bairros
                {pedidos > 0 && (
                  <span className="ml-2 grid h-6 min-w-6 place-items-center rounded-full bg-white px-1.5 pt-0.5 text-sm leading-none text-tinta">
                    {pedidos}<span className="sr-only"> pedidos de moradores</span>
                  </span>
                )}
              </NavLink>
              <NavLink to={`/admin/${atual}/contatos`} className={item}>Contatos</NavLink>
            </>
          )}
          {admin.papel === 'geral' && (
            <>
              <NavLink to="/admin/cidades" className={item}>Cidades</NavLink>
              <NavLink to="/admin/equipe" className={item}>Equipe</NavLink>
            </>
          )}
        </nav>
        <div className="hidden px-3 lg:absolute lg:bottom-3 lg:block">
          {atual && (
            <Link to={`/${atual}`} className="flex min-h-11 items-center gap-2 px-3 font-bold text-white/85 hover:text-white">
              <ExternalLink className="size-4" aria-hidden="true" /> Ver o site
            </Link>
          )}
          <button type="button" onClick={sairDoPainel} className="flex min-h-11 items-center gap-2 px-3 font-bold text-white/85 hover:text-white">
            <LogOut className="size-4 shrink-0" aria-hidden="true" /> <span className="max-w-40 truncate">Sair ({admin.nome})</span>
          </button>
        </div>
      </aside>
      <main className="mx-auto w-full max-w-5xl px-4 pt-5 pb-[max(2rem,env(safe-area-inset-bottom))] lg:px-8 lg:pt-6">
        <Outlet />
      </main>
    </div>
  );
}
