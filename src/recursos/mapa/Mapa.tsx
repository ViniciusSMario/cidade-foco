import L from 'leaflet';
import { useEffect, useMemo, useRef } from 'react';
import { AttributionControl, MapContainer, TileLayer, ZoomControl, useMap, useMapEvents } from 'react-leaflet';
import type { CategoriaId } from '@shared/categorias';
import type { Bairro, Cidade, ComId, Ocorrencia, ResumoBairro } from '@shared/tipos';
import { CREDITO, URL_MAPA } from './camada';
import { ZOOM_MARCAR, useControleMapa } from './controle';
import { PorBairro, Problemas } from './Marcadores';

/** O mais longe que o mapa abre. "Por bairro" fica mais perto, senão os nomes não cabem. */
const ZOOM_CIDADE = { problemas: 12, bairros: 13 };

/** Espaço ocupado pelos filtros, em cima, e pelos botões, embaixo. */
const MARGEM = { topo: 88, base: 96, lados: 34 };

function Movimento({ cidade, modo, noInicio, pontos }: Pick<MapaProps, 'cidade' | 'modo' | 'noInicio'> & { pontos: [number, number][] | null }) {
  const mapa = useMap();
  const { foco, marcando, setPonto } = useControleMapa();
  const atual = useRef({ modo, noInicio, pontos });
  atual.current = { modo, noInicio, pontos };
  const enquadrado = useRef(false);
  const vista = useRef<{ centro: L.LatLng; zoom: number } | null>(null);

  /** Mostra todos os problemas da cidade, sem que fiquem atrás dos filtros. */
  const enquadrar = (animate: boolean) => {
    const area = L.latLngBounds(atual.current.pontos ?? []);
    const margem = { paddingTopLeft: L.point(MARGEM.lados, MARGEM.topo), paddingBottomRight: L.point(MARGEM.lados, MARGEM.base) };
    const zoom = area.isValid()
      ? mapa.getBoundsZoom(area, false, margem.paddingTopLeft.add(margem.paddingBottomRight))
      : 0;
    const minimo = ZOOM_CIDADE[atual.current.modo];
    if (zoom >= minimo) mapa.fitBounds(area, { ...margem, maxZoom: 15, animate });
    else if (area.isValid()) {
      // Tela pequena demais para tudo: centraliza no espaço livre entre os filtros e os botões
      const meio = mapa.project(area.getCenter(), minimo).add([0, (MARGEM.base - MARGEM.topo) / 2]);
      mapa.setView(mapa.unproject(meio, minimo), minimo, { animate });
    } else mapa.setView(cidade.centro, cidade.zoom, { animate });
  };
  const enquadrarUmaVez = () => {
    if (enquadrado.current || !atual.current.noInicio || !atual.current.pontos || !mapa.getSize().x) return;
    enquadrado.current = true;
    enquadrar(false);
  };
  const jaEscolheu = useRef(false);
  const marcar = () => {
    jaEscolheu.current = true;
    const c = mapa.getCenter();
    setPonto(mapa.getZoom() >= ZOOM_MARCAR ? { lat: c.lat, lng: c.lng } : null);
  };
  const semAnimar = useMemo(() => matchMedia('(prefers-reduced-motion: reduce)').matches, []);

  // O mapa muda de tamanho entre as telas (some no celular em algumas delas)
  useEffect(() => {
    const o = new ResizeObserver(() => {
      mapa.invalidateSize({ pan: false });
      enquadrarUmaVez();
    });
    o.observe(mapa.getContainer());
    return () => o.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapa]);

  useEffect(() => {
    mapa.setView([cidade.centro.lat, cidade.centro.lng], cidade.zoom, { animate: false });
    const l = cidade.limites;
    mapa.setMaxBounds(L.latLngBounds([l.sul, l.oeste], [l.norte, l.leste]).pad(0.4));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapa, cidade.id]);

  const carregou = pontos !== null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(enquadrarUmaVez, [carregou, noInicio]);

  // Ao voltar de um relato, o mapa volta para onde a pessoa estava
  useEffect(() => {
    if (!noInicio) return;
    const v = vista.current;
    const t =
      v &&
      setTimeout(() => {
        mapa.invalidateSize({ pan: false });
        mapa.setView(v.centro, v.zoom, { animate: false });
      }, 80);
    return () => {
      if (t) clearTimeout(t);
      // Se a tela inteira foi desmontada, o mapa já não existe aqui
      if (enquadrado.current && mapa.getPane('mapPane')) vista.current = { centro: mapa.getCenter(), zoom: mapa.getZoom() };
    };
  }, [mapa, noInicio]);

  useEffect(() => {
    jaEscolheu.current = false;
  }, [marcando]);

  useEffect(() => {
    if (!foco) return;
    const t = setTimeout(() => {
      mapa.invalidateSize({ pan: false });
      if (!foco.ponto) enquadrar(!semAnimar);
      else if (semAnimar) mapa.setView(foco.ponto, foco.zoom, { animate: false });
      else mapa.flyTo(foco.ponto, foco.zoom, { duration: 0.7 });
    }, 60);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapa, foco, semAnimar]);

  const marcandoAgora = marcando !== null;
  useEffect(() => {
    if (!marcandoAgora) return;
    // No celular o mapa acabou de aparecer: espera ele ter tamanho
    const t = setTimeout(() => {
      mapa.invalidateSize({ pan: false });
      if (mapa.getZoom() < ZOOM_MARCAR) mapa.setZoom(ZOOM_MARCAR, { animate: false });
    }, 60);
    return () => clearTimeout(t);
  }, [mapa, marcandoAgora]);

  // Marcação: o ponto é sempre o centro do mapa, então o dedo nunca cobre o lugar
  useMapEvents({
    // Arrastar, tocar e usar as setas contam como escolha; o mapa se mexer sozinho, não
    drag: () => marcando && marcar(),
    zoomend: () => {
      if (marcando && jaEscolheu.current) marcar();
    },
    moveend: () => {
      if (marcando && jaEscolheu.current) marcar();
    },
    keydown: () => {
      if (marcando) jaEscolheu.current = true;
    },
    click: (e) => {
      if (!marcando) return;
      jaEscolheu.current = true;
      mapa.panTo(e.latlng);
    },
  });
  return null;
}

