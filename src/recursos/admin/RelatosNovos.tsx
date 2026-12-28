import { BellRing } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { tituloOcorrencia } from '@shared/texto';
import type { ComId, Ocorrencia } from '@shared/tipos';
import { useAvisar } from '@/componentes/Avisador';
import { Botao, Recado } from '@/componentes/basicos';
import { definirAparelhoAdmin } from '@/servidor/acoes';
import { AVISO_DE_MENTIRA, chaveAparelhoAdmin, idDoAparelho, pedirAparelho, verificarSuporte } from '@/servidor/avisos';
import { useLista } from '@/servidor/dados';
import { mensagemErro } from '@/servidor/pedir';
import { useAdmin } from './Admin';

/** Com o painel aberto, avisa na tela assim que um morador cria um relato, em qualquer aba do painel. */
export function RelatoChegando({ cidadeId }: { cidadeId: string }) {
  const avisar = useAvisar();
  const [desde] = useState(() => Date.now());
  const vistos = useRef(new Set<string>());
  const { dados } = useLista<ComId<Ocorrencia>>(`/api/painel/${cidadeId}/chegando?desde=${desde}`, 10_000);
  useEffect(() => {
    const novos = dados.filter((o) => !vistos.current.has(o.id));
    novos.forEach((o) => vistos.current.add(o.id));
    if (novos[0]) avisar(`Relato novo: ${tituloOcorrencia(novos[0]).toLowerCase()}, ${novos[0].bairroNome}.`);
  }, [dados, avisar]);
  return null;
}

const lerId = (chave: string) => {
  try {
    return localStorage.getItem(chave);
  } catch {
    return null;
  }
};

/** Liga a notificação de relato novo neste aparelho. Cada celular ou computador é ligado por conta própria. */
export function AvisoNesteAparelho() {
  const { admin, aparelhos, chaveAvisos } = useAdmin();
  const avisar = useAvisar();
  const chave = chaveAparelhoAdmin(admin.id);
  const [id, setId] = useState(() => lerId(chave));
  const ligado = id !== null && aparelhos.includes(id);
  const suporte = verificarSuporte();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  useEffect(() => {
    if (id === null || AVISO_DE_MENTIRA || suporte !== 'ok' || Notification.permission !== 'granted') return;
    // O navegador troca o endereço de avisos de tempos em tempos: grava o novo, senão eles parariam em silêncio
    const renovar = async () => {
      const aparelho = await pedirAparelho(chaveAvisos);
      if ((await idDoAparelho(aparelho)) === id && ligado) return;
      const { aparelhoId } = await definirAparelhoAdmin({ aparelho, ligado: true });
      localStorage.setItem(chave, aparelhoId);
      setId(aparelhoId);
    };
    void renovar().catch(() => undefined);
    // Uma vez, ao abrir o painel
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (suporte === 'nao') return null;

  const mudar = async (ligar: boolean) => {
    setErro('');
    setOcupado(true);
    try {
      const { aparelhoId } = await definirAparelhoAdmin({ aparelho: await pedirAparelho(chaveAvisos), ligado: ligar });
      if (ligar) localStorage.setItem(chave, aparelhoId);
      else localStorage.removeItem(chave);
      setId(ligar ? aparelhoId : null);
      avisar(ligar ? 'Pronto. Este aparelho avisa a cada relato novo.' : 'Aviso desligado neste aparelho.');
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="mb-4 rounded-lg bg-fundo px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="flex min-w-0 flex-1 basis-60 items-center gap-2.5">
          <BellRing className="size-5 shrink-0" aria-hidden="true" />
          <span>
            {ligado
              ? 'Este aparelho recebe uma notificação a cada relato novo.'
              : suporte === 'instalar'
                ? 'Para receber notificação de relato novo no iPhone, adicione o site à Tela de Início e entre no painel por lá.'
                : 'Receba uma notificação quando um morador criar um relato.'}
          </span>
        </p>
        {ligado ? (
          <Botao onClick={() => mudar(false)} ocupado={ocupado}>Desligar</Botao>
        ) : (
          suporte === 'ok' && <Botao tom="escuro" onClick={() => mudar(true)} ocupado={ocupado}>Ativar neste aparelho</Botao>
        )}
      </div>
      {AVISO_DE_MENTIRA && ligado && <p className="mt-1.5 text-sm text-tinta-2">Ambiente de teste: a notificação é registrada, mas não chega de verdade.</p>}
      {erro && <div className="mt-2"><Recado tom="erro">{erro}</Recado></div>}
    </div>
  );
}
