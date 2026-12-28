import type { Ponto } from '@shared/tipos';

/** A posição do aparelho é usada só aqui, na tela. Para água e energia ela nem é enviada. */
export function pegarPosicao(): Promise<Ponto> {
  return new Promise((ok, falha) => {
    if (!('geolocation' in navigator)) return falha(new Error('Este aparelho não informa a localização.'));
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }),
      (e) =>
        falha(
          new Error(
            e.code === e.PERMISSION_DENIED
              ? 'A localização está bloqueada para este site. Marque pelo mapa.'
              : 'Não foi possível achar sua localização. Marque pelo mapa.',
          ),
        ),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  });
}
