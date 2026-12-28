import L from 'leaflet';
import { useEffect } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import type { Ponto } from '@shared/tipos';
import { CREDITO, URL_MAPA } from '../mapa/camada';

const icone = L.divIcon({
  className: '',
  iconSize: [36, 36],
  iconAnchor: [18, 18],
  html: '<div class="pino" style="width:36px;height:36px;--cor:var(--color-amarelo)"><i></i></div>',
});

function Eventos({ ponto, aoMudar }: { ponto: Ponto; aoMudar: (p: Ponto) => void }) {
  const mapa = useMap();
  useMapEvents({ click: (e) => aoMudar({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  useEffect(() => {
    // Dentro de uma janela, o mapa nasce antes de ela abrir, sem tamanho: mede de novo e mantém o centro
    const o = new ResizeObserver(() => mapa.invalidateSize({ animate: false, pan: true }));
    o.observe(mapa.getContainer());
    return () => o.disconnect();
  }, [mapa]);
  useEffect(() => {
    if (!mapa.getBounds().contains(ponto)) mapa.setView(ponto);
  }, [mapa, ponto]);
  return null;
}

/** Mapa pequeno para escolher um ponto: clique ou arraste o marcador. */
export function MapaPonto(p: { ponto: Ponto; zoom?: number; aoMudar: (p: Ponto) => void }) {
  return (
    <div className="isolate h-64 overflow-hidden rounded-lg border border-tinta-3">
      <MapContainer center={p.ponto} zoom={p.zoom ?? 14} className="size-full">
        <TileLayer url={URL_MAPA} attribution={CREDITO} maxZoom={19} />
        <Eventos ponto={p.ponto} aoMudar={p.aoMudar} />
        <Marker
          position={p.ponto}
          icon={icone}
          draggable
          eventHandlers={{
            dragend: (e) => {
              const c = (e.target as L.Marker).getLatLng();
              p.aoMudar({ lat: c.lat, lng: c.lng });
            },
          }}
        />
      </MapContainer>
    </div>
  );
}
