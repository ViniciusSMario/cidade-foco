/** Erro com uma mensagem que a pessoa pode ler. */
export class Aviso extends Error {}
/** O pedido não chegou ou não voltou: vale tentar de novo. */
export class SemConexao extends Aviso {}
export class Recusa extends Aviso {
  constructor(
    readonly codigo: string,
    readonly http: number,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

export const mensagemErro = (erro: unknown): string =>
  erro instanceof Aviso ? erro.message : 'Algo deu errado. Tente de novo em instantes.';

const SEM_INTERNET = 'Sem conexão. Confira a internet e tente de novo.';

/** Devolve o texto da resposta. Quem chama decide se precisa interpretá-lo. */
export async function pedir(caminho: string, opcoes: RequestInit, segundos: number): Promise<string> {
  // iPhones anteriores ao iOS 16 não têm AbortSignal.timeout
  const signal = 'timeout' in AbortSignal ? AbortSignal.timeout(segundos * 1000) : undefined;
  let r: Response;
  let texto: string;
  try {
    r = await fetch(caminho, { credentials: 'same-origin', signal, ...opcoes });
    texto = await r.text();
  } catch {
    throw new SemConexao(SEM_INTERNET);
  }
  const ehJson = r.headers.get('content-type')?.includes('json');
  if (r.ok && ehJson) return texto;
  // Sem resposta do nosso servidor: a hospedagem está religando o site ou acima do limite
  if (!ehJson || r.status === 503) throw new SemConexao('O site não respondeu. Tente de novo em um minuto.');
  const { codigo = '', mensagem = '' } = JSON.parse(texto) as { codigo?: string; mensagem?: string };
  throw new Recusa(codigo, r.status, mensagem || 'Algo deu errado. Tente de novo em instantes.');
}
