import { FirebaseError } from 'firebase/app';
import { httpsCallable } from 'firebase/functions';
import type {
  Administrador,
  ConfirmarEntrada,
  ConfirmarResposta,
  DenunciarEntrada,
  FotoEntrada,
  FotoResposta,
  InscricaoEntrada,
  ModerarEntrada,
  PedirBairroEntrada,
  PedirBairroResposta,
  RegistrarEntrada,
  RegistrarResposta,
} from '@shared/tipos';
import { functions } from './conexao';
import { lembrarRelato } from './meusRelatos';
import { garantirSessao } from './sessao';

function criar<E, R>(nome: string) {
  const f = httpsCallable<E, R>(functions, nome);
  return async (entrada: E): Promise<R> => {
    await garantirSessao();
    return (await f(entrada)).data;
  };
}

const registrar = criar<RegistrarEntrada, RegistrarResposta>('registrarOcorrencia');
export async function registrarOcorrencia(e: RegistrarEntrada): Promise<RegistrarResposta> {
  const r = await registrar(e);
  if (r.resultado !== 'parecida') lembrarRelato(e.cidadeId, r.ocorrenciaId);
  return r;
}
export const enviarFoto = criar<FotoEntrada, FotoResposta>('enviarFoto');
const confirmar = criar<ConfirmarEntrada, ConfirmarResposta>('confirmarOcorrencia');
export async function confirmarOcorrencia(e: ConfirmarEntrada): Promise<ConfirmarResposta> {
  const r = await confirmar(e);
  if (e.voto === 'continua') lembrarRelato(e.cidadeId, e.ocorrenciaId);
  return r;
}
export const denunciarOcorrencia = criar<DenunciarEntrada, { recebida: true }>('denunciarOcorrencia');
export const pedirBairro = criar<PedirBairroEntrada, PedirBairroResposta>('pedirBairro');
export const salvarInscricao = criar<InscricaoEntrada, { topicos: number }>('salvarInscricao');
export const cancelarInscricao = criar<{ cidadeId: string }, { cancelada: true }>('cancelarInscricao');
export const moderarOcorrencia = criar<ModerarEntrada, { ok: true }>('moderarOcorrencia');
export const lerFotoPendente = criar<{ cidadeId: string; ocorrenciaId: string; caminho: string }, { jpeg: string }>(
  'lerFotoPendente',
);
export const definirAdministrador = criar<
  Pick<Administrador, 'nome' | 'email' | 'papel' | 'cidades'>,
  { linkSenha: string | null }
>('definirAdministrador');
export const definirAparelhoAdmin = criar<{ token: string; ligado: boolean }, { aparelhoId: string }>('definirAparelhoAdmin');
export const removerAdministrador = criar<{ uid: string }, { ok: true }>('removerAdministrador');

/** As funções já respondem em português; aqui ficam só os erros que nascem no aparelho. */
export function mensagemErro(erro: unknown): string {
  if (erro instanceof FirebaseError) {
    if (!navigator.onLine || erro.code === 'functions/unavailable' || erro.code === 'auth/network-request-failed')
      return 'Sem conexão. Confira a internet e tente de novo.';
    if (erro.code === 'permission-denied') return 'Você não tem permissão para fazer isso.';
    if (erro.code === 'functions/deadline-exceeded') return 'Demorou demais para responder. Tente de novo.';
    // O SDK do Firebase acrescenta o número HTTP no fim, como " [400]"
    const mensagem = erro.message.replace(/\s*\[\d{3}\]$/, '');
    // Resposta automática do App Check, em inglês
    if (mensagem === 'Unauthenticated') return 'Não foi possível confirmar este aparelho. Recarregue a página e tente de novo.';
    if (erro.code.startsWith('functions/') && erro.code !== 'functions/internal' && mensagem) return mensagem;
  }
  return 'Algo deu errado. Tente de novo em instantes.';
}
