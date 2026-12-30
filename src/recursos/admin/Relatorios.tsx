import { ChevronLeft, ChevronRight, FileText, Image, Share, Sheet } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { CATEGORIAS } from '@shared/categorias';
import { diaBrasilia } from '@shared/regras';
import {
  PERIODOS, contar, contarPorBairro, contarPorCategoria, limitesDoPeriodo, noDia, nomeDoArquivo, nomeDoPeriodo, periodoAnterior, periodoDe, periodoSeguinte,
  situacao, type Conta, type Relatorio, type TipoPeriodo,
} from '@shared/relatorio';
import { plural, tituloOcorrencia } from '@shared/texto';
import type { ComId, Ocorrencia } from '@shared/tipos';
import { useAgora } from '@/app/tempo';
import { useAvisar } from '@/componentes/Avisador';
import { Botao, Espera, Recado, Vazio } from '@/componentes/basicos';
import { Losango } from '@/componentes/simbolos';
import { buscarArquivo, entregar } from '@/servidor/arquivo';
import { useBusca } from '@/servidor/dados';
import { mensagemErro } from '@/servidor/pedir';
import { useCidadeAdmin } from './Admin';
import { Dado, GRADE_DADOS } from './graficos';
import { ImagemDoBalanco } from './ImagemDoBalanco';
import { Titulo } from './pecas';

const porcento = (n: number, t: number) => (t ? `${Math.round((n / t) * 100)}%` : '0%');

