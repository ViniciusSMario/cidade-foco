import type {
  Administrador, Aparelho, Bairro, Cidade, ComId, Comunicado, ConfirmarEntrada, ConfirmarResposta, Contato, DenunciarEntrada, FotoEntrada, FotoResposta,
  InscricaoEntrada, ModerarEntrada, PedirBairroEntrada, PedirBairroResposta, RegistrarEntrada, RegistrarResposta, VisitaEntrada,
} from '@shared/tipos';
import { EU, renovar, renovarTudo } from './dados';
import { lembrarRelato } from './meusRelatos';
import { pedir } from './pedir';

async function enviar<R>(acao: string, dados: object): Promise<R> {
  const opcoes = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados) };
  return JSON.parse(await pedir(`/api/${acao}`, opcoes, 110)) as R;
}
const criar =
  <E extends object, R = { ok: true }>(acao: string) =>
  async (e: E): Promise<R> => {
    const r = await enviar<R>(acao, e);
    renovarTudo();
    return r;
  };
type DaCidade<T> = T & { cidadeId: string };

/* ---------- Moradores ---------- */

const registrar = criar<RegistrarEntrada, RegistrarResposta>('registrarOcorrencia');
export async function registrarOcorrencia(e: RegistrarEntrada): Promise<RegistrarResposta> {
  const r = await registrar(e);
  if (r.resultado !== 'parecida') lembrarRelato(e.cidadeId, r.ocorrenciaId);
  return r;
}
export const enviarFoto = criar<FotoEntrada, FotoResposta>('enviarFoto');
/** De quem administra: já entra aprovada. */
export const enviarFotoDoPainel = criar<FotoEntrada, FotoResposta>('enviarFotoDoPainel');
const confirmar = criar<ConfirmarEntrada, ConfirmarResposta>('confirmarOcorrencia');
export async function confirmarOcorrencia(e: ConfirmarEntrada): Promise<ConfirmarResposta> {
  const r = await confirmar(e);
  if (e.voto === 'continua') lembrarRelato(e.cidadeId, e.ocorrenciaId);
  return r;
}
export const denunciarOcorrencia = criar<DenunciarEntrada>('denunciarOcorrencia');
export const pedirBairro = criar<PedirBairroEntrada, PedirBairroResposta>('pedirBairro');
export const salvarInscricao = criar<InscricaoEntrada>('salvarInscricao');
export const cancelarInscricao = criar<DaCidade<object>>('cancelarInscricao');
export const contarVisita = (e: VisitaEntrada) => enviar<{ ok: true }>('contarVisita', e);

/* ---------- Painel ---------- */

export const moderarOcorrencia = criar<ModerarEntrada>('moderarOcorrencia');
export const ajustarCidade = criar<DaCidade<Partial<Cidade>>>('ajustarCidade');
export const salvarCidade = criar<DaCidade<Cidade>>('salvarCidade');
export const salvarBairro = criar<DaCidade<ComId<Bairro>>>('salvarBairro');
export const apagarPedidoBairro = criar<DaCidade<{ id: string }>>('apagarPedidoBairro');
/** Sem id = telefone novo. */
export const salvarContato = criar<DaCidade<Contato & { id?: string }>>('salvarContato');
export const apagarContato = criar<DaCidade<{ id: string }>>('apagarContato');
export const salvarComunicado = criar<DaCidade<Omit<Comunicado, 'criadoEm'> & { id?: string }>, { id: string }>('salvarComunicado');
export const apagarComunicado = criar<DaCidade<{ id: string }>>('apagarComunicado');
export const definirAdministrador = criar<
  Pick<Administrador, 'nome' | 'email' | 'papel' | 'cidades'> & { novoLink?: boolean },
  { linkSenha: string | null }
>('definirAdministrador');
export const removerAdministrador = criar<{ uid: string }>('removerAdministrador');
export const definirAparelhoAdmin = criar<{ aparelho: Aparelho; ligado: boolean }, { aparelhoId: string }>('definirAparelhoAdmin');

/** A sessão do painel fica em um cookie que a página não consegue ler. Quem diz se ela existe é o servidor. */
const abrirPainel =
  <E extends object>(acao: string) =>
  async (e: E): Promise<void> => {
    await enviar(acao, e);
    await renovar(EU);
  };
export const entrar = abrirPainel<{ email: string; senha: string }>('entrar');
export const definirSenha = abrirPainel<{ chave: string; senha: string }>('definirSenha');
export const primeiroAcesso = abrirPainel<{ chave: string; nome: string; email: string; senha: string }>('primeiroAcesso');
export async function sairDoPainel(): Promise<void> {
  await enviar('sair', {});
  location.replace('/admin'); // recarrega, para nada ficar na memória da página
}
