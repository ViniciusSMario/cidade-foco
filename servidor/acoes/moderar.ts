import { z } from 'zod';
import { CATEGORIAS } from '@shared/categorias';
import { aproximar, celula, dentroDosLimites } from '@shared/geo';
import { DIAS_REDE_SUSPENSA, perguntaAposRelato } from '@shared/regras';
import { MAX_DESCRICAO, limparDescricao } from '@shared/texto';
import { STATUS, STATUS_ATIVOS } from '@shared/tipos';
import { buscarCidade, deAdminDaCidade, idOcorrencia, ponto, slug } from '../base/acesso';
import { banco } from '../base/banco';
import { Erro, registrar } from '../base/erro';
import { apagarArquivo, apagarFotosDaOcorrencia } from '../base/fotos';
import { mudou } from '../base/fundo';
import { alterar, mudarStatus, prazoDosDados } from '../base/ocorrencias';

const caminho = z.string().max(120);
const esquema = z.object({
  cidadeId: slug,
  ocorrenciaId: idOcorrencia,
  acao: z.discriminatedUnion('tipo', [
    z.object({ tipo: z.literal('status'), status: z.enum(STATUS), nota: z.string().max(300).default('') }),
    z.object({ tipo: z.literal('visibilidade'), visivel: z.boolean() }),
    z.object({ tipo: z.literal('foto'), caminho, aprovar: z.boolean(), suspender: z.boolean().default(false) }),
    z.object({ tipo: z.literal('marcarFoto'), caminho, depois: z.boolean() }),
    z.object({ tipo: z.literal('removerFoto'), caminho }),
    z.object({ tipo: z.literal('editar'), descricao: z.string().max(MAX_DESCRICAO), bairroId: slug, local: ponto.optional() }),
    z.object({ tipo: z.literal('bloquearAutor'), redeTambem: z.boolean().default(false) }),
    z.object({ tipo: z.literal('excluir') }),
  ]),
});

