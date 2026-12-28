export const RAIZ: string;
export const DADOS: string;
interface Portas {
  site?: number;
  servidor: number;
  banco: number;
}
export const DEV: Portas;
export const TESTE: Portas;
export function variaveis(ambiente: 'desenvolvimento' | 'teste' | 'producao', portas: Portas, extras?: Record<string, string>): Record<string, string>;
export function esperarServidor(porta: number, segundos?: number): Promise<void>;
