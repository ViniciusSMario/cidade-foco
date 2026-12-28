import { CATEGORIAS } from '@shared/categorias';
import { MAX_AVISOS_HORA } from '@shared/regras';
import { frasePessoas, horaBrasilia } from '@shared/texto';
import { STATUS_ATIVOS } from '@shared/tipos';
import { avisar, avisarAdmins } from '../base/avisos';
import { banco } from '../base/banco';
import { registrar } from '../base/erro';
import type { Interna } from '../base/ocorrencias';

const ativa = (o: Interna | null) => !!o && o.visivel && STATUS_ATIVOS.includes(o.status);

/** Decide quem avisar depois de cada mudança em um relato. antes = null quando ele acabou de nascer. */
export async function aoMudarOcorrencia(antes: Interna | null, depois: Interna): Promise<void> {
  const { cidadeId, id } = depois;
  const cat = CATEGORIAS[depois.categoria];
  const noPainel = `/admin/${cidadeId}?ocorrencia=${id}`;
  // O aviso aos moradores vem depois deste e não pode depender dele
  const aosAdmins = (m: { id: string; titulo: string; corpo: string }) =>
    avisarAdmins({ cidadeId, caminho: noPainel, ...m }).catch((erro) =>
      registrar('error', 'Falha ao avisar a administração', { id: m.id, erro: String(erro) }),
    );

  if (antes?.visivel && !depois.visivel && depois.denuncias > antes.denuncias)
    await aosAdmins({
      id: `${id}_escondida_${depois.denuncias}`,
      titulo: 'Relato saiu do ar por denúncias',
      corpo: `${cat.problema}, ${depois.bairroNome}. Confira se as denúncias procedem.`,
    });
  if (!depois.visivel) return;
  if (!antes)
    await aosAdmins({
      id: `${id}_admin`,
      titulo: `Relato novo: ${cat.problema.toLowerCase()}`,
      corpo: `${depois.bairroNome}, às ${horaBrasilia(depois.criadaEm)}.${depois.descricao ? ` ${depois.descricao.slice(0, 120)}` : ''}`,
    });

  const comum = {
    cidadeId,
    caminho: `/${cidadeId}/ocorrencia/${id}`,
    sobre: { bairroId: depois.bairroId, categoria: depois.categoria },
  };
  if (ativa(depois)) {
    const c = await banco.uma<{ n: number }>('SELECT relatos_para_avisar n FROM cidades WHERE id = ?', [cidadeId]);
    const minimo = c?.n ?? 2;
    const jaPassava = ativa(antes) && antes!.relatos >= minimo;
    if (depois.relatos >= minimo && !jaPassava)
      await avisar({
        ...comum,
        id: `${id}_nova`,
        titulo: `${cat.problema}: ${depois.bairroNome}`,
        corpo: `${frasePessoas(depois.relatos)}. Toque para ver ou confirmar.`,
        teto: { tipo: 'nova', ...MAX_AVISOS_HORA },
      });
  }
  if (antes && antes.status !== 'resolvida' && depois.status === 'resolvida')
    await avisar({
      ...comum,
      // A data entra no id porque a ocorrência pode ser reaberta e resolvida de novo
      id: `${id}_resolvida_${depois.resolvidaEm ?? 0}`,
      titulo: `${cat.rotuloResolvida}: ${depois.bairroNome}`,
      corpo: 'O problema que você acompanha foi marcado como resolvido.',
      teto: { tipo: 'resolvida', ...MAX_AVISOS_HORA },
    });
}
