import L from 'leaflet';
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { CircleMarker, Marker, Polyline, useMap } from 'react-leaflet';
import { CATEGORIAS, LISTA_CATEGORIAS } from '@shared/categorias';
import { ICONES } from '@shared/icones';
import { CORES } from '@shared/marca';
import { frasePessoas, plural, rotuloStatus } from '@shared/texto';
import type { Bairro, ComId, Ocorrencia } from '@shared/tipos';
import { acomodarNomes, espalhar } from './espalhar';

const tamanhoPino = (o: Ocorrencia) => {
  const fechado = o.status === 'resolvida' || o.status === 'encerrada';
  return Math.round((fechado ? 34 : 42) + Math.min(12, Math.log2(o.relatos) * 3.2));
};

function iconeOcorrencia(o: ComId<Ocorrencia>, ativo: boolean): L.DivIcon {
  const fechado = o.status === 'resolvida' || o.status === 'encerrada';
  const t = tamanhoPino(o);
  const numero = !fechado && o.relatos > 1 ? `<b>${o.relatos > 999 ? '999+' : o.relatos}</b>` : '';
  return L.divIcon({
    className: '',
    iconSize: [t, t],
    html: `<div class="pino" data-ativo="${ativo}" data-fechado="${fechado}" style="width:${t}px;height:${t}px;--cor:${CATEGORIAS[o.categoria].cor}"><i></i><svg viewBox="0 0 24 24" aria-hidden="true">${ICONES[fechado ? 'resolvido' : o.categoria]}</svg>${numero}</div>`,
  });
}

const TAMANHO_GRUPO = 48;

/** Quantos problemas há ali. O anel mostra a proporção de cada categoria. */
function iconeGrupo(itens: Ocorrencia[]): L.DivIcon {
  let grau = 0;
  const partes = LISTA_CATEGORIAS.flatMap((c) => {
    const n = itens.filter((o) => o.categoria === c.id).length;
    if (!n) return [];
    const de = grau;
    grau += (n / itens.length) * 360;
    return [`${c.cor} ${de.toFixed(1)}deg ${grau.toFixed(1)}deg`];
  });
  return L.divIcon({
    className: '',
    iconSize: [TAMANHO_GRUPO, TAMANHO_GRUPO],
    html: `<div class="grupo" style="--anel:conic-gradient(${partes.join(',')})"><b>${itens.length}</b></div>`,
  });
}

const semHtml = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function iconeBairro(nome: string, relatos: number, forca: number, t: number, lado: 'baixo' | 'cima' | null): L.DivIcon {
  return L.divIcon({
    className: '',
    iconSize: [t, t],
    html: `<div class="placa-bairro" style="--forca:${Math.round(25 + forca * 75)}%"><b style="width:${t}px;height:${t}px;font-size:${Math.round(14 + forca * 10)}px">${relatos}</b>${lado ? `<span data-lado="${lado}">${semHtml(nome)}</span>` : ''}</div>`,
  });
}

/** O Leaflet lê o rótulo do marcador do atributo `title`; aqui ele vira aria-label, sem balão nativo. */
function MarcadorAcessivel(p: { posicao: L.LatLng; icone: L.DivIcon; rotulo: string; z?: number; aoAbrir: () => void }) {
  const ref = useRef<L.Marker>(null);
  useEffect(() => {
    ref.current?.getElement()?.setAttribute('aria-label', p.rotulo);
  }, [p.rotulo, p.icone]);
  return (
    <Marker
      ref={ref}
      position={p.posicao}
      icon={p.icone}
      zIndexOffset={p.z ?? 0}
      eventHandlers={{
        click: p.aoAbrir,
        keypress: (e) => {
          if ((e.originalEvent as KeyboardEvent).key === 'Enter') p.aoAbrir();
        },
      }}
    />
  );
}

/** Lê sempre do próprio mapa: ele pode se enquadrar no meio de uma atualização da tela, e um evento se perderia. */
function useZoom(): number {
  const mapa = useMap();
  const escutar = useCallback(
    (avisar: () => void) => {
      mapa.on('zoomend', avisar);
      return () => void mapa.off('zoomend', avisar);
    },
    [mapa],
  );
  return useSyncExternalStore(escutar, () => mapa.getZoom());
}

/** Daqui em diante cada relato aparece sozinho: já não há para onde aproximar. */
const ZOOM_SEM_GRUPO = 18;
const MARGEM_GRUPO: L.PointTuple = [70, 100];

