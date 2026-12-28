import { Timestamp, limit, orderBy, query, where } from 'firebase/firestore';
import { BellRing } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { tituloOcorrencia } from '@shared/texto';
import type { AparelhoAdmin, Ocorrencia } from '@shared/tipos';
import { useAvisar } from '@/componentes/Avisador';
import { Botao, Recado } from '@/componentes/basicos';
import { chaveAparelhoAdmin, pedirToken, tokenTrocado, verificarSuporte, type Suporte } from '@/firebase/avisos';
import { definirAparelhoAdmin, mensagemErro } from '@/firebase/chamadas';
import { USAR_EMULADOR } from '@/firebase/conexao';
import { col, useConsulta, useDocumento } from '@/firebase/dados';
import { useAdmin } from './Admin';

/** Com o painel aberto, avisa na tela assim que um morador cria um relato, em qualquer aba do painel. */
export function RelatoChegando({ cidadeId }: { cidadeId: string }) {
  const avisar = useAvisar();
  const [desde] = useState(() => Timestamp.now());
  const vistos = useRef(new Set<string>());
  const { dados } = useConsulta<Ocorrencia>(`admin/${cidadeId}/chegando`, () =>
    query(col<Ocorrencia>('cidades', cidadeId, 'ocorrencias'), where('criadaEm', '>', desde), orderBy('criadaEm', 'desc'), limit(5)),
  );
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
  const { usuario } = useAdmin();
  const avisar = useAvisar();
  const chave = chaveAparelhoAdmin(usuario.uid);
  const [id, setId] = useState(() => lerId(chave));
  const { dados: ligado, carregando } = useDocumento<AparelhoAdmin>(id ? `administradores/${usuario.uid}/aparelhos/${id}` : null);
  const [suporte, setSuporte] = useState<Suporte | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  useEffect(() => void verificarSuporte().then(setSuporte), []);
  const tokenGravado = ligado?.token;
  useEffect(() => {
    if (!tokenGravado) return;
    // Se o navegador trocou o token, troca aqui também, senão os avisos parariam em silêncio
    const renovar = async () => {
      const token = await tokenTrocado(tokenGravado);
      if (!token) return;
      const { aparelhoId } = await definirAparelhoAdmin({ token, ligado: true });
      await definirAparelhoAdmin({ token: tokenGravado, ligado: false });
      localStorage.setItem(chave, aparelhoId);
      setId(aparelhoId);
    };
    void renovar().catch(() => undefined);
  }, [tokenGravado, chave]);
  if (carregando || suporte === null || (suporte === 'nao' && !ligado)) return null;

  const mudar = async (ligar: boolean) => {
    setErro('');
    setOcupado(true);
    try {
      const token = ligar ? await pedirToken() : ligado!.token;
      const { aparelhoId } = await definirAparelhoAdmin({ token, ligado: ligar });
      if (ligar) localStorage.setItem(chave, aparelhoId);
      else localStorage.removeItem(chave);
      setId(ligar ? aparelhoId : null);
      avisar(ligar ? 'Pronto. Este aparelho avisa a cada relato novo.' : 'Aviso desligado neste aparelho.');
    } catch (e) {
      setErro(e instanceof Error && e.constructor === Error ? e.message : mensagemErro(e));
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
                : suporte === 'sem-configuracao'
                  ? 'As notificações ainda não foram configuradas neste site.'
                  : 'Receba uma notificação quando um morador criar um relato.'}
          </span>
        </p>
        {ligado ? (
          <Botao onClick={() => mudar(false)} ocupado={ocupado}>Desligar</Botao>
        ) : (
          suporte === 'ok' && <Botao tom="escuro" onClick={() => mudar(true)} ocupado={ocupado}>Ativar neste aparelho</Botao>
        )}
      </div>
      {USAR_EMULADOR && ligado && <p className="mt-1.5 text-sm text-tinta-2">Ambiente de teste: a notificação é registrada, mas não chega de verdade.</p>}
      {erro && <div className="mt-2"><Recado tom="erro">{erro}</Recado></div>}
    </div>
  );
}
