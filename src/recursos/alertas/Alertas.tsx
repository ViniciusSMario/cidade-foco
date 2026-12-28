import { useEffect, useState } from 'react';
import { CATEGORIAS, type CategoriaId } from '@shared/categorias';
import type { Bairro, ComId, Inscricao } from '@shared/tipos';
import { procurar } from '@/app/busca';
import { useCidade } from '@/app/CidadeProvedor';
import { useAvisar } from '@/componentes/Avisador';
import { Botao, CAMPO, Recado, Vazio } from '@/componentes/basicos';
import { Losango } from '@/componentes/simbolos';
import { esquecerToken, pedirToken, verificarSuporte, type Suporte } from '@/firebase/avisos';
import { cancelarInscricao, mensagemErro, salvarInscricao } from '@/firebase/chamadas';
import { USAR_EMULADOR } from '@/firebase/conexao';
import { useDocumento } from '@/firebase/dados';
import { useUsuario } from '@/firebase/sessao';
import { ListaOcorrencias } from '../ocorrencias/Lista';
import { BairroQueFalta } from '../registrar/BairroQueFalta';

const MARCAVEL =
  'flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-tinta-3 px-3 py-1.5 leading-tight font-semibold hover:bg-fundo has-checked:border-tinta has-checked:bg-amarelo/25 has-checked:ring-2 has-checked:ring-tinta has-focus-visible:outline-3 has-focus-visible:outline-tinta';

export function Alertas() {
  const { cidade, bairros, abertas } = useCidade();
  const usuario = useUsuario();
  const avisar = useAvisar();
  const { dados: atual } = useDocumento<Inscricao>(usuario ? `cidades/${cidade.id}/inscricoes/${usuario.uid}` : null);
  const [suporte, setSuporte] = useState<Suporte | null>(null);
  const [categorias, setCategorias] = useState<CategoriaId[]>(cidade.categorias);
  const [todos, setTodos] = useState(true);
  const [escolhidos, setEscolhidos] = useState<string[]>([]);
  const [oficiais, setOficiais] = useState(true);
  const [perguntas, setPerguntas] = useState(true);
  const [ocupado, setOcupado] = useState<'salvar' | 'cancelar' | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => void verificarSuporte().then(setSuporte), []);
  useEffect(() => {
    if (!atual) return;
    setCategorias(atual.categorias);
    setTodos(!atual.bairros.length);
    setEscolhidos(atual.bairros);
    setOficiais(atual.comunicados);
    setPerguntas(atual.perguntas !== false);
  }, [atual]);

  const alternar = <T,>(l: T[], v: T) => (l.includes(v) ? l.filter((x) => x !== v) : [...l, v]);

  const salvar = async () => {
    setErro('');
    if (!todos && !escolhidos.length && categorias.length) return setErro('Escolha pelo menos um bairro, ou a cidade inteira.');
    if (!categorias.length && !oficiais && !perguntas) return setErro('Escolha pelo menos um tipo de aviso.');
    setOcupado('salvar');
    try {
      const token = await pedirToken();
      await salvarInscricao({ cidadeId: cidade.id, token, bairros: todos ? [] : escolhidos, categorias, comunicados: oficiais, perguntas });
      avisar('Pronto. Você será avisado neste aparelho.');
    } catch (e) {
      setErro(e instanceof Error && e.constructor === Error ? e.message : mensagemErro(e));
    } finally {
      setOcupado(null);
    }
  };
  const cancelar = async () => {
    setErro('');
    setOcupado('cancelar');
    try {
      await cancelarInscricao({ cidadeId: cidade.id });
      await esquecerToken();
      avisar('Avisos desligados neste aparelho.');
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setOcupado(null);
    }
  };

  const acompanhadas = atual
    ? abertas.filter((o) => atual.categorias.includes(o.categoria) && (!atual.bairros.length || atual.bairros.includes(o.bairroId)))
    : [];

  return (
    <>
      <h1 className="text-2xl leading-tight font-extrabold">Avisos no seu aparelho</h1>
      <p className="mt-1 text-tinta-2">Receba uma notificação quando surgir um problema onde você acompanha, e quando ele for resolvido.</p>

      {suporte === 'instalar' && (
        <div className="mt-4"><Recado>No iPhone, primeiro instale: toque em Compartilhar e depois em “Adicionar à Tela de Início”. Abra por lá e volte aqui.</Recado></div>
      )}
      {suporte === 'nao' && <div className="mt-4"><Recado>Este navegador não recebe notificações. Tente pelo Chrome, Edge ou Firefox.</Recado></div>}
      {suporte === 'sem-configuracao' && <div className="mt-4"><Recado>As notificações ainda não foram ativadas neste site.</Recado></div>}

      {(suporte === 'ok' || atual) && (
        <>
          <fieldset className="mt-6">
            <legend className="mb-2 font-bold">Sobre o quê?</legend>
            <div className="grid grid-cols-2 gap-2">
              {cidade.categorias.map((c, i, l) => (
                <label key={c} className={`${MARCAVEL} ${l.length % 2 === 1 && i === l.length - 1 ? 'col-span-2' : ''}`}>
                  <input type="checkbox" className="sr-only" checked={categorias.includes(c)} onChange={() => setCategorias((l) => alternar(l, c))} />
                  <Losango categoria={c} tamanho={30} /> {CATEGORIAS[c].nome}
                </label>
              ))}
              <label className={`${MARCAVEL} col-span-2`}>
                <input type="checkbox" className="sr-only" checked={oficiais} onChange={(e) => setOficiais(e.target.checked)} />
                <span className="rounded-sm bg-oficial px-1.5 pt-1 pb-0.5 text-xs leading-none font-extrabold text-white">Oficial</span>
                Comunicados oficiais da cidade
              </label>
              <label className={`${MARCAVEL} col-span-2`}>
                <input type="checkbox" className="sr-only" checked={perguntas} onChange={(e) => setPerguntas(e.target.checked)} />
                <span className="grid size-[30px] shrink-0 place-items-center rounded-full bg-tinta pt-0.5 text-lg leading-none font-black text-white" aria-hidden="true">?</span>
                Perguntar se o que eu relatei já acabou
              </label>
            </div>
          </fieldset>

          <fieldset className="mt-6">
            <legend className="mb-2 font-bold">Em quais bairros?</legend>
            <label className={MARCAVEL}>
              <input type="checkbox" className="sr-only" checked={todos} onChange={(e) => setTodos(e.target.checked)} />
              A cidade inteira
            </label>
            {!todos && <EscolhaBairros bairros={bairros} escolhidos={escolhidos} aoAlternar={(id) => setEscolhidos((l) => alternar(l, id))} />}
          </fieldset>

          {erro && <div className="mt-4"><Recado tom="erro">{erro}</Recado></div>}
          <div className="mt-5 flex flex-wrap gap-2">
            {suporte === 'ok' && (
              <Botao tom="principal" className="flex-1" onClick={salvar} ocupado={ocupado === 'salvar'} disabled={ocupado !== null}>
                {atual ? 'Salvar mudanças' : 'Ativar avisos'}
              </Botao>
            )}
            {atual && (
              <Botao onClick={cancelar} ocupado={ocupado === 'cancelar'} disabled={ocupado !== null}>Desligar</Botao>
            )}
          </div>
          {USAR_EMULADOR && (
            <p className="mt-3 text-sm text-tinta-2">Ambiente de teste: a inscrição é gravada, mas nenhuma notificação sai de verdade.</p>
          )}
        </>
      )}

      {atual && atual.categorias.length > 0 && (
        <section className="mt-8">
          <h2 className="text-lg font-extrabold">Aberto agora no que você acompanha</h2>
          {acompanhadas.length ? (
            <ListaOcorrencias itens={acompanhadas.slice(0, 20)} />
          ) : (
            <div className="mt-2"><Vazio titulo="Tudo tranquilo">Nenhum problema aberto nos bairros e assuntos que você escolheu.</Vazio></div>
          )}
        </section>
      )}
    </>
  );
}

