import { limit, orderBy, query, where } from 'firebase/firestore';
import { ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { CategoriaId } from '@shared/categorias';
import { plural } from '@shared/texto';
import type { ComId, Ocorrencia, ResumoBairro } from '@shared/tipos';
import { useCidade } from '@/app/CidadeProvedor';
import { useFiltros } from '@/app/filtros';
import { Botao, BotaoLink, Espera, Recado, Vazio } from '@/componentes/basicos';
import { col, useConsulta } from '@/firebase/dados';
import { PlacaOficial } from '../comunicados/PlacaOficial';
import { ListaOcorrencias } from '../ocorrencias/Lista';
import { PerguntaPendente } from '../ocorrencias/Pergunta';
import { BarraCategorias } from './BarraCategorias';

const POR_VEZ = 8;

/** As resolvidas só são buscadas quando alguém pede para ver. */
export function useResolvidas(ligado: boolean) {
  const { cidade } = useCidade();
  return useConsulta<Ocorrencia>(ligado ? `${cidade.id}/resolvidas` : null, () =>
    query(
      col<Ocorrencia>('cidades', cidade.id, 'ocorrencias'),
      where('visivel', '==', true),
      where('status', '==', 'resolvida'),
      orderBy('resolvidaEm', 'desc'),
      limit(150),
    ),
  );
}

export const filtrar = (itens: ComId<Ocorrencia>[], categorias: CategoriaId[], bairroId: string | null) =>
  itens.filter((o) => (!categorias.length || categorias.includes(o.categoria)) && (!bairroId || o.bairroId === bairroId));

export function Inicio() {
  const { cidade, bairros, resumos, abertas, comunicados, carregando } = useCidade();
  const { filtros, mudar } = useFiltros();
  const vendoResolvidas = filtros.ver === 'resolvidas';
  const resolvidas = useResolvidas(vendoResolvidas);
  const [mostrar, setMostrar] = useState(POR_VEZ);

  const bairro = bairros.find((b) => b.id === filtros.bairroId);
  const cats = filtros.categorias.length ? filtros.categorias : cidade.categorias;
  const itens = filtrar(vendoResolvidas ? resolvidas.dados : abertas, filtros.categorias, filtros.bairroId);

  const totais = useMemo(() => {
    const alvo = filtros.bairroId ? resumos.filter((r) => r.id === filtros.bairroId) : resumos;
    const abertasPor = Object.fromEntries(
      cidade.categorias.map((c) => [c, alvo.reduce((s, r) => s + (cats.includes(c) ? (r.abertas[c] ?? 0) : 0), 0)]),
    ) as Record<CategoriaId, number>;
    return {
      abertasPor,
      abertas: Object.values(abertasPor).reduce((a, b) => a + b, 0),
      resolvidas: alvo.reduce((s, r) => s + r.resolvidas, 0),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumos, filtros.bairroId, filtros.categorias, cidade.categorias]);

  if (carregando) return <Espera texto="Buscando os relatos da cidade" />;

  return (
    <>
      <h1 className="sr-only">
        Problemas relatados em {cidade.nome}/{cidade.uf}
      </h1>
      {/* No celular este botão fica fixo no rodapé */}
      <div className="mb-5 hidden lado:block">
        <BotaoLink to={`/${cidade.id}/registrar`} tom="principal" className="w-full text-lg">
          Registrar problema
        </BotaoLink>
      </div>

      <PerguntaPendente />

      {comunicados[0] && !bairro && (
        <section className="mb-6" aria-label="Comunicado oficial">
          <PlacaOficial c={comunicados[0]} bairros={[]} resumida />
          <Link
            to={`/${cidade.id}/comunicados`}
            className="mt-1 inline-flex min-h-11 items-center gap-1 font-bold underline-offset-4 hover:underline"
          >
            {comunicados.length > 1 ? `Ver os ${comunicados.length} comunicados oficiais` : 'Ver o comunicado completo'}
            <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        </section>
      )}

      <section aria-label={bairro ? `Situação em ${bairro.nome}` : 'Situação da cidade'}>
        {bairro && (
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-2xl leading-tight font-extrabold">{bairro.nome}</h2>
            <Botao tom="discreto" className="-mr-4 shrink-0" onClick={() => mudar({ bairroId: null })}>
              Ver a cidade toda
            </Botao>
          </div>
        )}
        <div className="flex gap-2" role="group" aria-label="O que mostrar no mapa e na lista">
          <Numero
            valor={totais.abertas}
            rotulo={totais.abertas === 1 ? 'problema aberto' : 'problemas abertos'}
            ativo={!vendoResolvidas}
            aoClicar={() => mudar({ ver: 'abertas' })}
          />
          <Numero
            valor={totais.resolvidas}
            rotulo={totais.resolvidas === 1 ? 'já resolvido' : 'já resolvidos'}
            ativo={vendoResolvidas}
            aoClicar={() => mudar({ ver: 'resolvidas' })}
          />
        </div>
        {!vendoResolvidas && totais.abertas > 0 && (
          <div className="mt-4">
            <BarraCategorias valores={totais.abertasPor} legenda unidade={['aberto', 'abertos']} />
          </div>
        )}
      </section>

      {!bairro && !vendoResolvidas && <MaisAfetados resumos={resumos} cats={cats} aoEscolher={(id) => mudar({ bairroId: id })} />}

      <section className="mt-8">
        <h2 className="text-lg font-extrabold">{vendoResolvidas ? 'Resolvidos há pouco' : 'Últimas ocorrências'}</h2>
        {resolvidas.erro && vendoResolvidas ? (
          <Recado tom="erro">Não foi possível carregar os resolvidos.</Recado>
        ) : vendoResolvidas && resolvidas.carregando ? (
          <Espera />
        ) : itens.length ? (
          <>
            <ListaOcorrencias itens={itens.slice(0, mostrar)} />
            {itens.length > mostrar && (
              <Botao className="mt-2 w-full" onClick={() => setMostrar((n) => n + POR_VEZ * 2)}>
                Mostrar mais ({itens.length - mostrar})
              </Botao>
            )}
          </>
        ) : (
          <div className="mt-2">
            <Vazio titulo={vendoResolvidas ? 'Nada resolvido por aqui ainda' : 'Nenhum problema aberto por aqui'}>
              {vendoResolvidas
                ? 'Quando os moradores avisarem que um problema acabou, ele aparece nesta lista.'
                : 'Faltou água, caiu a energia ou achou um buraco? Registre para os vizinhos verem.'}
            </Vazio>
          </div>
        )}
      </section>
    </>
  );
}

function Numero(p: { valor: number; rotulo: string; ativo: boolean; aoClicar: () => void }) {
  return (
    <button
      type="button"
      onClick={p.aoClicar}
      aria-pressed={p.ativo}
      className={`flex min-w-0 flex-1 flex-col items-start rounded-lg px-3 pt-3 pb-2 text-left transition-colors ${
        p.ativo ? 'bg-tinta text-white' : 'bg-fundo text-tinta hover:bg-linha'
      }`}
    >
      <span className="block text-4xl leading-none font-black">{p.valor.toLocaleString('pt-BR')}</span>
      <span className="text-[0.9375rem] leading-snug font-semibold min-[22rem]:text-base">{p.rotulo}</span>
    </button>
  );
}

function MaisAfetados(p: { resumos: ComId<ResumoBairro>[]; cats: CategoriaId[]; aoEscolher: (id: string) => void }) {
  const lista = p.resumos
    .map((r) => ({ r, relatos: p.cats.reduce((s, c) => s + (r.relatos[c] ?? 0), 0) }))
    .filter((x) => x.relatos > 0)
    .sort((a, b) => b.relatos - a.relatos)
    .slice(0, 5);
  if (lista.length < 2) return null;
  const maior = lista[0].relatos;
  return (
    <section className="mt-8">
      <h2 className="text-lg font-extrabold">Bairros mais afetados</h2>
      <p className="text-sm text-tinta-2">Pelo número de moradores que relataram problemas ainda abertos</p>
      <ol className="-mx-2 mt-2">
        {lista.map(({ r, relatos }) => (
          <li key={r.id}>
            <button type="button" onClick={() => p.aoEscolher(r.id)} className="block w-full rounded-lg px-2 py-2 text-left hover:bg-fundo">
              <span className="flex items-baseline justify-between gap-3">
                <span className="leading-tight font-bold">{r.bairroNome}</span>
                <span className="shrink-0 text-sm font-semibold text-tinta-2">{plural(relatos, 'relato', 'relatos')}</span>
              </span>
              <span className="mt-1 block" style={{ width: `${Math.max(6, (relatos / maior) * 100)}%` }}>
                <BarraCategorias valores={Object.fromEntries(p.cats.map((c) => [c, r.relatos[c]]))} unidade={['relato', 'relatos']} />
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

