import { CATEGORIAS, CATEGORIAS_IDS, type CategoriaId } from '@shared/categorias';
import { plural } from '@shared/texto';
import { Losango } from '@/componentes/simbolos';

/** Barra dividida por categoria, na ordem fixa das categorias. O texto alternativo traz os números. */
export function BarraCategorias(p: {
  valores: Partial<Record<CategoriaId, number>>;
  unidade: [string, string];
  legenda?: boolean;
}) {
  const partes = CATEGORIAS_IDS.map((c) => ({ c, n: p.valores[c] ?? 0 })).filter((x) => x.n > 0);
  const texto = (x: { c: CategoriaId; n: number }) => `${CATEGORIAS[x.c].nome}: ${plural(x.n, ...p.unidade)}`;
  return (
    <span className="block">
      <span className="flex h-2.5 gap-0.5" role="img" aria-label={partes.map(texto).join(', ')}>
        {partes.map((x) => (
          <span
            key={x.c}
            title={texto(x)}
            className="block h-full min-w-1.5 first:rounded-l-[3px] last:rounded-r-[3px]"
            style={{ flex: `${x.n} 1 0`, background: CATEGORIAS[x.c].cor }}
          />
        ))}
      </span>
      {p.legenda && (
        <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-hidden="true">
          {partes.map((x) => (
            <span key={x.c} className="inline-flex items-center gap-1">
              <Losango categoria={x.c} tamanho={22} />
              <span>
                {CATEGORIAS[x.c].nome} <strong>{x.n}</strong>
              </span>
            </span>
          ))}
        </span>
      )}
    </span>
  );
}
