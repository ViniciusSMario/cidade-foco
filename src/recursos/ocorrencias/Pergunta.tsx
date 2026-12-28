import { useState } from 'react';
import { CATEGORIAS } from '@shared/categorias';
import { devePerguntar } from '@shared/regras';
import { plural } from '@shared/texto';
import type { ComId, Confirmacao, ConfirmarEntrada, Inscricao, Ocorrencia } from '@shared/tipos';
import { useCidade } from '@/app/CidadeProvedor';
import { haQuanto, useAgora } from '@/app/tempo';
import { useAvisar } from '@/componentes/Avisador';
import { Botao, Recado } from '@/componentes/basicos';
import { Losango } from '@/componentes/simbolos';
import { confirmarOcorrencia, salvarInscricao } from '@/servidor/acoes';
import { pedirAparelho, verificarSuporte } from '@/servidor/avisos';
import { useBusca } from '@/servidor/dados';
import { useMeusRelatos } from '@/servidor/meusRelatos';
import { mensagemErro } from '@/servidor/pedir';

type Voto = ConfirmarEntrada['voto'];

export function useVotar(o: ComId<Ocorrencia>, relatei: boolean) {
  const avisar = useAvisar();
  const [ocupado, setOcupado] = useState<Voto | null>(null);
  const [erro, setErro] = useState('');
  const votar = async (voto: Voto) => {
    setErro('');
    setOcupado(voto);
    try {
      const r = await confirmarOcorrencia({ cidadeId: o.cidadeId, ocorrenciaId: o.id, voto });
      if (voto === 'continua') avisar(relatei ? 'Anotado. O relato continua no mapa.' : 'Seu relato foi somado.');
      else if (r.status === 'resolvida') avisar('Marcado como resolvido. Obrigado por avisar!');
      else avisar(`Anotado. ${r.faltam === 1 ? 'Falta mais uma pessoa' : `Faltam mais ${r.faltam} pessoas`} para fechar o relato.`);
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setOcupado(null);
    }
  };
  return { votar, ocupado, erro };
}

/** "A água já voltou?", com resposta em um toque. */
export function Pergunta({ o, minha, noInicio = false }: { o: ComId<Ocorrencia>; minha: Confirmacao; noInicio?: boolean }) {
  const cat = CATEGORIAS[o.categoria];
  const agora = useAgora();
  const { votar, ocupado, erro } = useVotar(o, true);
  const Titulo = noInicio ? 'h2' : 'p';
  return (
    <section aria-label="Pergunta sobre o seu relato" className="surgir rounded-lg p-4 ring-2 ring-tinta ring-inset">
      <div className="flex items-center gap-3">
        {noInicio && <Losango categoria={o.categoria} tamanho={44} />}
        <div className="min-w-0">
          <Titulo className="text-xl leading-tight font-extrabold">{cat.pergunta}</Titulo>
          <p className="mt-0.5 leading-snug text-tinta-2">
            {noInicio && `${o.bairroNome}. `}Você relatou {haQuanto(minha.em, agora)}.
            {o.votosResolvido > 0 && ` ${plural(o.votosResolvido, 'pessoa já disse', 'pessoas já disseram')} que sim.`}
          </p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Botao tom="principal" className="px-2!" ocupado={ocupado === 'resolvido'} disabled={ocupado !== null} onClick={() => votar('resolvido')}>
          {cat.acaoResolvido}
        </Botao>
        <Botao className="px-2!" ocupado={ocupado === 'continua'} disabled={ocupado !== null} onClick={() => votar('continua')}>
          Ainda não
        </Botao>
      </div>
      {erro && <div className="mt-3"><Recado tom="erro">{erro}</Recado></div>}
    </section>
  );
}

/** Quem relatou muita coisa responde aos poucos, sem empurrar a situação da cidade para longe. */
const JUNTAS = 3;

/** No início, o que a pessoa relatou e ainda não disse se acabou, do mais antigo para o mais novo. */
export function PerguntaPendente() {
  const { cidade, abertas } = useCidade();
  const agora = useAgora();
  const meus = useMeusRelatos(cidade.id);
  const minhasAbertas = abertas.filter((o) => meus.includes(o.id)).slice(0, 15);
  const ids = minhasAbertas.map((o) => o.id).sort().join(',');
  const { dados: minhas } = useBusca<Record<string, Confirmacao>>(ids ? `/api/minhas?ids=${ids}` : null, 60_000);
  const pendentes = minhasAbertas
    .map((o) => ({ o, minha: minhas?.[o.id] }))
    .filter((x): x is { o: ComId<Ocorrencia>; minha: Confirmacao } => devePerguntar(x.minha, x.o, agora))
    .sort((a, b) => a.minha.em - b.minha.em);
  if (!pendentes.length) return null;
  const depois = pendentes.length - JUNTAS;
  return (
    <div className="mb-6 space-y-3">
      {pendentes.slice(0, JUNTAS).map(({ o, minha }) => (
        <Pergunta key={o.id} o={o} minha={minha} noInicio />
      ))}
      {depois > 0 && (
        <p className="text-sm text-tinta-2">Depois destas, mais {plural(depois, 'pergunta', 'perguntas')} sobre o que você relatou.</p>
      )}
    </div>
  );
}

/** Para quem acabou de relatar: a pergunta vem até a pessoa, ninguém precisa voltar para conferir. */
export function ReceberPergunta() {
  const { cidade, chaveAvisos } = useCidade();
  const avisar = useAvisar();
  const { dados: inscricao, carregando } = useBusca<Inscricao>(`/api/cidades/${cidade.id}/inscricao`, 0);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  if (carregando || inscricao?.perguntas === false) return null;
  const ativar = async () => {
    setErro('');
    setOcupado(true);
    try {
      const aparelho = await pedirAparelho(chaveAvisos);
      await salvarInscricao({ cidadeId: cidade.id, aparelho, bairros: [], categorias: [], comunicados: false, perguntas: true });
      avisar('Combinado. A pergunta chega neste aparelho.');
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setOcupado(false);
    }
  };
  return (
    <div className="mt-3 rounded-lg bg-fundo p-4">
      <p>
        <strong>Não precisa voltar para conferir.</strong>{' '}
        {inscricao
          ? 'Daqui a um tempo, uma notificação pergunta se já acabou.'
          : 'Daqui a um tempo, perguntamos na página inicial se já acabou.'}
      </p>
      {!inscricao && verificarSuporte() === 'ok' && (
        <Botao className="mt-3 w-full" onClick={ativar} ocupado={ocupado}>Perguntar por notificação</Botao>
      )}
      {erro && <div className="mt-3"><Recado tom="erro">{erro}</Recado></div>}
    </div>
  );
}