export interface MapaProps {
  cidade: ComId<Cidade>;
  bairros: ComId<Bairro>[];
  resumos: ComId<ResumoBairro>[];
  ocorrencias: ComId<Ocorrencia>[];
  categorias: CategoriaId[];
  modo: 'problemas' | 'bairros';
  noInicio: boolean;
  carregando: boolean;
  ativaId?: string;
  aoAbrir: (id: string) => void;
  aoAbrirBairro: (id: string) => void;
}

export function Mapa(p: MapaProps) {
  const { marcando, ponto } = useControleMapa();
  // Problemas da cidade; um relato na zona rural não afasta o mapa de todo mundo
  const pontos = useMemo(() => {
    if (p.carregando) return null;
    const rurais = new Set(p.bairros.filter((b) => b.tipo === 'rural').map((b) => b.id));
    return p.ocorrencias.filter((o) => !rurais.has(o.bairroId)).map((o): [number, number] => [o.local.lat, o.local.lng]);
  }, [p.carregando, p.bairros, p.ocorrencias]);

  const porBairro = useMemo(() => {
    if (p.modo !== 'bairros') return [];
    const resumos = new Map(p.resumos.map((r) => [r.id, r]));
    const cats = p.categorias.length ? p.categorias : p.cidade.categorias;
    return p.bairros
      .map((b) => ({
        b,
        relatos: cats.reduce((s, c) => s + (resumos.get(b.id)?.relatos[c] ?? 0), 0),
        abertas: cats.reduce((s, c) => s + (resumos.get(b.id)?.abertas[c] ?? 0), 0),
      }))
      .filter((x) => x.relatos > 0);
  }, [p.modo, p.resumos, p.bairros, p.categorias, p.cidade.categorias]);

  return (
    <div className={`absolute inset-0 isolate ${marcando ? '[&_.leaflet-marker-pane]:opacity-55' : ''}`}>
      <MapContainer
        center={[p.cidade.centro.lat, p.cidade.centro.lng]}
        zoom={p.cidade.zoom}
        minZoom={11}
        maxZoom={19}
        zoomControl={false}
        attributionControl={false}
        className="size-full"
      >
        <TileLayer url={URL_MAPA} attribution={CREDITO} maxZoom={19} />
        <AttributionControl position="bottomright" prefix={false} />
        <ZoomControl position="bottomright" zoomInTitle="Aproximar" zoomOutTitle="Afastar" />
        <Movimento cidade={p.cidade} modo={p.modo} noInicio={p.noInicio} pontos={pontos} />
        {!marcando && p.modo === 'bairros' && <PorBairro itens={porBairro} aoAbrir={p.aoAbrirBairro} />}
        {p.modo === 'problemas' && <Problemas itens={p.ocorrencias} ativaId={p.ativaId} aoAbrir={p.aoAbrir} />}
      </MapContainer>
      {marcando && (
        <p
          className={`pointer-events-none absolute top-2 left-1/2 z-[1000] -translate-x-1/2 rounded-lg px-3 pt-1.5 pb-1 text-sm font-bold whitespace-nowrap shadow-md ${ponto ? 'bg-amarelo text-tinta' : 'bg-tinta text-white'}`}
          aria-hidden="true"
        >
          {ponto ? 'Local marcado' : 'Arraste o mapa até o local'}
        </p>
      )}
      {marcando && (
        <div className="pointer-events-none absolute top-1/2 left-1/2 z-[1000] -translate-x-1/2 -translate-y-full" aria-hidden="true">
          <svg viewBox="0 0 48 66" className="w-14 drop-shadow-lg">
            <path d="M24 64V44" stroke="var(--color-tinta)" strokeWidth="5" strokeLinecap="round" />
            <rect x="9" y="9" width="30" height="30" rx="5" transform="rotate(45 24 24)" fill="var(--color-amarelo)" stroke="var(--color-tinta)" strokeWidth="4" />
            <circle cx="24" cy="24" r="6" fill={marcando.cor} />
          </svg>
        </div>
      )}
    </div>
  );
}
