import { setDoc, updateDoc } from 'firebase/firestore';
import { MAX_AVISOS_HORA } from '@shared/regras';
import { useState } from 'react';
import { CATEGORIAS, CATEGORIAS_IDS } from '@shared/categorias';
import { gerarSlug } from '@shared/texto';
import type { Bairro, Cidade, ComId, PedidoBairro } from '@shared/tipos';
import { procurar } from '@/app/busca';
import { useAvisar } from '@/componentes/Avisador';
import { Botao, CAMPO, Campo, Recado } from '@/componentes/basicos';
import { mensagemErro } from '@/firebase/chamadas';
import { documento } from '@/firebase/dados';
import { useCidadeAdmin } from './Admin';
import { MapaPonto } from './MapaPonto';
import { PedidosBairro, apagarPedido } from './PedidosBairro';
import { Janela, Titulo } from './pecas';

const PRIMEIROS = 20;

export function Bairros() {
  const { cidade, bairros } = useCidadeAdmin();
  const [editando, setEditando] = useState<ComId<Bairro> | 'novo' | null>(null);
  /** Pedido de morador que está sendo cadastrado: some da fila quando o bairro for salvo. */
  const [pedido, setPedido] = useState<ComId<PedidoBairro> | null>(null);
  const abrir = (b: ComId<Bairro> | 'novo' | null, p: ComId<PedidoBairro> | null = null) => {
    setEditando(b);
    setPedido(p);
  };
  const [busca, setBusca] = useState('');
  const [tudo, setTudo] = useState(false);
  const achados = procurar(bairros, busca);
  const visiveis = tudo || busca.trim() ? achados : achados.slice(0, PRIMEIROS);
  return (
    <>
      <Titulo
        sobre="Falta de água e de energia aparecem no centro do bairro. Bairro desligado some das listas, mas os relatos antigos continuam."
        acao={<Botao tom="principal" onClick={() => abrir('novo')}>Novo bairro</Botao>}
      >
        Bairros e ajustes
      </Titulo>
      {/* Se o nome é de um bairro desligado, abre o próprio, para religar */}
      <PedidosBairro cidadeId={cidade.id} aoCadastrar={(p) => abrir(bairros.find((b) => b.id === p.id) ?? 'novo', p)} />
      {bairros.length > PRIMEIROS && (
        <input type="search" aria-label="Procurar bairro" placeholder={`Procurar entre ${bairros.length} bairros`} autoComplete="off" value={busca} onChange={(e) => setBusca(e.target.value)} className={`${CAMPO} mb-3 sm:max-w-sm`} />
      )}
      <ul className="grid gap-x-8 border-t border-linha sm:grid-cols-2">
        {visiveis.map((b) => (
          <li key={b.id} className="border-b border-linha">
            <button type="button" onClick={() => abrir(b)} className="flex w-full items-center justify-between gap-3 px-1 py-2.5 text-left hover:bg-fundo">
              <span className={`font-bold ${b.ativo ? '' : 'text-tinta-3 line-through'}`}>{b.nome}</span>
              <span className="shrink-0 text-sm text-tinta-2">{b.ativo ? (b.tipo === 'rural' ? 'Zona rural' : '') : 'Desligado'}</span>
            </button>
          </li>
        ))}
      </ul>
      {busca.trim() !== '' && !achados.length && <p className="mt-3 text-tinta-2">Nenhum bairro com esse nome.</p>}
      {visiveis.length < achados.length && (
        <Botao className="mt-3 w-full sm:w-auto" onClick={() => setTudo(true)}>Mostrar todos os bairros ({bairros.length})</Botao>
      )}
      <Ajustes key={cidade.id} />
      <Janela aberta={editando !== null} aoFechar={() => abrir(null)} titulo={editando === 'novo' ? 'Novo bairro' : 'Editar bairro'}>
        {editando && <Formulario atual={editando === 'novo' ? null : editando} pedido={pedido} aoSair={() => abrir(null)} />}
      </Janela>
    </>
  );
}