export function Problemas({ itens, ativaId, aoAbrir }: { itens: ComId<Ocorrencia>[]; ativaId?: string; aoAbrir: (id: string) => void }) {
  const mapa = useMap();
  const zoom = useZoom();
  const lugares = useMemo(() => {
    const porId = new Map(itens.map((o) => [o.id, o]));
    const nos = [...itens]
      // Ordem fixa, para um relato novo não trocar os outros de lugar. Água vem antes de energia: uma vai para cada lado
      .sort((a, b) => CATEGORIAS[a.categoria].ordem - CATEGORIAS[b.categoria].ordem || a.id.localeCompare(b.id))
      .map((o) => {
        const { x, y } = mapa.project([o.local.lat, o.local.lng], zoom);
        // Água e energia valem para o bairro inteiro, então são elas que cedem o lugar a quem tem ponto exato
        const cede = o.id === ativaId ? 0 : CATEGORIAS[o.categoria].modo === 'interrupcao' ? 4 : 1;
        return { id: o.id, x, y, raio: tamanhoPino(o) / 2 + 1, cede };
      });
    const semGrupo = zoom >= ZOOM_SEM_GRUPO;
    return espalhar(nos, { limite: semGrupo ? 400 : 44, raioGrupo: semGrupo ? null : TAMANHO_GRUPO / 2 + 2 }).map((l) => ({
      posicao: mapa.unproject([l.x, l.y], zoom),
      itens: l.ids.map((id) => porId.get(id)!),
    }));
  }, [mapa, itens, ativaId, zoom]);

  const aproximar = (dentro: Ocorrencia[]) => {
    const area = L.latLngBounds(dentro.map((o): [number, number] => [o.local.lat, o.local.lng]));
    const cabe = mapa.getBoundsZoom(area, false, L.point(MARGEM_GRUPO).multiplyBy(2));
    mapa.setView(area.getCenter(), Math.min(ZOOM_SEM_GRUPO, Math.max(cabe, mapa.getZoom() + 1)));
  };

  return lugares.map(({ posicao, itens: dentro }) => {
    const o = dentro[0];
    if (dentro.length > 1)
      return (
        <MarcadorAcessivel
          key={`grupo-${o.id}`}
          posicao={posicao}
          icone={iconeGrupo(dentro)}
          z={500}
          rotulo={`${dentro.length} problemas juntos. Aproximar o mapa para ver cada um.`}
          aoAbrir={() => aproximar(dentro)}
        />
      );
    return (
      <MarcadorDeProblema key={o.id} o={o} posicao={posicao} zoom={zoom} ativo={o.id === ativaId} aoAbrir={() => aoAbrir(o.id)} />
    );
  });
}

function MarcadorDeProblema(p: { o: ComId<Ocorrencia>; posicao: L.LatLng; zoom: number; ativo: boolean; aoAbrir: () => void }) {
  const mapa = useMap();
  const { o, posicao, zoom } = p;
  const real: [number, number] = [o.local.lat, o.local.lng];
  const cat = CATEGORIAS[o.categoria];
  // Só quem tem ponto exato ganha a linha: a posição de água e energia é a do bairro, não um lugar
  const saiu = cat.modo === 'local' && mapa.project(real, zoom).distanceTo(mapa.project(posicao, zoom)) > tamanhoPino(o) * 0.3;
  return (
    <>
      {saiu && (
        <>
          <Polyline positions={[real, posicao]} interactive={false} pathOptions={{ color: CORES.marinho, weight: 2 }} />
          <CircleMarker center={real} radius={4.5} interactive={false} pathOptions={{ color: '#fff', weight: 2, fillColor: cat.cor, fillOpacity: 1 }} />
        </>
      )}
      <MarcadorAcessivel
        posicao={posicao}
        icone={iconeOcorrencia(o, p.ativo)}
        z={p.ativo ? 10_000 : o.relatos}
        rotulo={`${cat.problema}, ${o.bairroNome}. ${rotuloStatus(o)}. ${frasePessoas(o.relatos)}.`}
        aoAbrir={p.aoAbrir}
      />
    </>
  );
}

let regua: CanvasRenderingContext2D | null | undefined;
/** Nome comprido quebra em duas linhas. A largura máxima é a mesma do estilo. */
function tamanhoDoNome(nome: string): { largura: number; altura: number } {
  regua ??= document.createElement('canvas').getContext('2d');
  if (regua) regua.font = '650 13px "Overpass Variable", sans-serif';
  const largura = (regua?.measureText(nome).width ?? nome.length * 7.5) + 13;
  return largura > 160 ? { largura: 160, altura: 38 } : { largura, altura: 23 };
}

export function PorBairro({ itens, aoAbrir }: { itens: { b: ComId<Bairro>; relatos: number; abertas: number }[]; aoAbrir: (id: string) => void }) {
  const mapa = useMap();
  const zoom = useZoom();
  const placas = useMemo(() => {
    const maior = Math.max(1, ...itens.map((x) => x.relatos));
    const lista = [...itens]
      .sort((a, b) => b.relatos - a.relatos || a.b.id.localeCompare(b.b.id))
      .map((x) => {
        const forca = Math.sqrt(x.relatos / maior);
        return { ...x, forca, t: Math.round(34 + forca * 26) };
      });
    const lugar = new Map(
      espalhar(
        lista.map(({ b, t, relatos }) => ({ id: b.id, ...pontos(mapa.project([b.centro.lat, b.centro.lng], zoom)), raio: t / 2 + 1, cede: 1 / relatos })),
        { limite: 60, raioGrupo: null },
      ).map((l) => [l.ids[0], l]),
    );
    const nomes = acomodarNomes(
      lista.map(({ b }) => ({ id: b.id, ...pontos(lugar.get(b.id)!), raio: lugar.get(b.id)!.raio, ...tamanhoDoNome(b.nome) })),
    );
    return lista.map((x) => {
      const l = lugar.get(x.b.id)!;
      return { ...x, posicao: mapa.unproject([l.x, l.y], zoom), lado: nomes.get(x.b.id) ?? null };
    });
  }, [mapa, itens, zoom]);

  return placas.map(({ b, relatos, abertas, forca, t, lado, posicao }) => (
    <MarcadorAcessivel
      key={b.id}
      posicao={posicao}
      icone={iconeBairro(b.nome, relatos, forca, t, lado)}
      z={relatos * 10}
      rotulo={`${b.nome}: ${plural(relatos, 'relato', 'relatos')} em ${plural(abertas, 'problema aberto', 'problemas abertos')}`}
      aoAbrir={() => aoAbrir(b.id)}
    />
  ));
}

const pontos = ({ x, y }: { x: number; y: number }) => ({ x, y });
