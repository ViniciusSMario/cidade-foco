import { LISTA_CATEGORIAS, definicao } from '@shared/categorias';
import { STATUS_ATIVOS } from '@shared/tipos';
import { banco } from '../base/banco';
import { apagarArquivo } from '../base/fotos';
import { alterar, mudarStatus } from '../base/ocorrencias';

/**
 * Sem ninguém confirmando, o relato perde a validade. Vira "encerrada", nunca "resolvida",
 * porque ninguém disse que o problema acabou. Obras em andamento não expiram.
 */
export async function encerrarParadas(agora = Date.now()): Promise<number> {
  let total = 0;
  const grupos = LISTA_CATEGORIAS.flatMap(({ id, noPonto }) => (noPonto ? [false, true] : [true]).map((exato) => ({ categoria: id, noPonto: exato, separa: Boolean(noPonto) })));
  for (const { separa, ...tipo } of grupos) {
    const cat = definicao(tipo);
    const corte = agora - cat.horasSemRelato * 3_600_000;
    const paradas = await banco.linhas<{ id: string; cidade_id: string }>(
      `SELECT id, cidade_id FROM ocorrencias WHERE categoria = ? AND status IN (?) AND ultimo_relato_em < ? ${separa ? 'AND no_ponto = ?' : ''} LIMIT 200`,
      [cat.id, cat.modo === 'interrupcao' ? STATUS_ATIVOS : ['aberta'], corte, tipo.noPonto],
    );
    for (const p of paradas)
      await alterar(p.cidade_id, p.id, async (tx, oc) => {
        // Alguém pode ter confirmado, ou a administração corrigido o ponto, entre a busca e agora
        if (!STATUS_ATIVOS.includes(oc.status) || oc.ultimoRelatoEm >= corte || oc.noPonto !== tipo.noPonto) return;
        await mudarStatus(tx, oc, 'encerrada', 'prazo');
        total++;
      });
  }
  return total;
}

/** Cumpre os prazos da página de privacidade: apaga o que liga um relato a um aparelho e tudo o que venceu. */
export async function apagarVencidos(agora = Date.now()): Promise<void> {
  const vencidas = await banco.linhas<{ id: string }>('SELECT id FROM ocorrencias WHERE apagar_autoria_em <= ? LIMIT 500', [agora]);
  for (const { id } of vencidas) {
    const fotos = await banco.linhas<{ caminho: string }>('SELECT caminho FROM fotos WHERE ocorrencia_id = ? AND aprovada = 0', [id]);
    for (const f of fotos) await apagarArquivo(f.caminho);
    await banco.mudar('DELETE FROM fotos WHERE ocorrencia_id = ? AND aprovada = 0', [id]);
    await banco.mudar('DELETE FROM denuncias WHERE ocorrencia_id = ?', [id]);
    await banco.mudar('UPDATE ocorrencias SET autor_uid = NULL, autor_rede = NULL, apagar_autoria_em = NULL WHERE id = ? AND apagar_autoria_em <= ?', [id, agora]);
  }
  for (const [tabela, coluna] of [
    ['confirmacoes', 'apagar_em'], ['bloqueados', 'apagar_em'], ['pedidos_bairro', 'apagar_em'],
    ['perguntas', 'expira_em'], ['limites', 'expira_em'], ['sessoes', 'expira_em'], ['links_senha', 'expira_em'],
  ])
    await banco.mudar(`DELETE FROM ${tabela} WHERE ${coluna} <= ? LIMIT 5000`, [agora]);
  await banco.mudar('DELETE FROM avisos WHERE criado_em <= ? LIMIT 5000', [agora - 90 * 86_400_000]);
}
