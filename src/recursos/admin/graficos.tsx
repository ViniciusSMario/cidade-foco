export const DIA = 86_400_000;
const fDia = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });

/** Meia-noite de Brasília, `dias` atrás. O Brasil não tem horário de verão, então o fuso é fixo. */
export const inicioDoPeriodo = (dias: number, agora = Date.now()) =>
  Math.floor((agora - 3 * 3_600_000) / DIA) * DIA + 3 * 3_600_000 - dias * DIA;

export interface Faixa {
  de: number;
  total: number;
  /** Texto do balão, sem o período. */
  legenda: string;
}

/** Divide o período em faixas de `passo` dias e diz em qual delas cai um instante. */
export function dividir(inicio: number, dias: number, passo: number) {
  const n = Math.ceil((dias + 1) / passo);
  return {
    inicios: Array.from({ length: n }, (_, i) => inicio + i * passo * DIA),
    faixaDe: (ms: number) => Math.min(n - 1, Math.max(0, Math.floor((ms - inicio) / (passo * DIA)))),
  };
}

export function Barras({ titulo, faixas, passo }: { titulo: string; faixas: Faixa[]; passo: number }) {
  const maior = Math.max(1, ...faixas.map((f) => f.total));
  const indiceMaior = faixas.findIndex((f) => f.total === maior);
  return (
    <div>
      <h3 className="text-lg font-extrabold">{titulo}</h3>
      <ol className="mt-3 flex h-44 items-end gap-0.5 border-b border-tinta-3 min-[26rem]:gap-1" aria-label={titulo}>
        {faixas.map((f, i) => {
          const fim = Math.min(Date.now(), f.de + (passo - 1) * DIA);
          const periodo = passo === 1 ? fDia.format(f.de) : `${fDia.format(f.de)} a ${fDia.format(fim)}`;
          // Nas pontas, o balão se alinha à borda para não sair da tela
          const lado = i < faixas.length / 4 ? 'left-0' : i > (faixas.length * 3) / 4 ? 'right-0' : 'left-1/2 -translate-x-1/2';
          return (
            <li key={f.de} tabIndex={0} aria-label={`${periodo}: ${f.legenda}`} className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end">
              {i === indiceMaior && <span className="text-sm font-bold group-hover:invisible">{f.total.toLocaleString('pt-BR')}</span>}
              <span
                className="w-full max-w-6 rounded-t bg-tinta group-hover:bg-tinta-2"
                style={{ height: `${(f.total / maior) * 82}%`, minHeight: f.total ? 3 : 0 }}
              />
              <span className={`pointer-events-none absolute bottom-full z-10 -mb-6 hidden rounded bg-tinta px-2 pt-1.5 pb-1 text-sm leading-tight whitespace-nowrap text-white group-hover:block group-focus:block ${lado}`}>
                <strong>{f.legenda}</strong>, {periodo}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="mt-1 flex justify-between text-sm text-tinta-2" aria-hidden="true">
        <span>{fDia.format(faixas[0].de)}</span>
        <span>hoje</span>
      </p>
    </div>
  );
}

export const Dado = (p: { nome: string; valor: string; nota: string }) => (
  <div className="border-t-4 border-tinta pt-2">
    <dt className="font-bold">{p.nome}</dt>
    <dd>
      <span className="block text-4xl leading-tight font-black">{p.valor}</span>
      <span className="block text-sm leading-snug text-tinta-2">{p.nota}</span>
    </dd>
  </div>
);
export const GRADE_DADOS = 'grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-4';
