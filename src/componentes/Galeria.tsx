import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { caminhoPequena } from '@shared/texto';
import type { Foto } from '@shared/tipos';
import { Botao } from './basicos';

export const urlFoto = (caminho: string) => `/fotos/${caminho}`;
export const urlFotoPequena = (caminho: string) => urlFoto(caminhoPequena(caminho));

/** Rolagem do próprio navegador, que para em uma foto por vez: o dedo arrasta e as setas pulam. */
function useCarrossel(total: number, inicial = 0) {
  const ref = useRef<HTMLUListElement>(null);
  const [atual, setAtual] = useState(inicial);
  const ir = (i: number, suave = true) => {
    const l = ref.current;
    if (l && i >= 0 && i < total) l.scrollTo({ left: i * l.clientWidth, behavior: suave ? 'smooth' : 'instant' });
  };
  return {
    ref,
    // Uma foto pode ser apagada enquanto alguém olha
    atual: Math.min(atual, total - 1),
    ir,
    aoRolar: () => {
      const l = ref.current;
      if (l?.clientWidth) setAtual(Math.round(l.scrollLeft / l.clientWidth));
    },
  };
}

const TRILHO = 'flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none]';

function Setas({ atual, total, ir, className }: { atual: number; total: number; ir: (i: number) => void; className: string }) {
  return (
    [
      { para: atual - 1, nome: 'Foto anterior', Icone: ChevronLeft, lado: 'left-2' },
      { para: atual + 1, nome: 'Próxima foto', Icone: ChevronRight, lado: 'right-2' },
    ] as const
  ).map(({ para, nome, Icone, lado }) =>
    para < 0 || para >= total ? null : (
      <button
        key={nome}
        type="button"
        aria-label={nome}
        onClick={() => ir(para)}
        className={`absolute top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full shadow-md ${lado} ${className}`}
      >
        <Icone className="size-6" aria-hidden="true" />
      </button>
    ),
  );
}

interface Album {
  /** As de antes primeiro, como o servidor manda. */
  fotos: Foto[];
  descricao: string;
}
const temAsDuas = (fotos: Foto[]) => fotos.some((f) => f.depois) && fotos.some((f) => !f.depois);

/** As fotos de um relato. Tocar em uma abre em tela cheia. */
export const Galeria = (p: Album) => (temAsDuas(p.fotos) ? <AntesDepois {...p} /> : <Carrossel {...p} />);

/** A primeira do problema ao lado da última do conserto. As outras ficam na tela cheia. */
function AntesDepois({ fotos, descricao }: Album) {
  const [aberta, setAberta] = useState<number | null>(null);
  return (
    <section className="mt-4" aria-label="Fotos de antes e depois">
      <div className="grid grid-cols-2 gap-2">
        {[0, fotos.length - 1].map((i) => {
          const nome = fotos[i].depois ? 'Depois' : 'Antes';
          return (
            <button key={nome} type="button" onClick={() => setAberta(i)} className="block cursor-zoom-in overflow-hidden rounded-lg bg-tinta text-white">
              <img src={urlFotoPequena(fotos[i].caminho)} loading="lazy" alt={`${nome}: ${descricao}`} className="aspect-4/5 w-full bg-fundo object-cover" />
              <span className="block pt-2 pb-1 leading-none font-extrabold" aria-hidden="true">{nome}</span>
            </button>
          );
        })}
      </div>
      {fotos.length > 2 && (
        <Botao tom="discreto" className="mt-1 w-full" onClick={() => setAberta(0)}>Ver as {fotos.length} fotos</Botao>
      )}
      {aberta !== null && <TelaCheia fotos={fotos} inicial={aberta} descricao={descricao} aoFechar={() => setAberta(null)} />}
    </section>
  );
}

function Carrossel({ fotos, descricao }: Album) {
  const { ref, atual, ir, aoRolar } = useCarrossel(fotos.length);
  const [aberta, setAberta] = useState<number | null>(null);
  const varias = fotos.length > 1;
  return (
    <section className="mt-4" aria-label="Fotos do relato">
      <div className="relative overflow-hidden rounded-lg bg-fundo">
        <ul ref={ref} onScroll={aoRolar} className={TRILHO}>
          {fotos.map((f, i) => (
            <li key={f.caminho} className="w-full shrink-0 snap-center snap-always">
              <button type="button" onClick={() => setAberta(i)} aria-label={`Abrir a foto ${i + 1} em tela cheia`} className="block w-full cursor-zoom-in -outline-offset-4">
                <img
                  src={urlFotoPequena(f.caminho)}
                  width={f.largura}
                  height={f.altura}
                  loading="lazy"
                  alt={`Foto ${i + 1} do relato: ${descricao}`}
                  className="aspect-4/3 w-full object-cover"
                />
              </button>
            </li>
          ))}
        </ul>
        {fotos[0].depois && (
          <span className="pointer-events-none absolute top-2 left-2 rounded bg-tinta px-2 pt-1.5 pb-1 text-sm leading-none font-bold text-white">Como ficou</span>
        )}
        {varias && (
          <>
            <Setas atual={atual} total={fotos.length} ir={ir} className="bg-white text-tinta" />
            <span className="pointer-events-none absolute right-2 bottom-2 rounded bg-tinta px-2 pt-1 pb-0.5 text-sm leading-none font-bold text-white" aria-live="polite">
              {atual + 1} de {fotos.length}
            </span>
          </>
        )}
      </div>
      {aberta !== null && (
        <TelaCheia
          fotos={fotos}
          inicial={aberta}
          descricao={descricao}
          aoFechar={(i) => {
            setAberta(null);
            ir(i, false);
          }}
        />
      )}
    </section>
  );
}

