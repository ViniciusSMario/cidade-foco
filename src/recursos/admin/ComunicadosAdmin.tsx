import { Timestamp, addDoc, deleteDoc, limit, orderBy, query, updateDoc } from 'firebase/firestore';
import { useState, type FormEvent } from 'react';
import { CATEGORIAS, type CategoriaId } from '@shared/categorias';
import { ROTULO_ORGAO, TIPOS_ORGAO, type ComId, type Comunicado, type TipoOrgao } from '@shared/tipos';
import { plural } from '@shared/texto';
import { procurar } from '@/app/busca';
import { diaHora, useAgora } from '@/app/tempo';
import { useAvisar } from '@/componentes/Avisador';
import { Botao, CAMPO, Campo, Espera, Recado, Vazio } from '@/componentes/basicos';
import { mensagemErro } from '@/firebase/chamadas';
import { col, documento, useConsulta } from '@/firebase/dados';
import { useAdmin, useCidadeAdmin } from './Admin';
import { Janela, Titulo } from './pecas';

export function ComunicadosAdmin() {
  const { cidade } = useCidadeAdmin();
  const agora = useAgora();
  const { dados, carregando } = useConsulta<Comunicado>(`admin/${cidade.id}/comunicados`, () =>
    query(col<Comunicado>('cidades', cidade.id, 'comunicados'), orderBy('criadoEm', 'desc'), limit(100)),
  );
  const [editando, setEditando] = useState<ComId<Comunicado> | 'novo' | null>(null);
  const situacao = (c: Comunicado) =>
    !c.publicado ? 'Rascunho' : c.fimEm && c.fimEm.toMillis() < agora ? 'Vencido' : 'No ar';
  return (
    <>
      <Titulo
        sobre="Publique só o que veio de uma fonte oficial, e inclua o link quando houver. Aparece com a placa azul, separado dos relatos."
        acao={<Botao tom="principal" onClick={() => setEditando('novo')}>Novo comunicado</Botao>}
      >
        Comunicados oficiais
      </Titulo>
      {carregando ? (
        <Espera />
      ) : dados.length ? (
        <ul className="divide-y divide-linha border-y border-linha">
          {dados.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => setEditando(c)} className="flex w-full items-center gap-3 px-1 py-3 text-left hover:bg-fundo">
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{c.titulo}</span>
                  <span className="block text-sm text-tinta-2">{c.orgaoNome}, {diaHora(c.inicioEm)}{c.fimEm && ` até ${diaHora(c.fimEm)}`}</span>
                </span>
                <span className={`shrink-0 rounded px-1.5 pt-1 pb-0.5 text-[0.8125rem] leading-none font-bold ${situacao(c) === 'No ar' ? 'bg-oficial text-white' : 'bg-fundo text-tinta-2'}`}>
                  {situacao(c)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <Vazio titulo="Nenhum comunicado ainda">Manutenção programada, falta de água avisada pela companhia, mutirão contra a dengue: publique aqui.</Vazio>
      )}
      <Janela aberta={editando !== null} aoFechar={() => setEditando(null)} titulo={editando === 'novo' ? 'Novo comunicado' : 'Editar comunicado'}>
        {editando && <Formulario atual={editando === 'novo' ? null : editando} aoSair={() => setEditando(null)} />}
      </Janela>
    </>
  );
}

/** Datas dos campos valem no fuso do aparelho de quem publica. */
const paraCampo = (ms: number) => new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

function Formulario({ atual, aoSair }: { atual: ComId<Comunicado> | null; aoSair: () => void }) {
  const { cidade, bairros } = useCidadeAdmin();
  const { usuario } = useAdmin();
  const avisar = useAvisar();
  const [f, setF] = useState({
    titulo: atual?.titulo ?? '',
    texto: atual?.texto ?? '',
    orgaoNome: atual?.orgaoNome ?? '',
    orgaoTipo: atual?.orgaoTipo ?? ('concessionaria' as TipoOrgao),
    categoria: atual?.categoria ?? ('' as CategoriaId | ''),
    link: atual?.link ?? '',
    inicio: paraCampo(atual?.inicioEm.toMillis() ?? Date.now()),
    fim: atual?.fimEm ? paraCampo(atual.fimEm.toMillis()) : '',
    bairros: atual?.bairros ?? ([] as string[]),
  });
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [apagar, setApagar] = useState(false);
  const [busca, setBusca] = useState('');
  const mudar = (m: Partial<typeof f>) => setF((x) => ({ ...x, ...m }));

  const salvar = async (publicado: boolean) => {
    setErro('');
    if (f.titulo.trim().length < 5) return setErro('Escreva um título com pelo menos 5 letras.');
    if (f.texto.trim().length < 10) return setErro('Escreva o texto do comunicado.');
    if (f.orgaoNome.trim().length < 2) return setErro('Informe qual órgão fez o comunicado.');
    if (f.link && !/^https:\/\/.{4,}/.test(f.link.trim())) return setErro('O link precisa começar com https://');
    if (!f.inicio) return setErro('Informe a data de início.');
    if (f.fim && new Date(f.fim) <= new Date(f.inicio)) return setErro('O fim precisa ser depois do início.');
    const dados: Comunicado = {
      titulo: f.titulo.trim(),
      texto: f.texto.trim(),
      orgaoNome: f.orgaoNome.trim(),
      orgaoTipo: f.orgaoTipo,
      categoria: f.categoria || null,
      bairros: f.bairros,
      link: f.link.trim(),
      publicado,
      inicioEm: Timestamp.fromDate(new Date(f.inicio)),
      fimEm: f.fim ? Timestamp.fromDate(new Date(f.fim)) : null,
      criadoPor: atual?.criadoPor ?? usuario.uid,
      criadoEm: atual?.criadoEm ?? Timestamp.now(),
    };
    setOcupado(true);
    try {
      if (atual) await updateDoc(documento('cidades', cidade.id, 'comunicados', atual.id), { ...dados });
      else await addDoc(col<Comunicado>('cidades', cidade.id, 'comunicados'), dados);
      avisar(publicado ? 'Comunicado no ar.' : 'Rascunho salvo.');
      aoSair();
    } catch (e) {
      setErro(mensagemErro(e));
      setOcupado(false);
    }
  };

  return (
    <form className="space-y-4" onSubmit={(e: FormEvent) => { e.preventDefault(); void salvar(true); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo rotulo="Órgão">
          <input value={f.orgaoNome} maxLength={80} onChange={(e) => mudar({ orgaoNome: e.target.value })} placeholder="Nome de quem avisa" className={CAMPO} />
        </Campo>
        <Campo rotulo="Tipo">
          <select value={f.orgaoTipo} onChange={(e) => mudar({ orgaoTipo: e.target.value as TipoOrgao })} className={CAMPO}>
            {TIPOS_ORGAO.map((t) => <option key={t} value={t}>{ROTULO_ORGAO[t]}</option>)}
          </select>
        </Campo>
      </div>
      <Campo rotulo="Título">
        <input value={f.titulo} maxLength={120} onChange={(e) => mudar({ titulo: e.target.value })} className={CAMPO} />
      </Campo>
      <Campo rotulo="Texto">
        <textarea rows={5} value={f.texto} maxLength={2000} onChange={(e) => mudar({ texto: e.target.value })} className={CAMPO} />
      </Campo>
      <Campo rotulo="Link da fonte oficial" ajuda="Recomendado: quem lê consegue conferir.">
        <input type="url" value={f.link} maxLength={500} onChange={(e) => mudar({ link: e.target.value })} placeholder="https://" className={CAMPO} />
      </Campo>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo rotulo="Começa">
          <input type="datetime-local" value={f.inicio} onChange={(e) => mudar({ inicio: e.target.value })} className={CAMPO} />
        </Campo>
        <Campo rotulo="Termina (opcional)" ajuda="Depois disso sai do ar sozinho.">
          <input type="datetime-local" value={f.fim} onChange={(e) => mudar({ fim: e.target.value })} className={CAMPO} />
        </Campo>
      </div>
      <Campo rotulo="Assunto">
        <select value={f.categoria} onChange={(e) => mudar({ categoria: e.target.value as CategoriaId | '' })} className={CAMPO}>
          <option value="">Geral</option>
          {cidade.categorias.map((c) => <option key={c} value={c}>{CATEGORIAS[c].nome}</option>)}
        </select>
      </Campo>
      <fieldset>
        <legend className="mb-1 font-bold">Bairros <span className="font-medium text-tinta-2">(nenhum marcado = cidade inteira)</span></legend>
        <input type="search" aria-label="Procurar bairro" placeholder="Procurar bairro" autoComplete="off" value={busca} onChange={(e) => setBusca(e.target.value)} className={`${CAMPO} mb-2`} />
        {f.bairros.length > 0 && (
          <p className="mb-2 text-sm">
            <strong>{plural(f.bairros.length, 'marcado', 'marcados')}:</strong> {bairros.filter((b) => f.bairros.includes(b.id)).map((b) => b.nome).join(', ')}
          </p>
        )}
        <div className="grid max-h-44 grid-cols-1 gap-x-4 overflow-y-auto rounded-lg border border-linha p-3 sm:grid-cols-2">
          {procurar(bairros.filter((b) => b.ativo || f.bairros.includes(b.id)), busca).map((b) => (
            <label key={b.id} className="flex min-h-11 items-center gap-2 sm:min-h-9">
              <input
                type="checkbox"
                className="size-4 accent-tinta"
                checked={f.bairros.includes(b.id)}
                onChange={() => mudar({ bairros: f.bairros.includes(b.id) ? f.bairros.filter((x) => x !== b.id) : [...f.bairros, b.id] })}
              />
              {b.nome}
            </label>
          ))}
        </div>
      </fieldset>
      {erro && <Recado tom="erro">{erro}</Recado>}
      {!atual?.publicado && <p className="text-sm text-tinta-2">Ao publicar, quem acompanha os comunicados oficiais recebe uma notificação.</p>}
      <div className="flex flex-wrap gap-2">
        <Botao type="submit" tom="principal" ocupado={ocupado}>{atual?.publicado ? 'Salvar' : 'Publicar'}</Botao>
        <Botao disabled={ocupado} onClick={() => salvar(false)}>{atual?.publicado ? 'Tirar do ar' : 'Salvar rascunho'}</Botao>
        {atual && !apagar && <Botao tom="discreto" className="ml-auto text-perigo" onClick={() => setApagar(true)}>Excluir</Botao>}
        {atual && apagar && (
          <Botao
            tom="perigo"
            className="ml-auto"
            onClick={async () => {
              try {
                await deleteDoc(documento('cidades', cidade.id, 'comunicados', atual.id));
                avisar('Comunicado excluído.');
                aoSair();
              } catch (e) {
                setErro(mensagemErro(e));
              }
            }}
          >
            Confirmar exclusão
          </Botao>
        )}
      </div>
    </form>
  );
}
