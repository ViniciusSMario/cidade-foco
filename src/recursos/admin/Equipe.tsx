import { useState } from 'react';
import type { Administrador, ComId, Papel } from '@shared/tipos';
import { useAvisar } from '@/componentes/Avisador';
import { Botao, CAMPO, Campo, Espera, Recado } from '@/componentes/basicos';
import { definirAdministrador, removerAdministrador } from '@/servidor/acoes';
import { useLista } from '@/servidor/dados';
import { mensagemErro } from '@/servidor/pedir';
import { useAdmin } from './Admin';
import { Janela, Titulo } from './pecas';

export function Equipe() {
  const { admin: eu, cidades } = useAdmin();
  const avisar = useAvisar();
  const { dados, carregando } = useLista<ComId<Administrador>>('/api/painel/equipe');
  const [editando, setEditando] = useState<ComId<Administrador> | 'novo' | null>(null);
  const [tirando, setTirando] = useState('');
  const nome = new Map(cidades.map((c) => [c.id, c.nome]));
  return (
    <>
      <Titulo sobre="Quem pode entrar neste painel." acao={<Botao tom="principal" onClick={() => setEditando('novo')}>Novo acesso</Botao>}>
        Equipe
      </Titulo>
      {carregando ? (
        <Espera />
      ) : (
        <ul className="divide-y divide-linha border-y border-linha">
          {dados.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-3 py-3">
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{a.nome}{a.id === eu.id && ' (você)'}</span>
                <span className="block wrap-anywhere text-sm text-tinta-2">
                  {a.email}. {a.papel === 'geral' ? 'Administra tudo' : `Administra ${a.cidades.map((c) => nome.get(c) ?? c).join(', ')}`}
                </span>
              </span>
              <Botao onClick={() => setEditando(a)}>Editar</Botao>
              {a.id !== eu.id && (
                <Botao
                  tom="perigo"
                  onClick={async () => {
                    if (tirando !== a.id) return setTirando(a.id);
                    try {
                      await removerAdministrador({ uid: a.id });
                      avisar('Acesso removido.');
                    } catch (e) {
                      avisar(mensagemErro(e));
                    }
                    setTirando('');
                  }}
                >
                  {tirando === a.id ? 'Confirmar remoção' : 'Remover'}
                </Botao>
              )}
            </li>
          ))}
        </ul>
      )}
      <Janela aberta={editando !== null} aoFechar={() => setEditando(null)} titulo={editando === 'novo' ? 'Novo acesso' : 'Editar acesso'}>
        {editando && <Formulario atual={editando === 'novo' ? null : editando} aoSair={() => setEditando(null)} />}
      </Janela>
    </>
  );
}

function Formulario({ atual, aoSair }: { atual: ComId<Administrador> | null; aoSair: () => void }) {
  const { cidades } = useAdmin();
  const avisar = useAvisar();
  const [nome, setNome] = useState(atual?.nome ?? '');
  const [email, setEmail] = useState(atual?.email ?? '');
  const [papel, setPapel] = useState<Papel>(atual?.papel ?? 'cidade');
  const [escolhidas, setEscolhidas] = useState<string[]>(atual?.cidades ?? (cidades.length === 1 ? [cidades[0].id] : []));
  const [link, setLink] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const salvar = async (novoLink = false) => {
    setErro('');
    setOcupado(true);
    try {
      const r = await definirAdministrador({ nome, email, papel, cidades: papel === 'geral' ? [] : escolhidas, novoLink });
      if (r.linkSenha) return setLink(r.linkSenha);
      avisar('Acesso salvo.');
      aoSair();
    } catch (x) {
      setErro(mensagemErro(x));
    } finally {
      setOcupado(false);
    }
  };
  if (link)
    return (
      <div className="space-y-4">
        <p>
          <strong>Link pronto para {nome}.</strong> Envie só para essa pessoa: com ele, ela cria a própria senha. Vale por 3 dias, uma vez só.
        </p>
        <textarea readOnly rows={4} value={link} className={`${CAMPO} text-sm break-all`} onFocus={(e) => e.target.select()} />
        <Botao tom="principal" onClick={() => navigator.clipboard.writeText(link).then(() => avisar('Link copiado.'))}>Copiar link</Botao>
      </div>
    );
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void salvar();
      }}
    >
      <Campo rotulo="Nome">
        <input value={nome} required maxLength={80} onChange={(e) => setNome(e.target.value)} className={CAMPO} />
      </Campo>
      <Campo rotulo="E-mail">
        <input type="email" value={email} required readOnly={atual !== null} onChange={(e) => setEmail(e.target.value)} className={`${CAMPO} read-only:bg-fundo`} />
      </Campo>
      <Campo rotulo="O que administra">
        <select value={papel} onChange={(e) => setPapel(e.target.value as Papel)} className={CAMPO}>
          <option value="cidade">Só as cidades escolhidas</option>
          <option value="geral">Tudo, inclusive cidades e equipe</option>
        </select>
      </Campo>
      {papel === 'cidade' && (
        <fieldset>
          <legend className="mb-1 font-bold">Cidades</legend>
          {cidades.map((c) => (
            <label key={c.id} className="flex min-h-10 items-center gap-2">
              <input
                type="checkbox"
                className="size-5 accent-tinta"
                checked={escolhidas.includes(c.id)}
                onChange={() => setEscolhidas((l) => (l.includes(c.id) ? l.filter((x) => x !== c.id) : [...l, c.id]))}
              />
              {c.nome}/{c.uf}
            </label>
          ))}
        </fieldset>
      )}
      {erro && <Recado tom="erro">{erro}</Recado>}
      <div className="flex flex-wrap gap-2">
        <Botao type="submit" tom="principal" ocupado={ocupado}>Salvar acesso</Botao>
        {atual && <Botao disabled={ocupado} onClick={() => salvar(true)}>Gerar link de senha</Botao>}
      </div>
      {atual && <p className="text-sm text-tinta-2">Se a pessoa esqueceu a senha, gere um link para ela criar outra.</p>}
    </form>
  );
}
