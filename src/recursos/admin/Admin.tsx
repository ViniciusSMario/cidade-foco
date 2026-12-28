import { onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, type User } from 'firebase/auth';
import { query, where, documentId, limit } from 'firebase/firestore';
import { ExternalLink, LogOut } from 'lucide-react';
import { createContext, use, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation, useNavigate, useParams } from 'react-router';
import type { Administrador, Bairro, Cidade, ComId } from '@shared/tipos';
import { Botao, CAMPO, Campo, Espera, Recado } from '@/componentes/basicos';
import { Logo, Marca, NomeDaMarca } from '@/componentes/simbolos';
import { Tela } from '@/componentes/Tela';
import { GUARDA_NO_APARELHO, auth } from '@/firebase/conexao';
import { col, useConsulta, useDocumento } from '@/firebase/dados';
import { sairDoPainel } from '@/firebase/sessao';
import { Bairros } from './Bairros';
import { Cidades } from './Cidades';
import { ComunicadosAdmin } from './ComunicadosAdmin';
import { Contatos } from './Contatos';
import { Equipe } from './Equipe';
import { Estatisticas } from './Estatisticas';
import { FotosPendentes } from './FotosPendentes';
import { Ocorrencias } from './Ocorrencias';
import { usePedidosBairro } from './PedidosBairro';
import { RelatoChegando } from './RelatosNovos';

interface ContextoAdmin {
  usuario: User;
  admin: ComId<Administrador>;
  cidades: ComId<Cidade>[];
}
const Contexto = createContext<ContextoAdmin | null>(null);
export const useAdmin = () => use(Contexto)!;

interface ContextoCidade {
  cidade: ComId<Cidade>;
  bairros: ComId<Bairro>[];
}
const CidadeCtx = createContext<ContextoCidade | null>(null);
export const useCidadeAdmin = () => use(CidadeCtx)!;

export default function Admin() {
  const [usuario, setUsuario] = useState<User | null | undefined>(undefined);
  useEffect(() => {
    // Veio do mapa sem recarregar: esta página ainda guarda no aparelho tudo o que lê
    if (GUARDA_NO_APARELHO) location.reload();
    else return onAuthStateChanged(auth, setUsuario);
  }, []);
  if (usuario === undefined) return <Tela><Espera /></Tela>;
  // Sessão anônima de morador não serve aqui
  if (!usuario || usuario.isAnonymous) return <Entrar />;
  return <ComAcesso usuario={usuario} />;
}

const Centro = ({ children }: { children: React.ReactNode }) => (
  <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center p-6">{children}</main>
);

function Entrar() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const entrar = async (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    setOcupado(true);
    try {
      await signInWithEmailAndPassword(auth, email, senha);
    } catch (e) {
      const codigo = (e as { code?: string }).code;
      setErro(
        codigo === 'auth/network-request-failed'
          ? 'Sem conexão. Confira a internet e tente de novo.'
          : codigo === 'auth/too-many-requests'
            ? 'Muitas tentativas seguidas. Espere alguns minutos.'
            : 'E-mail ou senha incorretos.',
      );
      setOcupado(false);
    }
  };
  const redefinir = async () => {
    setErro('');
    if (!email) return setErro('Escreva seu e-mail primeiro.');
    // A mesma resposta exista ou não a conta, para não revelar quem administra
    await sendPasswordResetEmail(auth, email).catch(() => undefined);
    setAviso('Se este e-mail tiver acesso, o link para criar a senha chega em instantes.');
  };
  return (
    <Centro>
      <Logo largura={136} />
      <h1 className="mt-6 text-2xl font-extrabold">Administração</h1>
      <p className="text-tinta-2">Área de quem modera o Cidade InFoco.</p>
      <form onSubmit={entrar} className="mt-6 space-y-4">
        <Campo rotulo="E-mail">
          <input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={CAMPO} />
        </Campo>
        <Campo rotulo="Senha">
          <input type="password" required autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} className={CAMPO} />
        </Campo>
        {erro && <Recado tom="erro">{erro}</Recado>}
        {aviso && <Recado>{aviso}</Recado>}
        <Botao type="submit" tom="principal" className="w-full" ocupado={ocupado}>Entrar</Botao>
      </form>
      <div className="mt-2 flex justify-between">
        <Botao tom="discreto" className="-ml-4" onClick={redefinir}>Criar ou trocar senha</Botao>
        <Link to="/" className="inline-flex min-h-11 items-center font-bold text-tinta-2 hover:text-tinta">Ver o mapa</Link>
      </div>
    </Centro>
  );
}

function ComAcesso({ usuario }: { usuario: User }) {
  const { dados: admin, carregando } = useDocumento<Administrador>(`administradores/${usuario.uid}`);
  const chave = !admin ? null : admin.papel === 'geral' ? 'geral' : admin.cidades.join('.');
  const cidades = useConsulta<Cidade>(chave, () =>
    admin!.papel === 'geral'
      ? query(col<Cidade>('cidades'))
      : query(col<Cidade>('cidades'), where('ativa', '==', true), where(documentId(), 'in', admin!.cidades.slice(0, 30)), limit(30)),
  );
  if (carregando || (admin && cidades.carregando)) return <Tela><Espera /></Tela>;
  if (!admin)
    return (
      <Centro>
        <h1 className="text-2xl font-extrabold">Sem acesso</h1>
        <p className="mt-1 text-tinta-2">A conta {usuario.email} não administra nenhuma cidade. Peça o acesso a um administrador geral.</p>
        <Botao className="mt-5" onClick={sairDoPainel}>Sair</Botao>
      </Centro>
    );
  const primeira = cidades.dados[0]?.id;
  return (
    <Contexto value={{ usuario, admin, cidades: cidades.dados }}>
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
  const bairros = useConsulta<Bairro>(cidade ? `admin/${id}/bairros` : null, () => query(col<Bairro>('cidades', id, 'bairros')));
  if (!cidade) return <Navigate to="/admin" replace />;
  if (bairros.carregando) return <Espera />;
  const ordenados = [...bairros.dados].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return (
    <CidadeCtx value={{ cidade, bairros: ordenados }}>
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