const PRIMEIROS = 8;

/** Uma cidade pode ter dezenas de bairros: os marcados vêm antes, o resto se acha pelo nome. */
function EscolhaBairros(p: { bairros: ComId<Bairro>[]; escolhidos: string[]; aoAlternar: (id: string) => void }) {
  const [texto, setTexto] = useState('');
  const [tudo, setTudo] = useState(false);
  const marcados = p.bairros.filter((b) => p.escolhidos.includes(b.id));
  const livres = procurar(p.bairros.filter((b) => !p.escolhidos.includes(b.id)), texto);
  const visiveis = tudo || texto.trim() ? livres : livres.slice(0, PRIMEIROS);
  const opcao = (b: ComId<Bairro>, marcado: boolean) => (
    <label key={b.id} className={MARCAVEL}>
      <input type="checkbox" className="sr-only" checked={marcado} onChange={() => p.aoAlternar(b.id)} />
      {b.nome}
    </label>
  );
  return (
    <div className="surgir mt-3">
      {marcados.length > 0 && <div className="mb-3 flex flex-wrap gap-2">{marcados.map((b) => opcao(b, true))}</div>}
      {p.bairros.length > PRIMEIROS && (
        <input
          type="search"
          aria-label="Procurar bairro"
          placeholder="Procurar bairro"
          autoComplete="off"
          enterKeyHint="search"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          className={`${CAMPO} mb-2`}
        />
      )}
      <div className="flex flex-wrap gap-2">{visiveis.map((b) => opcao(b, false))}</div>
      <p aria-live="polite" className="mt-2 text-tinta-2">{texto.trim() && !livres.length ? 'Nenhum bairro com esse nome.' : ''}</p>
      {texto.trim() && !livres.length && (
        <BairroQueFalta nomeInicial={texto} aoEscolher={(id) => { if (!p.escolhidos.includes(id)) p.aoAlternar(id); setTexto(''); }} />
      )}
      {visiveis.length < livres.length && (
        <Botao className="w-full" onClick={() => setTudo(true)}>Mostrar todos os bairros ({p.bairros.length})</Botao>
      )}
    </div>
  );
}