export function Relatorios() {
  const { cidade } = useCidadeAdmin();
  const agora = useAgora();
  const hoje = diaBrasilia(agora);
  const [periodo, setPeriodo] = useState(() => periodoDe('semana', hoje));
  const consulta = `tipo=${periodo.tipo}&dia=${periodo.de}`;
  const { dados: r, carregando, erro, semConexao } = useBusca<Relatorio>(`/api/painel/${cidade.id}/relatorio?${consulta}`, 60_000);
  const { inicio, fim } = limitesDoPeriodo(periodo);
  const corre = agora >= inicio && agora < fim;
  // Trocar de semana para mês mostra o mês em que se estava, e não o atual
  const trocar = (tipo: TipoPeriodo) => setPeriodo((p) => periodoDe(tipo, hoje >= p.de && hoje <= p.ate ? hoje : p.de));

  return (
    <>
      <Titulo sobre="Tudo o que os moradores registraram em um período, resolvido ou não, para fazer o balanço e enviar à prefeitura.">Relatórios</Titulo>
      <div className="flex rounded-lg bg-fundo p-1 sm:inline-flex" role="group" aria-label="Tamanho do período">
        {(Object.keys(PERIODOS) as TipoPeriodo[]).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={periodo.tipo === t}
            onClick={() => trocar(t)}
            className={`min-h-11 flex-1 rounded-md px-4 pt-0.5 font-bold ${periodo.tipo === t ? 'bg-tinta text-white' : 'text-tinta-2 hover:text-tinta'}`}
          >
            {PERIODOS[t]}
          </button>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-1 sm:max-w-lg">
        <Botao aria-label="Período anterior" className="px-2.5!" onClick={() => setPeriodo(periodoAnterior)}><ChevronLeft className="size-6" aria-hidden="true" /></Botao>
        <p className="flex min-h-12 flex-1 flex-col items-center justify-center text-center leading-tight" aria-live="polite">
          <strong className="text-lg leading-tight first-letter:uppercase">{nomeDoPeriodo(periodo)}</strong>
          {corre && <span className="text-sm text-tinta-2">ainda não terminou</span>}
        </p>
        <Botao aria-label="Próximo período" className="px-2.5!" disabled={agora < fim} onClick={() => setPeriodo(periodoSeguinte)}><ChevronRight className="size-6" aria-hidden="true" /></Botao>
      </div>

      {erro || semConexao ? (
        <div className="mt-5"><Recado tom="erro">Não foi possível montar o relatório. Confira a internet.</Recado></div>
      ) : carregando || !r ? (
        <Espera texto="Montando o relatório" />
      ) : !r.novas.length && !r.anteriores.length ? (
        <div className="mt-5"><Vazio titulo="Nada neste período">Nenhuma ocorrência foi registrada nem estava aberta nestes dias.</Vazio></div>
      ) : (
        <>
          <Arquivos key={`${periodo.tipo}${periodo.de}`} r={r} consulta={consulta} nome={(final) => nomeDoArquivo(cidade.id, periodo, final)} />
          <Balanco r={r} />
        </>
      )}
    </>
  );
}

type Final = 'pdf' | 'xlsx';
function Arquivos({ r, consulta, nome }: { r: Relatorio; consulta: string; nome: (f: Final) => string }) {
  const { cidade } = useCidadeAdmin();
  const avisar = useAvisar();
  const [comFotos, setComFotos] = useState(true);
  const [vendoImagem, setVendoImagem] = useState(false);
  const [fazendo, setFazendo] = useState<Final | null>(null);
  const [pronto, setPronto] = useState<File | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => setPronto(null), [comFotos]);

  const dar = async (arquivo: File) => {
    const como = await entregar(arquivo);
    setPronto(como === 'toque' ? arquivo : null);
    if (como === 'salvo') avisar('Arquivo salvo nos downloads.');
  };
  const tentar = async (f: () => Promise<void>) => {
    setErro('');
    try {
      await f();
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setFazendo(null);
    }
  };
  const fazer = (final: Final) => {
    setFazendo(final);
    setPronto(null);
    void tentar(async () => dar(await buscarArquivo(`/api/painel/${cidade.id}/relatorio.${final}?${consulta}&fotos=${comFotos ? 1 : 0}`, nome(final))));
  };
  return (
    <section className="mt-5 rounded-lg bg-fundo p-4" aria-label="Arquivos para enviar">
      <div className="flex flex-wrap gap-2">
        <Botao tom="principal" className="flex-1 sm:flex-none" ocupado={fazendo === 'pdf'} disabled={fazendo !== null} onClick={() => fazer('pdf')}>
          {fazendo !== 'pdf' && <FileText className="size-5" aria-hidden="true" />} {fazendo === 'pdf' ? 'Gerando' : 'Gerar PDF'}
        </Botao>
        <Botao className="flex-1 sm:flex-none" ocupado={fazendo === 'xlsx'} disabled={fazendo !== null} onClick={() => fazer('xlsx')}>
          {fazendo !== 'xlsx' && <Sheet className="size-5" aria-hidden="true" />} {fazendo === 'xlsx' ? 'Gerando' : 'Planilha'}
        </Botao>
      </div>
      <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-2 sm:w-fit">
        <input type="checkbox" className="size-5 shrink-0 accent-tinta" checked={comFotos} onChange={(e) => setComFotos(e.target.checked)} />
        <span className="pt-0.5 font-semibold">Colocar as fotos no PDF</span>
      </label>
      {pronto && (
        <div className="mt-2 rounded-lg bg-white p-3 ring-2 ring-tinta ring-inset" role="status">
          <p className="font-bold">O arquivo está pronto.</p>
          <Botao tom="escuro" className="mt-2 w-full" onClick={() => void tentar(() => dar(pronto))}>
            <Share className="size-5" aria-hidden="true" /> Enviar ou salvar
          </Botao>
        </div>
      )}
      {erro && <div className="mt-2"><Recado tom="erro">{erro}</Recado></div>}
      <Botao className="mt-1 w-full sm:w-auto" aria-expanded={vendoImagem} onClick={() => setVendoImagem((v) => !v)}>
        <Image className="size-5" aria-hidden="true" /> {vendoImagem ? 'Fechar a imagem' : 'Imagem para postar'}
      </Botao>
      {vendoImagem && <ImagemDoBalanco r={r} consulta={consulta} />}
    </section>
  );
}

