import type { CategoriaId } from './categorias';

/** Desenhos em 24x24, usados no mapa, nas telas e no card do WhatsApp. `currentColor` = cor do traço. */
export const ICONES: Record<CategoriaId | 'resolvido' | 'oficial', string> = {
  agua: '<path fill="currentColor" d="M12 2.2c.6 2.9 2.3 5.2 4.3 7 2 1.700 3.200 3.700 3.200 5.900a7.500 7.500 0 0 1-15 0c0-2.200 1.200-4.200 3.200-5.900 2-1.800 3.700-4.100 4.300-7z"/>',
  energia:
    '<path fill="currentColor" d="M13.800 1.800 4.400 13.200c-.4.500 0 1.200.6 1.200h5.300l-1.500 7.300c-.1.700.7 1.100 1.200.6l9.600-11.500c.4-.5 0-1.200-.6-1.200h-5.400l1.400-7.200c.2-.7-.700-1.100-1.200-.6z"/>',
  buracos:
    '<path d="M7.500 2.500 2.500 21.500M16.500 2.500l5 19M12 2.500v3.600" fill="none" stroke="currentColor" stroke-width="2.500" stroke-linecap="round"/><path fill="currentColor" d="M7.200 14.600c.3-2.300 2.300-2.700 3.600-3.900 1.300-1.100 3.300-.3 3.900.9.500 1 2.300 1.400 2.300 3.200 0 2.200-2.200 3.400-4.900 3.400-2.900 0-5.200-1.300-4.900-3.600z"/>',
  terrenos:
    '<path d="M12 21.500V3.500M12 21.500c0-6-2.400-9.600-7-11.500M12 21.500c0-6 2.400-9.600 7-11.500M7 21.500c-.2-2.600-1.600-4.300-4-5M17 21.500c.2-2.600 1.600-4.300 4-5" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/>',
  lixo:
    '<path fill="currentColor" d="M8.300 2.300c1.200.7 2.400.7 3.700 0 1.300.7 2.500.7 3.700 0 .6-.3 1.200.3.9.9l-1.700 3.300H9.100L7.400 3.200c-.3-.6.300-1.200.9-.9zM9 8.200h6c3.300 1.900 5.600 5.400 5.600 8.900 0 3.300-3.200 4.900-8.600 4.900s-8.600-1.600-8.600-4.900c0-3.500 2.300-7 5.600-8.900z"/>',
  resolvido:
    '<path d="m4.500 12.800 4.800 4.700L19.500 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
  oficial:
    '<path d="M4 9.500v5h3.500l6.500 4v-13l-6.500 4zM17.500 9a4.200 4.200 0 0 1 0 6" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>',
};
