import { Icone } from '@/componentes/simbolos';
import { ROTULO_ORGAO, type ComId, type Comunicado } from '@shared/tipos';
import { diaHora } from '@/app/tempo';

/** Placa retangular azul: em todo o site, significa "informação oficial". */
export function PlacaOficial({ c, bairros, resumida }: { c: ComId<Comunicado>; bairros: string[]; resumida?: boolean }) {
  return (
    <article className="overflow-hidden rounded-md border-2 border-oficial">
      <header className="flex items-center gap-2 bg-oficial px-3 pt-2 pb-1.5 text-white">
        <Icone nome="oficial" className="-mt-0.5 size-5 shrink-0" />
        <p className="min-w-0 flex-1 truncate font-bold">
          {c.orgaoNome} <span className="font-medium opacity-85">({ROTULO_ORGAO[c.orgaoTipo].toLowerCase()})</span>
        </p>
        <span className="shrink-0 rounded-sm bg-white px-1.5 pt-1 pb-0.5 text-xs leading-none font-extrabold text-oficial">Oficial</span>
      </header>
      <div className="px-3 pt-3 pb-3">
        <h3 className="text-lg leading-snug font-extrabold">{c.titulo}</h3>
        <p className={`mt-1 whitespace-pre-line ${resumida ? 'line-clamp-2 text-tinta-2' : ''}`}>{c.texto}</p>
        {!resumida && (
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="font-bold">Validade</dt>
            <dd>
              {diaHora(c.inicioEm)}
              {c.fimEm ? ` até ${diaHora(c.fimEm)}` : ', sem data para terminar'}
            </dd>
            <dt className="font-bold">Onde</dt>
            <dd>{bairros.length ? bairros.join(', ') : 'Cidade inteira'}</dd>
          </dl>
        )}
        {!resumida && c.link && (
          <a href={c.link} target="_blank" rel="noreferrer nofollow" className="mt-3 inline-block font-bold underline underline-offset-4">
            Ver na fonte oficial
          </a>
        )}
      </div>
    </article>
  );
}
