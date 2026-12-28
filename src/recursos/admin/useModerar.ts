import { useState } from 'react';
import type { ModerarEntrada } from '@shared/tipos';
import { useAvisar } from '@/componentes/Avisador';
import { moderarOcorrencia } from '@/servidor/acoes';
import { mensagemErro } from '@/servidor/pedir';

export function useModerar(cidadeId: string) {
  const avisar = useAvisar();
  const [ocupado, setOcupado] = useState('');
  const moderar = async (ocorrenciaId: string, acao: ModerarEntrada['acao'], feito: string): Promise<boolean> => {
    setOcupado(`${ocorrenciaId}:${acao.tipo}`);
    try {
      await moderarOcorrencia({ cidadeId, ocorrenciaId, acao });
      avisar(feito);
      return true;
    } catch (e) {
      avisar(mensagemErro(e));
      return false;
    } finally {
      setOcupado('');
    }
  };
  return { moderar, ocupado };
}
