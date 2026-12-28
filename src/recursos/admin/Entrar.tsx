import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { MIN_SENHA } from '@shared/regras';
import { Botao, CAMPO, Campo, Recado } from '@/componentes/basicos';
import { Logo } from '@/componentes/simbolos';
import { definirSenha, entrar, primeiroAcesso } from '@/servidor/acoes';
import { mensagemErro } from '@/servidor/pedir';

export const Centro = ({ children }: { children: ReactNode }) => (
  <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center p-6">{children}</main>
);

function useEnvio() {
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const enviar = (f: () => Promise<void>) => async (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    setOcupado(true);
    try {
      await f();
    } catch (x) {
      setErro(mensagemErro(x));
      setOcupado(false);
    }
  };
  return { erro, ocupado, enviar };
}

const SenhaNova = (p: { valor: string; aoMudar: (v: string) => void }) => (
  <Campo rotulo="Senha nova" ajuda={`Pelo menos ${MIN_SENHA} letras ou números.`}>
    <input type="password" required minLength={MIN_SENHA} autoComplete="new-password" value={p.valor} onChange={(e) => p.aoMudar(e.target.value)} className={CAMPO} />
  </Campo>
);

export function Entrar() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [esqueceu, setEsqueceu] = useState(false);
  const { erro, ocupado, enviar } = useEnvio();
  return (
    <Centro>
      <Logo largura={136} />
      <h1 className="mt-6 text-2xl font-extrabold">Administração</h1>
      <p className="text-tinta-2">Área de quem modera o Cidade InFoco.</p>
      <form onSubmit={enviar(() => entrar({ email, senha }))} className="mt-6 space-y-4">
        <Campo rotulo="E-mail">
          <input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={CAMPO} />
        </Campo>
        <Campo rotulo="Senha">
          <input type="password" required autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} className={CAMPO} />
        </Campo>
        {erro && <Recado tom="erro">{erro}</Recado>}
        <Botao type="submit" tom="principal" className="w-full" ocupado={ocupado}>Entrar</Botao>
      </form>
      <div className="mt-2 flex justify-between">
        <Botao tom="discreto" className="-ml-4" onClick={() => setEsqueceu(true)}>Esqueci a senha</Botao>
        <Link to="/" className="inline-flex min-h-11 items-center font-bold text-tinta-2 hover:text-tinta">Ver o mapa</Link>
      </div>
      {esqueceu && (
        <div className="surgir mt-2">
          <Recado>
            Peça a quem administra tudo um link para criar outra senha. Se é você quem cuida do site,{' '}
            <Link to="/admin/primeiro-acesso" className="font-bold text-tinta underline underline-offset-4">use a chave de instalação</Link>.
          </Recado>
        </div>
      )}
    </Centro>
  );
}

/** Aberta pelo link que um administrador geral envia. A chave vem depois do #, que não chega a nenhum servidor pelo caminho. */
export function DefinirSenha() {
  const navegar = useNavigate();
  const [chave] = useState(() => location.hash.slice(1));
  const [senha, setSenha] = useState('');
  const { erro, ocupado, enviar } = useEnvio();
  // Some do endereço, para não ficar no histórico do navegador
  useEffect(() => history.replaceState(history.state, '', location.pathname), []);
  return (
    <Centro>
      <Logo largura={136} />
      <h1 className="mt-6 text-2xl font-extrabold">Crie a sua senha</h1>
      {chave ? (
        <form
          onSubmit={enviar(async () => {
            await definirSenha({ chave, senha });
            navegar('/admin', { replace: true });
          })}
          className="mt-4 space-y-4"
        >
          <SenhaNova valor={senha} aoMudar={setSenha} />
          {erro && <Recado tom="erro">{erro}</Recado>}
          <Botao type="submit" tom="principal" className="w-full" ocupado={ocupado}>Salvar e entrar</Botao>
        </form>
      ) : (
        <div className="mt-4"><Recado tom="erro">Este endereço está incompleto. Abra de novo o link que você recebeu.</Recado></div>
      )}
    </Centro>
  );
}

export function PrimeiroAcesso() {
  const navegar = useNavigate();
  const [f, setF] = useState({ chave: '', nome: '', email: '', senha: '' });
  const mudar = (m: Partial<typeof f>) => setF((x) => ({ ...x, ...m }));
  const { erro, ocupado, enviar } = useEnvio();
  return (
    <Centro>
      <Logo largura={136} />
      <h1 className="mt-6 text-2xl font-extrabold">Primeiro acesso</h1>
      <p className="text-tinta-2">Para quem cuida do site. Serve também para recuperar o acesso.</p>
      <form
        onSubmit={enviar(async () => {
          await primeiroAcesso(f);
          navegar('/admin', { replace: true });
        })}
        className="mt-6 space-y-4"
      >
        <Campo rotulo="Chave de instalação" ajuda="É a CHAVE_INSTALACAO, nas configurações do site na hospedagem.">
          <input type="password" required autoComplete="off" value={f.chave} onChange={(e) => mudar({ chave: e.target.value })} className={CAMPO} />
        </Campo>
        <Campo rotulo="Seu nome">
          <input required maxLength={80} autoComplete="name" value={f.nome} onChange={(e) => mudar({ nome: e.target.value })} className={CAMPO} />
        </Campo>
        <Campo rotulo="E-mail para entrar">
          <input type="email" required autoComplete="username" value={f.email} onChange={(e) => mudar({ email: e.target.value })} className={CAMPO} />
        </Campo>
        <SenhaNova valor={f.senha} aoMudar={(senha) => mudar({ senha })} />
        {erro && <Recado tom="erro">{erro}</Recado>}
        <Botao type="submit" tom="principal" className="w-full" ocupado={ocupado}>Criar acesso e entrar</Botao>
      </form>
    </Centro>
  );
}
