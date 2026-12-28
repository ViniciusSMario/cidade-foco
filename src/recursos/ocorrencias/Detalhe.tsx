import { limit, orderBy, query } from 'firebase/firestore';
import { ArrowLeft, Copy, Flag, ImageDown, MessageCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { CATEGORIAS, ROTULO_GRAVIDADE, ROTULO_SITUACAO } from '@shared/categorias';
import { devePerguntar, votosNecessarios } from '@shared/regras';
import { frasePessoas, plural, tituloOcorrencia } from '@shared/texto';
import { STATUS_ATIVOS, type ComId, type Confirmacao, type EventoHistorico, type Ocorrencia } from '@shared/tipos';
import { useCidade } from '@/app/CidadeProvedor';
import { diaHora, haQuanto, useAgora } from '@/app/tempo';
import { useAvisar } from '@/componentes/Avisador';
import { Botao, BotaoLink, CAMPO, Espera, Recado, SeloStatus, Vazio } from '@/componentes/basicos';
import { Losango } from '@/componentes/simbolos';
import { Telefones, useContatos } from '@/componentes/Telefones';
import { denunciarOcorrencia, mensagemErro } from '@/firebase/chamadas';
import { urlFoto } from '@/firebase/conexao';
import { col, useConsulta, useDocumento } from '@/firebase/dados';
import { useUsuario } from '@/firebase/sessao';
import { useControleMapa } from '../mapa/controle';
import { enviarCartao, linkOcorrencia, linkWhatsApp, textoCompartilhar, urlCartao } from './compartilhar';
import { Pergunta, ReceberPergunta, useVotar } from './Pergunta';

export function Detalhe() {
  const { ocorrenciaId = '' } = useParams();
  const { cidade } = useCidade();
  const [params] = useSearchParams();
  const { focar } = useControleMapa();
  const { dados: o, carregando } = useDocumento<Ocorrencia>(`cidades/${cidade.id}/ocorrencias/${ocorrenciaId}`);

  const lat = o?.local.lat;
  const lng = o?.local.lng;
  const interrupcao = o && CATEGORIAS[o.categoria].modo === 'interrupcao';
  useEffect(() => {
    if (lat !== undefined && lng !== undefined) focar({ lat, lng }, interrupcao ? 15 : 17);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat, lng, interrupcao, ocorrenciaId]);

  const voltar = (
    <Link
      to={{ pathname: `/${cidade.id}`, search: params.toString() }}
      className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 font-bold text-tinta-2 hover:text-tinta"
    >
      <ArrowLeft className="size-5" aria-hidden="true" /> Voltar ao mapa
    </Link>
  );

  if (carregando) return <Espera texto="Abrindo o relato" />;
  if (!o)
    return (
      <>
        {voltar}
        <Vazio titulo="Este relato não está disponível">
          Ele pode ter sido removido pela moderação, ou o link está incompleto.
        </Vazio>
      </>
    );
  return (
    <article>
      {voltar}
      <Conteudo o={o} />
    </article>
  );
}

function Conteudo({ o }: { o: ComId<Ocorrencia> }) {
  const agora = useAgora();
  const cat = CATEGORIAS[o.categoria];
  const ativa = STATUS_ATIVOS.includes(o.status);
  return (
    <>
      <header className="mt-1 flex items-start gap-3">
        <Losango categoria={o.categoria} resolvido={!ativa} tamanho={56} />
        <div className="min-w-0 pt-1">
          <h1 className="text-2xl leading-tight font-extrabold">{tituloOcorrencia(o)}</h1>
          <p className="text-lg leading-snug text-tinta-2">{o.bairroNome}</p>
        </div>
      </header>

      <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1">
        <SeloStatus oc={o} />
        <strong>{frasePessoas(o.relatos)}</strong>
        <span className="text-tinta-2">último relato {haQuanto(o.ultimoRelatoEm, agora)}</span>
      </p>

      {o.gravidade && (
        <p className="mt-3">
          <strong>Gravidade {ROTULO_GRAVIDADE[o.gravidade].nome.toLowerCase()}.</strong>{' '}
          <span className="text-tinta-2">{ROTULO_GRAVIDADE[o.gravidade].ajuda}.</span>
        </p>
      )}
      {o.situacoes.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="O que há no terreno">
          {o.situacoes.map((s) => (
            <li key={s} className="rounded border border-tinta-3 px-2 pt-1 pb-0.5 text-sm font-semibold">
              {ROTULO_SITUACAO[s]}
            </li>
          ))}
        </ul>
      )}
      {o.descricao && <p className="mt-3 text-lg leading-snug break-words whitespace-pre-line">{o.descricao}</p>}

      {o.fotos.length > 0 && (
        <ul className="mt-4 grid grid-cols-2 gap-2">
          {o.fotos.map((f, i) => (
            <li key={f.caminho} className="first:col-span-2">
              <a href={urlFoto(f.caminho)} target="_blank" rel="noreferrer">
                <img
                  src={urlFoto(f.caminho)}
                  width={f.largura}
                  height={f.altura}
                  loading="lazy"
                  alt={`Foto ${i + 1} do relato: ${cat.problema.toLowerCase()} em ${o.bairroNome}`}
                  className="max-h-80 w-full rounded-lg bg-fundo object-cover"
                />
              </a>
            </li>
          ))}
        </ul>
      )}
      {o.fotosPendentes > 0 && (
        <p className="mt-3 text-sm text-tinta-2">
          {plural(o.fotosPendentes, 'foto aguardando análise', 'fotos aguardando análise')} antes de aparecer aqui.
        </p>
      )}

      {ativa ? <Votar o={o} /> : <Fechada o={o} />}
      {ativa && <QuemResolve o={o} />}
      <Compartilhar o={o} />
      <Historico o={o} />
      {ativa && <Denunciar o={o} />}
    </>
  );
}