/** Uma miniatura que abre a foto inteira, para o painel. */
export function Miniatura({ fotos, indice, descricao, className }: { fotos: Foto[]; indice: number; descricao: string; className: string }) {
  const [aberta, setAberta] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAberta(true)} aria-label="Abrir a foto em tela cheia" className="block w-full cursor-zoom-in rounded-lg">
        <img src={urlFotoPequena(fotos[indice].caminho)} alt={descricao} loading="lazy" className={`w-full rounded-lg bg-fundo object-cover ${className}`} />
      </button>
      {aberta && <TelaCheia fotos={fotos} inicial={indice} descricao={descricao} aoFechar={() => setAberta(false)} />}
    </>
  );
}

/** Janela nativa: fecha com Esc e com o "voltar" do Android. */
function TelaCheia(p: { fotos: Foto[]; inicial: number; descricao: string; aoFechar: (atual: number) => void }): ReactNode {
  const janela = useRef<HTMLDialogElement>(null);
  const { ref, atual, ir, aoRolar } = useCarrossel(p.fotos.length, p.inicial);
  useEffect(() => {
    janela.current?.showModal();
    ir(p.inicial, false);
    // Girar o celular muda a largura: a foto aberta continua no lugar
    const l = ref.current;
    if (!l) return;
    let largura = l.clientWidth;
    const o = new ResizeObserver(() => {
      if (l.clientWidth === largura) return;
      largura = l.clientWidth;
      l.scrollTo({ left: refAtual.current * largura, behavior: 'instant' });
    });
    o.observe(l);
    return () => o.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const refAtual = useRef(atual);
  refAtual.current = atual;

  const teclas = (e: KeyboardEvent) => {
    const passo = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!passo) return;
    e.preventDefault();
    ir(atual + passo);
  };
  const fechar = () => janela.current?.close();
  return (
    <dialog
      ref={janela}
      // Dentro de outra janela (no painel), o aviso de fechamento desta não pode fechar a de fora
      onClose={(e) => {
        e.stopPropagation();
        p.aoFechar(atual);
      }}
      onCancel={(e) => e.stopPropagation()}
      onKeyDown={teclas}
      aria-label="Fotos em tela cheia"
      className="m-0 h-dvh max-h-none w-screen max-w-none touch-manipulation overflow-hidden bg-black text-white open:flex open:flex-col"
    >
      <div className="flex items-center justify-between gap-3 pt-[max(0.5rem,env(safe-area-inset-top))] pr-[max(0.5rem,env(safe-area-inset-right))] pb-2 pl-[max(1rem,env(safe-area-inset-left))]">
        <span className="pt-0.5 font-bold" aria-live="polite">
          {temAsDuas(p.fotos) && (p.fotos[atual].depois ? 'Depois. ' : 'Antes. ')}
          {p.fotos.length > 1 ? `Foto ${atual + 1} de ${p.fotos.length}` : 'Foto'}
        </span>
        <button type="button" onClick={fechar} className="inline-flex min-h-12 items-center gap-1.5 rounded-lg bg-white/15 px-4 pt-0.5 font-bold focus-visible:outline-white">
          <X className="size-6" aria-hidden="true" /> Fechar
        </button>
      </div>
      <div className="relative min-h-0 flex-1">
        <ul ref={ref} onScroll={aoRolar} className={`h-full ${TRILHO}`}>
          {p.fotos.map((f, i) => (
            // Tocar fora da foto também fecha
            <li key={f.caminho} className="flex h-full w-full shrink-0 snap-center snap-always items-center justify-center" onClick={(e) => e.target === e.currentTarget && fechar()}>
              <img
                src={urlFoto(f.caminho)}
                width={f.largura}
                height={f.altura}
                // Só a aberta e as vizinhas: as outras esperam a vez
                loading={Math.abs(i - atual) <= 1 ? 'eager' : 'lazy'}
                alt={`Foto ${i + 1}: ${p.descricao}`}
                className="h-auto max-h-full w-auto max-w-full object-contain"
              />
            </li>
          ))}
        </ul>
        {p.fotos.length > 1 && <Setas atual={atual} total={p.fotos.length} ir={ir} className="bg-white/90 text-tinta focus-visible:outline-white" />}
      </div>
      <div className="flex justify-center gap-2 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]" aria-hidden="true">
        {p.fotos.length > 1 && p.fotos.map((f, i) => <span key={f.caminho} className={`size-2 rounded-full ${i === atual ? 'bg-amarelo' : 'bg-white/40'}`} />)}
      </div>
    </dialog>
  );
}
