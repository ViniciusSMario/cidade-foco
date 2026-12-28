const env = import.meta.env;
export const URL_MAPA: string = env.VITE_MAPA_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const CREDITO: string =
  env.VITE_MAPA_CREDITO || '&copy; <a href="https://www.openstreetmap.org/copyright">colaboradores do OpenStreetMap</a>';