function Votar({ o }: { o: ComId<Ocorrencia> }) {
  const cat = CATEGORIAS[o.categoria];
  const usuario = useUsuario();
  const agora = useAgora();
  const minha = useDocumento<Confirmacao>(
    usuario ? `cidades/${o.cidadeId}/ocorrencias/${o.id}/confirmacoes/${usuario.uid}` : null,
  ).dados;
  const relatei = Boolean(minha?.relatou && !minha.resolvido);
  const disseResolvido = Boolean(minha?.resolvido);
  const { votar, ocupado, erro } = useVotar(o, relatei);
  const precisa = votosNecessarios(o.relatos);

  if (minha && devePerguntar(minha, o, agora)) return <div className="mt-6"><Pergunta o={o} minha={minha} /></div>;
  return (
    <section className="mt-6" aria-label="Confirmar este relato">
      <div className="grid grid-cols-2 gap-2">
        <Botao tom="principal" ocupado={ocupado === 'continua'} disabled={relatei || ocupado !== null} onClick={() => votar('continua')}>
          {relatei ? 'Você já relatou' : cat.acaoRelatar}
        </Botao>
        <Botao ocupado={ocupado === 'resolvido'} disabled={disseResolvido || ocupado !== null} onClick={() => votar('resolvido')}>
          {disseResolvido ? 'Você avisou que acabou' : cat.acaoResolvido}
        </Botao>
      </div>
      {o.votosResolvido > 0 && (
        <p className="mt-2 text-sm text-tinta-2">
          {plural(o.votosResolvido, 'pessoa disse', 'pessoas disseram')} que foi resolvido. Com {precisa}, de casas diferentes, o relato é fechado.
        </p>
      )}
      {erro && <div className="mt-3"><Recado tom="erro">{erro}</Recado></div>}
      {relatei && <ReceberPergunta />}
    </section>
  );
}

function Fechada({ o }: { o: ComId<Ocorrencia> }) {
  return (
    <div className="mt-6 rounded-lg bg-fundo p-4">
      <p>
        {o.status === 'resolvida'
          ? `Fechado em ${diaHora(o.resolvidaEm ?? o.atualizadaEm)}.`
          : 'Ninguém confirmou este relato nos últimos tempos, então ele saiu do mapa. Isso não quer dizer que foi resolvido.'}
      </p>
      <BotaoLink to={`/${o.cidadeId}/registrar?categoria=${o.categoria}&bairro=${o.bairroId}`} className="mt-3">
        O problema voltou
      </BotaoLink>
    </div>
  );
}

function QuemResolve({ o }: { o: ComId<Ocorrencia> }) {
  const contatos = useContatos(o.cidadeId).filter((c) => c.categorias.includes(o.categoria));
  if (!contatos.length) return null;
  return (
    <section className="mt-8">
      <h2 className="text-lg font-extrabold">Avise também quem resolve</h2>
      <p className="mt-1 text-tinta-2">O relato avisa os vizinhos, mas não abre chamado. Ligue para pedir o conserto:</p>
      <Telefones contatos={contatos} />
    </section>
  );
}

