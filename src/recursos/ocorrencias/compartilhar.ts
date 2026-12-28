import { CATEGORIAS } from '@shared/categorias';
import { frasePessoas } from '@shared/texto';
import type { Cidade, ComId, Ocorrencia } from '@shared/tipos';

export const linkOcorrencia = (o: ComId<Ocorrencia>) => `${location.origin}/${o.cidadeId}/ocorrencia/${o.id}`;
export const urlCartao = (o: ComId<Ocorrencia>) => `/cartao/${o.cidadeId}/${o.id}.png?v=${o.atualizadaEm.toMillis()}`;

export function textoCompartilhar(o: ComId<Ocorrencia>, cidade: Cidade): string {
  const cat = CATEGORIAS[o.categoria];
  if (o.status === 'resolvida')
    return `*${cat.rotuloResolvida}: ${o.bairroNome}*\n${cidade.nome}/${cidade.uf}\n\nVeja: ${linkOcorrencia(o)}`;
  const chamada = cat.modo === 'interrupcao' ? 'Está assim aí também? Confirme:' : 'Passou por lá? Confirme:';
  return `*${cat.problema}: ${o.bairroNome}*\n${frasePessoas(o.relatos)} em ${cidade.nome}/${cidade.uf}.\n\n${chamada} ${linkOcorrencia(o)}`;
}

export const linkWhatsApp = (texto: string) => `https://wa.me/?text=${encodeURIComponent(texto)}`;

/** Envia a imagem pelo menu do aparelho. Devolve false se o aparelho não aceita arquivos. */
export async function enviarCartao(o: ComId<Ocorrencia>, cidade: Cidade): Promise<boolean> {
  const r = await fetch(urlCartao(o));
  if (!r.ok) throw new Error('cartao');
  const arquivo = new File([await r.blob()], `cidade-infoco-${o.id}.png`, { type: 'image/png' });
  if (!navigator.canShare?.({ files: [arquivo] })) return false;
  try {
    await navigator.share({ files: [arquivo], text: textoCompartilhar(o, cidade) });
  } catch (e) {
    if ((e as Error).name !== 'AbortError') throw e;
  }
  return true;
}