export const moderarOcorrencia = deAdminDaCidade(esquema, async ({ cidadeId, ocorrenciaId: id, acao }, admin) => {
  const agora = Date.now();
  switch (acao.tipo) {
    case 'status':
      await alterar(cidadeId, id, async (tx, oc) => {
        if (oc.status === acao.status) return;
        const reabriu = !STATUS_ATIVOS.includes(oc.status) && STATUS_ATIVOS.includes(acao.status);
        await mudarStatus(tx, oc, acao.status, 'administracao', limparDescricao(acao.nota, { ocultarNumeroDaCasa: true }));
        if (!reabriu) return;
        // Reabrir zera os votos de "resolvido", para a contagem recomeçar
        await tx.mudar('UPDATE ocorrencias SET votos_resolvido = 0, ultimo_relato_em = ?, perguntar_em = ?, perguntada_em = NULL WHERE id = ?', [
          agora, perguntaAposRelato(oc, agora), id,
        ]);
        await tx.mudar('UPDATE confirmacoes SET resolvido = 0 WHERE ocorrencia_id = ?', [id]);
      });
      break;
    case 'visibilidade':
      await alterar(cidadeId, id, async (tx, oc) => {
        // Quem revisou decidiu: novas denúncias voltam para a fila, mas não tiram do ar sozinhas
        await tx.mudar('UPDATE ocorrencias SET visivel = ?, atualizada_em = ?, denuncias = ?, mantida = ? WHERE id = ?', [
          acao.visivel, agora, acao.visivel ? 0 : oc.denuncias, acao.visivel || oc.mantida, id,
        ]);
      });
      break;
    case 'foto': {
      await alterar(cidadeId, id, async (tx) => {
        const f = await tx.uma<{ uid: string | null }>('SELECT uid FROM fotos WHERE caminho = ? AND ocorrencia_id = ? AND aprovada = 0', [acao.caminho, id]);
        if (!f) throw new Erro('nao-encontrado', 'Esta foto já foi avaliada.');
        // Avaliada a foto, não há mais motivo para guardar de que aparelho ela veio
        if (acao.aprovar) return tx.mudar('UPDATE fotos SET aprovada = 1, uid = NULL WHERE caminho = ?', [acao.caminho]);
        if (acao.suspender) {
          if (!f.uid) throw new Erro('fora-de-hora', 'Não dá para saber de que aparelho veio esta foto. Recuse sem suspender.');
          // Uma suspensão que já exista, talvez também da internet, continua como está
          await tx.mudar('INSERT IGNORE INTO bloqueados (cidade_id, uid, ocorrencia_id, por, em, rede, rede_ate, apagar_em) VALUES (?)', [
            [cidadeId, f.uid, id, admin.id, agora, null, null, prazoDosDados(agora)],
          ]);
        }
        return tx.mudar('DELETE FROM fotos WHERE caminho = ?', [acao.caminho]);
      });
      if (!acao.aprovar) await apagarArquivo(acao.caminho);
      break;
    }
    case 'marcarFoto':
      await alterar(cidadeId, id, (tx) => tx.mudar('UPDATE fotos SET depois = ? WHERE caminho = ? AND ocorrencia_id = ?', [acao.depois, acao.caminho, id]));
      break;
    case 'removerFoto': {
      const { r } = await alterar(cidadeId, id, (tx) => tx.mudar('DELETE FROM fotos WHERE caminho = ? AND ocorrencia_id = ?', [acao.caminho, id]));
      if (!r) throw new Erro('nao-encontrado', 'Foto não encontrada.');
      await apagarArquivo(acao.caminho);
      break;
    }
    case 'editar': {
      const local = acao.local && aproximar(acao.local);
      if (local && !dentroDosLimites(local, (await buscarCidade(cidadeId))!.limites)) throw new Erro('dados-invalidos', 'O ponto marcado fica fora da cidade.');
      await alterar(cidadeId, id, async (tx, oc) => {
        const b = await tx.uma<{ nome: string }>('SELECT nome FROM bairros WHERE cidade_id = ? AND id = ?', [cidadeId, acao.bairroId]);
        if (!b) throw new Erro('dados-invalidos', 'Escolha um bairro da lista.');
        await tx.mudar('UPDATE ocorrencias SET descricao = ?, bairro_id = ?, bairro_nome = ?, atualizada_em = ? WHERE id = ?', [
          limparDescricao(acao.descricao, { ocultarNumeroDaCasa: true }), acao.bairroId, b.nome, agora, id,
        ]);
        if (local) {
          const soNoPonto = CATEGORIAS[oc.categoria].modo === 'interrupcao';
          // Os prazos de um ponto são mais longos que os do bairro
          await tx.mudar('UPDATE ocorrencias SET lat = ?, lng = ?, celula = ?, no_ponto = ?, perguntar_em = ? WHERE id = ?', [
            local.lat, local.lng, celula(local), soNoPonto, Math.max(oc.perguntarEm, perguntaAposRelato({ ...oc, noPonto: true }, oc.ultimoRelatoEm)), id,
          ]);
        }
      });
      break;
    }
    case 'bloquearAutor':
      await alterar(cidadeId, id, async (tx, oc) => {
        if (!oc.autorUid) throw new Erro('fora-de-hora', 'A ligação com quem relatou já foi apagada.');
        if (acao.redeTambem && !oc.autorRede)
          throw new Erro('fora-de-hora', 'Não dá mais para saber de que internet veio este relato. Suspenda só o aparelho.');
        const rede = acao.redeTambem ? oc.autorRede : null;
        await tx.mudar('REPLACE INTO bloqueados (cidade_id, uid, ocorrencia_id, por, em, rede, rede_ate, apagar_em) VALUES (?)', [
          [cidadeId, oc.autorUid, id, admin.id, agora, rede, rede && agora + DIAS_REDE_SUSPENSA * 86_400_000, prazoDosDados(agora)],
        ]);
        await tx.mudar('UPDATE ocorrencias SET visivel = 0, atualizada_em = ? WHERE id = ?', [agora, id]);
      });
      break;
    case 'excluir':
      if (!(await banco.mudar('DELETE FROM ocorrencias WHERE id = ? AND cidade_id = ?', [id, cidadeId])))
        throw new Erro('nao-encontrado', 'Ocorrência não encontrada.');
      await apagarFotosDaOcorrencia(id);
      mudou(cidadeId);
      break;
  }
  registrar('info', 'Moderação', { cidadeId, ocorrenciaId: id, acao: acao.tipo, por: admin.id });
  return { ok: true };
});
