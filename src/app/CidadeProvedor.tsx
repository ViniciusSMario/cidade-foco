import { createContext, use, type ReactNode } from 'react';
import type { MapaCidade } from '@shared/tipos';
import { useBusca } from '@/servidor/dados';

const Contexto = createContext<MapaCidade | null>(null);

export function useCidade(): MapaCidade {
  const v = use(Contexto);
  if (!v) throw new Error('useCidade fora do CidadeProvedor');
  return v;
}

export function CidadeProvedor(p: { cidadeId: string; children: ReactNode; aoFaltar: ReactNode; semConexao: ReactNode; espera: ReactNode }) {
  const { dados, carregando, semConexao, erro } = useBusca<MapaCidade>(`/api/cidades/${p.cidadeId}/mapa`);
  if (dados) return <Contexto value={dados}>{p.children}</Contexto>;
  if (semConexao || erro) return p.semConexao;
  return carregando ? p.espera : p.aoFaltar;
}
