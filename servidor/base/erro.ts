const HTTP = {
  'dados-invalidos': 400,
  'sem-sessao': 401,
  'sem-permissao': 403,
  'nao-encontrado': 404,
  'fora-de-hora': 409,
  'muitos-envios': 429,
  indisponivel: 503,
} as const;
export type CodigoErro = keyof typeof HTTP;

/** Erro com texto pronto para a pessoa ler. Qualquer outro vira "Algo deu errado" e fica só no registro do servidor. */
export class Erro extends Error {
  readonly http: number;
  constructor(
    readonly codigo: CodigoErro,
    mensagem: string,
  ) {
    super(mensagem);
    this.http = HTTP[codigo];
  }
}

export const registrar = (nivel: 'info' | 'warn' | 'error', mensagem: string, dados: object = {}) =>
  console[nivel](JSON.stringify({ em: new Date().toISOString(), nivel, mensagem, ...dados }));
