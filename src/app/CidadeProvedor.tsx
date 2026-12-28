import { limit, orderBy, query, where } from 'firebase/firestore';
import { createContext, use, useMemo, type ReactNode } from 'react';
import { CATEGORIAS_IDS } from '@shared/categorias';
import {
  STATUS_ATIVOS,
  type Bairro,
  type Cidade,
  type ComId,
  type Comunicado,
  type Ocorrencia,
  type ResumoBairro,
} from '@shared/tipos';
import { col, useConsulta, useDocumento } from '@/firebase/dados';

export interface DadosCidade {
  cidade: ComId<Cidade>;
  bairros: ComId<Bairro>[];
  resumos: ComId<ResumoBairro>[];
  abertas: ComId<Ocorrencia>[];
  /** Comunicados publicados e ainda dentro da validade. */
  comunicados: ComId<Comunicado>[];
  carregando: boolean;
}

const Contexto = createContext<DadosCidade | null>(null);

export function useCidade(): DadosCidade {
  const v = use(Contexto);
  if (!v) throw new Error('useCidade fora do CidadeProvedor');
  return v;
}

const porNome = (a: { nome: string }, b: { nome: string }) => a.nome.localeCompare(b.nome, 'pt-BR');

export function CidadeProvedor(p: { cidadeId: string; children: ReactNode; aoFaltar: ReactNode; semConexao: ReactNode; espera: ReactNode }) {
  const c = p.cidadeId;
  const cidade = useDocumento<Cidade>(`cidades/${c}`);
  const pronta = cidade.dados ? c : null;
  const bairros = useConsulta<Bairro>(pronta && `${c}/bairros`, () => query(col<Bairro>('cidades', c, 'bairros'), limit(500)));
  const resumos = useConsulta<ResumoBairro>(pronta && `${c}/resumos`, () =>
    query(col<ResumoBairro>('cidades', c, 'resumos'), limit(500)),
  );
  // Uma busca por categoria: uma enxurrada de relatos falsos de lixo não empurra a falta de água para fora do mapa.
  // A lista de categorias é fixa, então a ordem dos hooks nunca muda.
  const abertas = CATEGORIAS_IDS.map((k) =>
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useConsulta<Ocorrencia>(cidade.dados?.categorias.includes(k) ? `${c}/abertas/${k}` : null, () =>
      query(
        col<Ocorrencia>('cidades', c, 'ocorrencias'),
        where('categoria', '==', k),
        where('visivel', '==', true),
        where('status', 'in', STATUS_ATIVOS),
        orderBy('ultimoRelatoEm', 'desc'),
        limit(300),
      ),
    ),
  );
  const comunicados = useConsulta<Comunicado>(pronta && `${c}/comunicados`, () =>
    query(
      col<Comunicado>('cidades', c, 'comunicados'),
      where('publicado', '==', true),
      orderBy('inicioEm', 'desc'),
      limit(40),
    ),
  );

  const valor = useMemo<DadosCidade | null>(() => {
    if (!cidade.dados) return null;
    const agora = Date.now();
    return {
      cidade: cidade.dados,
      bairros: bairros.dados.filter((b) => b.ativo).sort(porNome),
      resumos: resumos.dados,
      abertas: abertas.flatMap((a) => a.dados).sort((a, b) => b.ultimoRelatoEm.toMillis() - a.ultimoRelatoEm.toMillis()),
      comunicados: comunicados.dados.filter((x) => !x.fimEm || x.fimEm.toMillis() > agora),
      carregando: bairros.carregando || resumos.carregando || abertas.some((a) => a.carregando),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    cidade.dados, bairros.dados, resumos.dados, comunicados.dados, bairros.carregando, resumos.carregando,
    ...abertas.flatMap((a) => [a.dados, a.carregando]),
  ]);

  if (cidade.semConexao) return p.semConexao;
  if (cidade.carregando) return p.espera;
  if (!valor) return p.aoFaltar;
  return <Contexto value={valor}>{p.children}</Contexto>;
}