function Balanco({ r }: { r: Relatorio }) {
  const { cidade } = useCidadeAdmin();
  const novas = contar(r.novas);
  const antes = contar(r.anteriores);
  const moradores = r.novas.reduce((s, o) => s + o.relatos, 0);
  return (
    <div className="mt-7 space-y-9">
      {r.cortado && <Recado>Há mais ocorrências do que um relatório comporta. As mais antigas ficaram de fora.</Recado>}
      <dl className={GRADE_DADOS}>
        <Dado nome="Registradas" valor={novas.total.toLocaleString('pt-BR')} nota={plural(moradores, 'relato de morador', 'relatos de moradores')} />
        <Dado nome="Resolvidas" valor={novas.resolvidas.toLocaleString('pt-BR')} nota={`${porcento(novas.resolvidas, novas.total)} das registradas`} />
        <Dado nome="Em aberto" valor={novas.abertas.toLocaleString('pt-BR')} nota={`${porcento(novas.abertas, novas.total)} das registradas`} />
        <Dado nome="Abertas desde antes" valor={antes.abertas.toLocaleString('pt-BR')} nota="de outros períodos" />
      </dl>
      {r.novas.length > 0 && (
        <>
          <Tabela
            titulo="Por assunto"
            primeira="Assunto"
            linhas={contarPorCategoria(r.novas, cidade.categorias).map((l) => ({ ...l, nome: CATEGORIAS[l.categoria].nome, marca: <Losango categoria={l.categoria} tamanho={28} /> }))}
          />
          <Tabela titulo="Por bairro" primeira="Bairro" linhas={contarPorBairro(r.novas).map((l) => ({ ...l, nome: l.bairro }))} />
        </>
      )}
      <Lista titulo="Registradas no período" itens={r.novas} vazio="Nenhuma ocorrência foi registrada neste período." />
      {r.anteriores.length > 0 && <Lista titulo="Vindas de períodos anteriores" sobre="Já estavam abertas quando este período começou." itens={r.anteriores} />}
      <p className="text-sm text-tinta-2">As ocorrências ocultas pela moderação ficam fora do relatório.</p>
    </div>
  );
}

function Tabela(p: { titulo: string; primeira: string; linhas: ({ nome: string; marca?: ReactNode } & Conta)[] }) {
  return (
    <section>
      <h2 className="text-lg font-extrabold">{p.titulo}</h2>
      <table className="mt-2 w-full text-left tabular-nums [&_td]:py-2 [&_td]:pl-3 [&_th]:py-2 [&_th+th]:pl-3">
        <thead className="border-b-2 border-tinta text-sm">
          <tr>
            <th scope="col">{p.primeira}</th>
            <th scope="col" className="text-right">Registradas</th>
            <th scope="col" className="text-right">Resolvidas</th>
            <th scope="col" className="hidden text-right sm:table-cell">Em aberto</th>
            <th scope="col" className="hidden text-right sm:table-cell">Sem confirmação</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-linha">
          {p.linhas.map((l) => (
            <tr key={l.nome}>
              <th scope="row" className="font-bold">
                <span className="flex items-center gap-2">
                  {l.marca}
                  <span>
                    {l.nome}
                    {/* No celular, o resto da linha vem aqui embaixo em vez de rolar para o lado */}
                    <span className="block text-sm font-medium text-tinta-2 sm:hidden">
                      {plural(l.abertas, 'em aberto', 'em aberto')}{l.encerradas > 0 && `, ${l.encerradas} sem confirmação`}
                    </span>
                  </span>
                </span>
              </th>
              <td className="text-right">{l.total}</td>
              <td className="text-right">{l.resolvidas}</td>
              <td className="hidden text-right sm:table-cell">{l.abertas}</td>
              <td className="hidden text-right sm:table-cell">{l.encerradas}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const POR_VEZ = 20;
function Lista({ titulo, sobre, itens, vazio }: { titulo: string; sobre?: string; itens: ComId<Ocorrencia>[]; vazio?: string }) {
  const agora = useAgora();
  const [mostrar, setMostrar] = useState(POR_VEZ);
  return (
    <section>
      <h2 className="text-lg font-extrabold">{titulo} ({itens.length.toLocaleString('pt-BR')})</h2>
      {sobre && <p className="text-tinta-2">{sobre}</p>}
      {!itens.length && <p className="text-tinta-2">{vazio}</p>}
      <ul className="mt-2 divide-y divide-linha">
        {itens.slice(0, mostrar).map((o) => (
          <li key={o.id}>
            <Link to={`/admin/${o.cidadeId}?ocorrencia=${o.id}`} className="flex items-center gap-3 rounded-lg px-1 py-3 hover:bg-fundo">
              <Losango categoria={o.categoria} resolvido={o.status === 'resolvida'} />
              <span className="min-w-0 flex-1">
                <span className="block leading-tight font-bold">{tituloOcorrencia(o)}, {o.bairroNome}</span>
                <span className="block text-sm leading-snug text-tinta-2">
                  {noDia(o.criadaEm)}, {plural(o.relatos, 'relato', 'relatos')}. {situacao(o, agora)}.
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {itens.length > mostrar && (
        <Botao className="mt-2 w-full" onClick={() => setMostrar((n) => n + POR_VEZ * 3)}>Mostrar mais ({itens.length - mostrar})</Botao>
      )}
    </section>
  );
}
