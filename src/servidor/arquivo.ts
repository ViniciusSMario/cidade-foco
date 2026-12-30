import { SemConexao, Recusa, type Aviso } from './pedir';

/** Busca um arquivo do painel inteiro, para poder entregá-lo ao menu do celular. */
export async function buscarArquivo(caminho: string, nome: string): Promise<File> {
  let r: Response;
  let conteudo: Blob;
  try {
    r = await fetch(caminho, { credentials: 'same-origin' });
    conteudo = await r.blob();
  } catch {
    throw new SemConexao('Sem conexão. Confira a internet e tente de novo.') satisfies Aviso;
  }
  if (r.ok) return new File([conteudo], nome, { type: conteudo.type.split(';')[0] });
  const { codigo = '', mensagem = '' } = await conteudo.text().then(JSON.parse).catch(() => ({}));
  throw new Recusa(codigo, r.status, mensagem || 'O site não respondeu. Tente de novo em um minuto.');
}

/**
 * No celular abre o menu de compartilhar (WhatsApp, e-mail, Arquivos). No atalho da tela de início, abrir o arquivo direto
 * deixaria a pessoa presa nele, sem botão de voltar. No computador, salva.
 * 'toque' = demorou, e o celular só abre o menu logo depois de um toque: é preciso pedir outro.
 */
export async function entregar(arquivo: File): Promise<'enviado' | 'salvo' | 'toque'> {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [arquivo] })) {
    try {
      await navigator.share({ files: [arquivo] });
    } catch (e) {
      if ((e as Error).name === 'NotAllowedError') return 'toque';
      if ((e as Error).name !== 'AbortError') throw e;
    }
    return 'enviado';
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(arquivo);
  a.download = arquivo.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return 'salvo';
}
