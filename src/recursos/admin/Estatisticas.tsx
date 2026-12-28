import { Timestamp, limit, orderBy, query, where } from 'firebase/firestore';
import { useMemo, useState } from 'react';
import { CATEGORIAS } from '@shared/categorias';
import { plural } from '@shared/texto';
import { STATUS_ATIVOS, type ComId, type Ocorrencia } from '@shared/tipos';
import { CAMPO, Espera, Recado, Vazio } from '@/componentes/basicos';
import { Losango } from '@/componentes/simbolos';
import { col, useConsulta } from '@/firebase/dados';
import { useCidadeAdmin } from './Admin';
import { Barras, Dado, GRADE_DADOS, dividir, inicioDoPeriodo } from './graficos';
import { Titulo } from './pecas';
import { Visitas } from './Visitas';

const MAXIMO = 3000;

const mediana = (l: number[]) => {
  if (!l.length) return null;
  const o = [...l].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
};
const duracao = (ms: number | null) => {
  if (ms === null) return 'sem dados';
  const h = ms / 3_600_000;
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  return h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} dias`;
};
const porcento = (n: number, t: number) => (t ? `${Math.round((n / t) * 100)}%` : '0%');

function resumir(itens: ComId<Ocorrencia>[]) {
  const resolvidas = itens.filter((o) => o.status === 'resolvida' && o.resolvidaEm);
  return {
    total: itens.length,
    relatos: itens.reduce((s, o) => s + o.relatos, 0),
    abertas: itens.filter((o) => STATUS_ATIVOS.includes(o.status)).length,
    resolvidas: resolvidas.length,
    tempo: mediana(resolvidas.map((o) => o.resolvidaEm!.toMillis() - o.criadaEm.toMillis())),
  };
}

export function Estatisticas() {
  const { cidade } = useCidadeAdmin();
  const [dias, setDias] = useState(90);
  const inicio = useMemo(() => inicioDoPeriodo(dias), [dias]);
  const { dados, carregando, erro } = useConsulta<Ocorrencia>(`admin/${cidade.id}/estatisticas/${dias}`, () =>
    query(
      col<Ocorrencia>('cidades', cidade.id, 'ocorrencias'),
      where('criadaEm', '>=', Timestamp.fromMillis(inicio)),
      orderBy('criadaEm', 'desc'),
      limit(MAXIMO),
    ),
  );
  // O que a moderação ocultou não entra na conta
  const itens = useMemo(() => dados.filter((o) => o.visivel), [dados]);
  const geral = resumir(itens);
  const porBairro = useMemo(() => {
    const m = new Map<string, ComId<Ocorrencia>[]>();
    itens.forEach((o) => m.set(o.bairroId, [...(m.get(o.bairroId) ?? []), o]));
    return [...m.values()].map((l) => ({ nome: l[0].bairroNome, ...resumir(l) })).sort((a, b) => b.relatos - a.relatos);
  }, [itens]);

  return (
    <>
      <Titulo
        sobre="O quanto o site é usado e o que os moradores relatam no período."
        acao={
          <select aria-label="Período" value={dias} onChange={(e) => setDias(Number(e.target.value))} className={`${CAMPO} !w-auto font-bold`}>
            <option value={30}>Últimos 30 dias</option>
            <option value={90}>Últimos 90 dias</option>
            <option value={365}>Último ano</option>
          </select>
        }
      >
        Estatísticas
      </Titulo>
      <div className="mb-10">
        <Visitas cidadeId={cidade.id} inicio={inicio} dias={dias} />
      </div>
      <h2 className="text-xl font-extrabold">Ocorrências</h2>
      <p className="mb-4 text-tinta-2">Criadas no período. As ocultas pela moderação ficam de fora.</p>
      {erro ? (
        <Recado tom="erro">Não foi possível carregar as estatísticas.</Recado>
      ) : carregando ? (
        <Espera />
      ) : !itens.length ? (
        <Vazio titulo="Sem ocorrências neste período" />
      ) : (
        <div className="space-y-10">
          {dados.length === MAXIMO && <Recado>Há mais de {MAXIMO.toLocaleString('pt-BR')} ocorrências no período. A conta usa as mais recentes.</Recado>}
          <dl className={GRADE_DADOS}>
            <Dado nome="Ocorrências" valor={geral.total.toLocaleString('pt-BR')} nota={plural(geral.relatos, 'relato de morador', 'relatos de moradores')} />
            <Dado nome="Ainda abertas" valor={geral.abertas.toLocaleString('pt-BR')} nota={`${porcento(geral.abertas, geral.total)} do total`} />
            <Dado nome="Resolvidas" valor={geral.resolvidas.toLocaleString('pt-BR')} nota={`${porcento(geral.resolvidas, geral.total)} do total`} />
            <Dado nome="Tempo até resolver" valor={duracao(geral.tempo)} nota="metade resolve antes disso" />
          </dl>

          <Semanas itens={itens} inicio={inicio} dias={dias} />

          <Tabela
            titulo="Por categoria"
            primeira="Categoria"
            linhas={cidade.categorias.map((c) => ({
              nome: CATEGORIAS[c].nome,
              marca: <Losango categoria={c} tamanho={28} />,
              ...resumir(itens.filter((o) => o.categoria === c)),
            }))}
          />
          <Tabela titulo="Por bairro" primeira="Bairro" linhas={porBairro} />
        </div>
      )}
    </>
  );
}

function Semanas(p: { itens: ComId<Ocorrencia>[]; inicio: number; dias: number }) {
  const passo = p.dias > 180 ? 28 : 7;
  const { inicios, faixaDe } = dividir(p.inicio, p.dias, passo);
  const faixas = inicios.map((de) => ({ de, total: 0 }));
  p.itens.forEach((o) => faixas[faixaDe(o.criadaEm.toMillis())].total++);
  return (
    <Barras
      titulo={`Ocorrências novas a cada ${passo === 7 ? 'semana' : 'quatro semanas'}`}
      passo={passo}
      faixas={faixas.map((f) => ({ ...f, legenda: plural(f.total, 'ocorrência', 'ocorrências') }))}
    />
  );
}

function Tabela(p: {
  titulo: string;
  primeira: string;
  linhas: ({ nome: string; marca?: React.ReactNode } & ReturnType<typeof resumir>)[];
}) {
  return (
    <section>
      <h3 className="text-lg font-extrabold">{p.titulo}</h3>
      <div className="mt-2">
        <table className="w-full text-left tabular-nums [&_td]:py-2 [&_th]:py-2 [&_td:not(:last-child)]:pr-3 [&_th:not(:last-child)]:pr-3">
          <thead className="border-b-2 border-tinta text-sm">
            <tr>
              <th scope="col">{p.primeira}</th>
              <th scope="col" className="text-right">Ocorrências</th>
              <th scope="col" className="text-right">Relatos</th>
              <th scope="col" className="hidden text-right sm:table-cell">Abertas</th>
              <th scope="col" className="hidden text-right sm:table-cell">Resolvidas</th>
              <th scope="col" className="hidden text-right sm:table-cell">Tempo até resolver</th>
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
                        {plural(l.abertas, 'aberta', 'abertas')}, {plural(l.resolvidas, 'resolvida', 'resolvidas')}
                        {l.resolvidas > 0 && ` em ${duracao(l.tempo)}`}
                      </span>
                    </span>
                  </span>
                </th>
                <td className="text-right">{l.total}</td>
                <td className="text-right">{l.relatos}</td>
                <td className="hidden text-right sm:table-cell">{l.abertas}</td>
                <td className="hidden text-right sm:table-cell">{l.resolvidas}</td>
                <td className="hidden text-right sm:table-cell">{duracao(l.tempo)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
