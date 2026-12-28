import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { ehCategoria, type CategoriaId } from '@shared/categorias';

export interface Filtros {
  /** Vazio = todas. */
  categorias: CategoriaId[];
  bairroId: string | null;
  ver: 'abertas' | 'resolvidas';
}

/** Os filtros ficam no endereço: dá para voltar, recarregar e compartilhar a mesma visão. */
export function useFiltros() {
  const [params, setParams] = useSearchParams();
  const chave = params.toString();
  const filtros = useMemo<Filtros>(() => {
    const p = new URLSearchParams(chave);
    return {
      categorias: (p.get('cat') ?? '').split('.').filter(ehCategoria),
      bairroId: p.get('bairro'),
      ver: p.get('ver') === 'resolvidas' ? 'resolvidas' : 'abertas',
    };
  }, [chave]);

  const mudar = useCallback(
    (m: Partial<Filtros>) =>
      setParams(
        (antes) => {
          const p = new URLSearchParams(antes);
          const por = (k: string, v: string | null) => (v ? p.set(k, v) : p.delete(k));
          if ('categorias' in m) por('cat', m.categorias!.join('.'));
          if ('bairroId' in m) por('bairro', m.bairroId ?? null);
          if ('ver' in m) por('ver', m.ver === 'resolvidas' ? 'resolvidas' : null);
          return p;
        },
        { replace: true, preventScrollReset: true },
      ),
    [setParams],
  );
  return { filtros, mudar };
}