function Formulario({ atual, pedido, aoSair }: { atual: ComId<Bairro> | null; pedido: ComId<PedidoBairro> | null; aoSair: () => void }) {
  const { cidade, bairros } = useCidadeAdmin();
  const avisar = useAvisar();
  const [nome, setNome] = useState(atual?.nome ?? pedido?.nome ?? '');
  const [centro, setCentro] = useState(atual?.centro ?? cidade.centro);
  const [tipo, setTipo] = useState<Bairro['tipo']>(atual?.tipo ?? 'urbano');
  const [ativo, setAtivo] = useState(atual?.ativo ?? true);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setErro('');
        const limpo = nome.trim();
        const id = atual?.id ?? gerarSlug(limpo);
        if (id.length < 2) return setErro('Escreva o nome do bairro.');
        if (!atual && bairros.some((b) => b.id === id)) return setErro('Já existe um bairro com este nome.');
        const ponto = { lat: +centro.lat.toFixed(5), lng: +centro.lng.toFixed(5) };
        setOcupado(true);
        try {
          await setDoc(documento<Bairro>('cidades', cidade.id, 'bairros', id), { nome: limpo, centro: ponto, tipo, ativo });
          // O bairro já está salvo: se isto falhar, o pedido só continua na fila
          if (pedido) await apagarPedido(cidade.id, pedido.id).catch(() => undefined);
          avisar('Bairro salvo.');
          aoSair();
        } catch (x) {
          setErro(mensagemErro(x));
          setOcupado(false);
        }
      }}
    >
      <Campo rotulo="Nome">
        <input value={nome} maxLength={80} required onChange={(e) => setNome(e.target.value)} className={CAMPO} />
      </Campo>
      <div>
        <p className="mb-1 font-bold">Centro do bairro</p>
        <MapaPonto ponto={centro} zoom={atual ? 15 : cidade.zoom} aoMudar={setCentro} />
        <p className="mt-1 text-sm text-tinta-2">Clique no mapa ou arraste o marcador.</p>
      </div>
      <Campo rotulo="Tipo">
        <select value={tipo} onChange={(e) => setTipo(e.target.value as Bairro['tipo'])} className={CAMPO}>
          <option value="urbano">Cidade</option>
          <option value="rural">Zona rural</option>
        </select>
      </Campo>
      {atual && (
        <label className="flex min-h-11 items-center gap-2 font-bold">
          <input type="checkbox" className="size-5 accent-tinta" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
          Aceitar relatos neste bairro
        </label>
      )}
      {erro && <Recado tom="erro">{erro}</Recado>}
      <Botao type="submit" tom="principal" ocupado={ocupado}>Salvar bairro</Botao>
    </form>
  );
}

function Ajustes() {
  const { cidade } = useCidadeAdmin();
  const avisar = useAvisar();
  const [f, setF] = useState<Pick<Cidade, 'categorias' | 'fotosExigemAprovacao' | 'relatosParaAvisar'>>({
    categorias: cidade.categorias,
    fotosExigemAprovacao: cidade.fotosExigemAprovacao,
    relatosParaAvisar: cidade.relatosParaAvisar,
  });
  const [erro, setErro] = useState('');
  return (
    <form
      className="mt-10 max-w-xl space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setErro('');
        if (!f.categorias.length) return setErro('Deixe pelo menos uma categoria ligada.');
        try {
          await updateDoc(documento('cidades', cidade.id), { ...f });
          avisar('Ajustes salvos.');
        } catch (x) {
          setErro(mensagemErro(x));
        }
      }}
    >
      <h2 className="text-xl font-extrabold">Ajustes de {cidade.nome}</h2>
      <fieldset>
        <legend className="mb-1 font-bold">Categorias aceitas</legend>
        {CATEGORIAS_IDS.map((c) => (
          <label key={c} className="flex min-h-10 items-center gap-2">
            <input
              type="checkbox"
              className="size-5 accent-tinta"
              checked={f.categorias.includes(c)}
              onChange={() => setF((x) => ({ ...x, categorias: CATEGORIAS_IDS.filter((i) => (i === c ? !x.categorias.includes(c) : x.categorias.includes(i))) }))}
            />
            {CATEGORIAS[c].nome}
          </label>
        ))}
      </fieldset>
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-0.5 size-5 accent-tinta"
          checked={f.fotosExigemAprovacao}
          onChange={(e) => setF((x) => ({ ...x, fotosExigemAprovacao: e.target.checked }))}
        />
        <span>
          <span className="font-bold">Analisar fotos antes de publicar</span>
          <span className="block text-sm text-tinta-2">Recomendado. Desligado, qualquer foto enviada aparece na hora.</span>
        </span>
      </label>
      <Campo rotulo="Relatos para disparar notificação" ajuda={`Com 2 ou 3, um engano de uma pessoa só não incomoda o bairro todo. Cada bairro recebe no máximo ${MAX_AVISOS_HORA.bairro} avisos por hora em cada categoria; quem segue a cidade toda, ${MAX_AVISOS_HORA.cidade}.`}>
        <input
          type="number"
          min={1}
          max={50}
          value={f.relatosParaAvisar}
          onChange={(e) => setF((x) => ({ ...x, relatosParaAvisar: Math.min(50, Math.max(1, Math.round(Number(e.target.value)) || 1)) }))}
          className={`${CAMPO} !w-28`}
        />
      </Campo>
      {erro && <Recado tom="erro">{erro}</Recado>}
      <Botao type="submit" tom="principal">Salvar ajustes</Botao>
    </form>
  );
}