function Compartilhar({ o }: { o: ComId<Ocorrencia> }) {
  const { cidade } = useCidade();
  const avisar = useAvisar();
  const [semCartao, setSemCartao] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const texto = textoCompartilhar(o, cidade);

  const imagem = async () => {
    setOcupado(true);
    try {
      if (await enviarCartao(o, cidade)) return;
      // Computador sem menu de compartilhar: baixa a imagem
      const a = document.createElement('a');
      a.href = urlCartao(o);
      a.download = `cidade-infoco-${o.bairroId}.png`;
      a.click();
      avisar('Imagem salva. Agora é só anexar na conversa.');
    } catch {
      avisar('Não foi possível gerar a imagem agora.');
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section className="mt-8">
      <h2 className="text-lg font-extrabold">Avise seus vizinhos</h2>
      {!semCartao && (
        <img
          src={urlCartao(o)}
          alt="Card do relato para enviar no WhatsApp"
          width={1200}
          height={630}
          className="mt-2 w-full rounded-lg bg-fundo ring-1 ring-linha"
          onError={() => setSemCartao(true)}
        />
      )}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <a
          href={linkWhatsApp(texto)}
          target="_blank"
          rel="noreferrer"
          className="col-span-2 inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-tinta px-4 pt-0.5 font-bold whitespace-nowrap text-white hover:bg-black"
        >
          <MessageCircle className="size-5" aria-hidden="true" /> Enviar no WhatsApp
        </a>
        {!semCartao && (
          <Botao onClick={imagem} ocupado={ocupado}>
            <ImageDown className="size-5" aria-hidden="true" /> Imagem
          </Botao>
        )}
        <Botao
          onClick={() =>
            navigator.clipboard.writeText(linkOcorrencia(o)).then(
              () => avisar('Link copiado.'),
              () => avisar('Não foi possível copiar o link.'),
            )
          }
        >
          <Copy className="size-5" aria-hidden="true" /> Link
        </Botao>
      </div>
    </section>
  );
}

const ORIGEM = { moradores: 'pelos moradores', administracao: 'pela administração', prazo: 'por falta de novos relatos' };

function Historico({ o }: { o: ComId<Ocorrencia> }) {
  const caminho = ['cidades', o.cidadeId, 'ocorrencias', o.id, 'historico'] as const;
  const { dados } = useConsulta<EventoHistorico>(`${caminho.join('/')}@${o.status}`, () =>
    query(col<EventoHistorico>(...caminho), orderBy('em', 'desc'), limit(50)),
  );
  if (!dados.length) return null;
  const frase = (h: EventoHistorico) =>
    h.de === null
      ? 'Relatado por um morador'
      : `${{ aberta: 'Reaberto', em_andamento: 'Em andamento', resolvida: 'Marcado como resolvido', encerrada: 'Encerrado' }[h.para]}${h.para === 'em_andamento' ? ', informado' : ''} ${ORIGEM[h.origem]}`;
  return (
    <section className="mt-8">
      <h2 className="text-lg font-extrabold">O que já aconteceu</h2>
      <ol className="mt-2 border-l-2 border-tinta">
        {dados.map((h) => (
          <li key={h.id} className="relative pb-3 pl-5 last:pb-0">
            <span className="absolute top-1.5 -left-[7px] size-3 rotate-45 rounded-[2px] bg-tinta" aria-hidden="true" />
            <span className="font-bold">{frase(h)}</span>
            <span className="block text-sm text-tinta-2">{diaHora(h.em)}</span>
            {h.nota && <span className="block">{h.nota}</span>}
          </li>
        ))}
      </ol>
    </section>
  );
}

function Denunciar({ o }: { o: ComId<Ocorrencia> }) {
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [estado, setEstado] = useState<'' | 'enviando' | 'feito'>('');
  const [erro, setErro] = useState('');
  if (estado === 'feito') return <div className="mt-8"><Recado>Denúncia recebida. A administração vai revisar este relato.</Recado></div>;
  if (!aberto)
    return (
      <Botao tom="discreto" className="mt-6 -ml-4" onClick={() => setAberto(true)}>
        <Flag className="size-4" aria-hidden="true" /> Denunciar este relato
      </Botao>
    );
  return (
    <form
      className="mt-8 rounded-lg bg-fundo p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setErro('');
        setEstado('enviando');
        try {
          await denunciarOcorrencia({ cidadeId: o.cidadeId, ocorrenciaId: o.id, motivo });
          setEstado('feito');
        } catch (x) {
          setErro(mensagemErro(x));
          setEstado('');
        }
      }}
    >
      <label className="block font-bold">
        O que há de errado com este relato?
        <textarea
          required
          minLength={3}
          maxLength={300}
          rows={2}
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder="Ex.: não existe esse problema, expõe uma pessoa"
          className={`${CAMPO} mt-1 font-normal`}
        />
      </label>
      {erro && <div className="mt-2"><Recado tom="erro">{erro}</Recado></div>}
      <div className="mt-3 flex gap-2">
        <Botao type="submit" tom="escuro" ocupado={estado === 'enviando'}>Enviar denúncia</Botao>
        <Botao tom="discreto" onClick={() => setAberto(false)}>Cancelar</Botao>
      </div>
    </form>
  );
}
