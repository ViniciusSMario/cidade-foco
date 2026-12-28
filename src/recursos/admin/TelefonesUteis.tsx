import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { useState } from 'react';
import { CATEGORIAS, CATEGORIAS_IDS } from '@shared/categorias';
import { linkTelefone } from '@shared/texto';
import type { ComId, Contato } from '@shared/tipos';
import { useAvisar } from '@/componentes/Avisador';
import { Botao, CAMPO, Campo, Recado } from '@/componentes/basicos';
import { mensagemErro } from '@/firebase/chamadas';
import { useContatos } from '@/componentes/Telefones';
import { col, documento } from '@/firebase/dados';
import { useCidadeAdmin } from './Admin';
import { Janela } from './pecas';

export function TelefonesUteis() {
  const { cidade } = useCidadeAdmin();
  const contatos = useContatos(cidade.id);
  const [editando, setEditando] = useState<ComId<Contato> | 'novo' | null>(null);
  return (
    <section className="mt-10 max-w-xl">
      <h2 className="text-xl font-extrabold">Telefones de quem resolve</h2>
      <p className="mt-1 text-tinta-2">Aparecem em Sobre e em cada relato aberto, conforme a categoria. O site não liga nem avisa ninguém sozinho.</p>
      <ul className="mt-3 border-t border-linha">
        {contatos.map((c) => (
          <li key={c.id} className="border-b border-linha">
            <button type="button" onClick={() => setEditando(c)} className="flex w-full flex-wrap items-center justify-between gap-x-3 px-1 py-2.5 text-left hover:bg-fundo">
              <span className="font-bold">{c.nome}</span>
              <span className="text-tinta-2">{c.telefone}</span>
            </button>
          </li>
        ))}
      </ul>
      <Botao className="mt-3" onClick={() => setEditando('novo')}>Novo telefone</Botao>
      <Janela aberta={editando !== null} aoFechar={() => setEditando(null)} titulo={editando === 'novo' ? 'Novo telefone' : 'Editar telefone'}>
        {editando && <Formulario atual={editando === 'novo' ? null : editando} aoSair={() => setEditando(null)} />}
      </Janela>
    </section>
  );
}

function Formulario({ atual, aoSair }: { atual: ComId<Contato> | null; aoSair: () => void }) {
  const { cidade } = useCidadeAdmin();
  const avisar = useAvisar();
  const [f, setF] = useState<Contato>({
    nome: atual?.nome ?? '',
    telefone: atual?.telefone ?? '',
    sobre: atual?.sobre ?? '',
    categorias: atual?.categorias ?? [],
  });
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const mudar = (m: Partial<Contato>) => setF((x) => ({ ...x, ...m }));
  const gravar = async (gravacao: () => Promise<void>, recado: string) => {
    setErro('');
    setOcupado(true);
    try {
      await gravacao();
      avisar(recado);
      aoSair();
    } catch (x) {
      setErro(mensagemErro(x));
      setOcupado(false);
    }
  };
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const c = { ...f, nome: f.nome.trim(), telefone: f.telefone.trim(), sobre: f.sobre.trim() };
        if (c.nome.length < 2) return setErro('Escreva de quem é o telefone.');
        if (!linkTelefone(c.telefone)) return setErro('Confira o telefone. Escreva com o DDD, como (19) 3682-0000.');
        const ref = atual ? documento<Contato>('cidades', cidade.id, 'contatos', atual.id) : doc(col<Contato>('cidades', cidade.id, 'contatos'));
        void gravar(() => setDoc(ref, c), 'Telefone salvo.');
      }}
    >
      <Campo rotulo="Nome">
        <input value={f.nome} maxLength={60} required placeholder="Ex.: Ouvidoria da prefeitura" onChange={(e) => mudar({ nome: e.target.value })} className={CAMPO} />
      </Campo>
      <Campo rotulo="Telefone">
        <input type="tel" value={f.telefone} maxLength={20} required onChange={(e) => mudar({ telefone: e.target.value.replace(/[^\d() -]/g, '') })} className={`${CAMPO} sm:!w-60`} />
      </Campo>
      <Campo rotulo="Observação (opcional)" ajuda="Horário, WhatsApp ou o que ele atende.">
        <input value={f.sobre} maxLength={120} onChange={(e) => mudar({ sobre: e.target.value })} className={CAMPO} />
      </Campo>
      <fieldset>
        <legend className="mb-1 font-bold">Mostrar nos relatos de</legend>
        {CATEGORIAS_IDS.map((c) => (
          <label key={c} className="flex min-h-10 items-center gap-2">
            <input
              type="checkbox"
              className="size-5 accent-tinta"
              checked={f.categorias.includes(c)}
              onChange={() => mudar({ categorias: CATEGORIAS_IDS.filter((i) => (i === c ? !f.categorias.includes(c) : f.categorias.includes(i))) })}
            />
            {CATEGORIAS[c].nome}
          </label>
        ))}
        <p className="mt-1 text-sm text-tinta-2">Sem nenhuma marcada, o telefone aparece só em Sobre.</p>
      </fieldset>
      {erro && <Recado tom="erro">{erro}</Recado>}
      <div className="flex flex-wrap gap-2">
        <Botao type="submit" tom="principal" ocupado={ocupado}>Salvar telefone</Botao>
        {atual && (
          <Botao tom="perigo" disabled={ocupado} onClick={() => void gravar(() => deleteDoc(documento('cidades', cidade.id, 'contatos', atual.id)), 'Telefone retirado.')}>Retirar</Botao>
        )}
      </div>
    </form>
  );
}
