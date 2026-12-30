import { Camera, LocateFixed, MapPin, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  CATEGORIAS,
  GRAVIDADES,
  ROTULO_GRAVIDADE,
  ROTULO_SITUACAO,
  SITUACOES_TERRENO,
  definicao,
  ehCategoria,
  type CategoriaId,
  type Gravidade,
  type SituacaoTerreno,
} from '@shared/categorias';
import { dentroDosLimites, maisProximo } from '@shared/geo';
import { MAX_FOTOS } from '@shared/regras';
import { MAX_DESCRICAO, frasePessoas, limparDescricao } from '@shared/texto';
import type { ComId, Ocorrencia } from '@shared/tipos';
import { useCidade } from '@/app/CidadeProvedor';
import { haQuanto, useAgora } from '@/app/tempo';
import { useAvisar } from '@/componentes/Avisador';
import { Botao, BotaoLink, CAMPO, Campo, Recado } from '@/componentes/basicos';
import { Losango } from '@/componentes/simbolos';
import { confirmarOcorrencia, enviarFoto, registrarOcorrencia } from '@/servidor/acoes';
import { mensagemErro } from '@/servidor/pedir';
import { useControleMapa } from '../mapa/controle';
import { pegarPosicao } from '../mapa/posicao';
import { BairroQueFalta } from './BairroQueFalta';
import { emBase64, reduzir } from './fotos';

interface FotoLocal {
  id: string;
  blob: Blob;
  previa: string;
}

export function Registrar() {
  const { cidade, bairros, abertas } = useCidade();
  const [params] = useSearchParams();
  const navegar = useNavigate();
  const avisar = useAvisar();
  const { ponto, setPonto, setMarcando, focar } = useControleMapa();

  const inicial = params.get('categoria');
  const [categoria, setCategoria] = useState<CategoriaId | null>(
    ehCategoria(inicial) && cidade.categorias.includes(inicial) ? inicial : null,
  );
  // Água e energia: falta no bairro, falta em um lugar só (a praça, um poste) ou já voltou
  const [tipo, setTipo] = useState<'falta' | 'ponto' | 'voltou'>(params.get('tipo') === 'ponto' ? 'ponto' : 'falta');
  const [bairroId, setBairroId] = useState(params.get('bairro') ?? '');
  const [bairroNaMao, setBairroNaMao] = useState(false);
  const [gravidade, setGravidade] = useState<Gravidade | null>(null);
  const [situacoes, setSituacoes] = useState<SituacaoTerreno[]>([]);
  const [descricao, setDescricao] = useState('');
  const [fotos, setFotos] = useState<FotoLocal[]>([]);
  const [parecida, setParecida] = useState<{ id: string; m: number } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [erro, setErro] = useState('');
  const refErro = useRef<HTMLDivElement>(null);

  const cat = categoria && definicao({ categoria, noPonto: tipo === 'ponto' });
  const ehLocal = cat?.modo === 'local';
  const soNoPonto = ehLocal && Boolean(cat.noPonto);
  const jaAberta =
    cat?.modo === 'interrupcao' && bairroId
      ? abertas.find((o) => o.categoria === categoria && o.bairroId === bairroId && !o.noPonto)
      : undefined;

  useEffect(() => {
    setMarcando(ehLocal && cat ? { cor: cat.cor } : null);
    setPonto(null);
    return () => {
      setMarcando(null);
      setPonto(null);
    };
  }, [ehLocal, cat, setMarcando, setPonto]);

  // O bairro acompanha o ponto do mapa, até a pessoa escolher outro
  useEffect(() => {
    if (ehLocal && ponto && !bairroNaMao) setBairroId(maisProximo(ponto, bairros)?.id ?? '');
  }, [ehLocal, ponto, bairroNaMao, bairros]);

  // No celular o mapa surge no topo: leva a pessoa até ele
  useEffect(() => {
    if (ehLocal) scrollTo(0, 0);
  }, [ehLocal]);

  useEffect(() => setParecida(null), [ponto, categoria]);
  useEffect(() => {
    if (erro) refErro.current?.scrollIntoView({ block: 'center' });
  }, [erro]);
  const refFotos = useRef(fotos);
  refFotos.current = fotos;
  useEffect(() => () => refFotos.current.forEach((f) => URL.revokeObjectURL(f.previa)), []);

  const textoLimpo = useMemo(() => limparDescricao(descricao, { ocultarNumeroDaCasa: true }), [descricao]);
  const temDadoPessoal = textoLimpo.includes('[removido]');

  const usarPosicao = async () => {
    setErro('');
    setBuscando(true);
    try {
      const p = await pegarPosicao();
      if (!dentroDosLimites(p, cidade.limites)) throw new Error(`Você parece estar fora de ${cidade.nome}. Marque pelo mapa.`);
      if (ehLocal) {
        focar(p, 18);
        setPonto(p);
      } else {
        const b = maisProximo(p, bairros);
        if (b) {
          setBairroId(b.id);
          focar(b.centro, 15);
        }
      }
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setBuscando(false);
    }
  };

  const escolherBairro = (id: string) => {
    setBairroId(id);
    setBairroNaMao(true);
    const b = bairros.find((x) => x.id === id);
    // Com o ponto já marcado, trocar o bairro só corrige o nome: o mapa fica onde está
    if (b && !(ehLocal && ponto)) focar(b.centro, ehLocal ? 17 : 15);
  };

  const juntarFotos = async (arquivos: FileList | null) => {
    setErro('');
    try {
      for (const a of [...(arquivos ?? [])].slice(0, MAX_FOTOS - fotos.length)) {
        const blob = await reduzir(a);
        setFotos((l) => [...l, { id: crypto.randomUUID(), blob, previa: URL.createObjectURL(blob) }].slice(0, MAX_FOTOS));
      }
    } catch (e) {
      setErro((e as Error).message);
    }
  };

  const escolherCategoria = (c: CategoriaId | null) => {
    setCategoria(c);
    setTipo('falta');
    setErro('');
  };
  const escolherTipo = (t: typeof tipo) => {
    setTipo(t);
    setErro('');
    if (t !== 'ponto') return;
    // O bairro volta a acompanhar o ponto; se já havia um escolhido, o mapa começa por ele
    setBairroNaMao(false);
    const b = bairros.find((x) => x.id === bairroId);
    if (b) focar(b.centro, 17);
  };

  const abrir = (id: string) => navegar(`/${cidade.id}/ocorrencia/${id}`, { replace: true });

  /** O relato já está no mapa: a pessoa segue para ele enquanto as fotos vão. Se uma falhar, ele continua valendo. */
  const enviarFotos = async (ocorrenciaId: string, lista: FotoLocal[]) => {
    avisar(lista.length > 1 ? 'Relato publicado. Enviando as fotos...' : 'Relato publicado. Enviando a foto...');
    const envios = await Promise.allSettled(
      lista.map(async (f) => {
        const foto = { cidadeId: cidade.id, ocorrenciaId, jpeg: await emBase64(f.blob) };
        // Na rua a internet oscila: tenta mais uma vez antes de desistir
        return enviarFoto(foto).catch(() => new Promise((ok) => setTimeout(ok, 3000)).then(() => enviarFoto(foto)));
      }),
    );
    const falhas = envios.filter((x) => x.status === 'rejected').length;
    if (falhas) avisar(falhas === lista.length ? 'O relato ficou sem foto: o envio falhou.' : 'Nem todas as fotos chegaram.');
    else if (lista.length > 1) avisar(cidade.fotosExigemAprovacao ? 'Fotos recebidas. Elas aparecem depois da análise.' : 'Fotos publicadas.');
    else avisar(cidade.fotosExigemAprovacao ? 'Foto recebida. Ela aparece depois da análise.' : 'Foto publicada.');
  };

  const enviar = async (e: FormEvent | null, ehOutroProblema = false) => {
    e?.preventDefault();
    setErro('');
    if (!categoria || !cat) return;
    if (!bairroId) return setErro('Escolha o bairro.');
    if (ehLocal && !ponto) return setErro('Marque o local: aproxime e mova o mapa até o ponto do problema.');
    if (categoria === 'buracos' && !gravidade) return setErro('Informe a gravidade do buraco.');
    if (categoria === 'terrenos' && !situacoes.length) return setErro('Marque o que há no terreno.');

    setOcupado(true);
    try {
      if (!ehLocal && tipo === 'voltou') {
        if (!jaAberta) return setErro('Não há relato aberto neste bairro. Nada a fechar.');
        const r = await confirmarOcorrencia({ cidadeId: cidade.id, ocorrenciaId: jaAberta.id, voto: 'resolvido' });
        avisar(r.status === 'resolvida' ? 'Que bom! O relato foi fechado.' : 'Anotado. Com mais confirmações, o relato é fechado.');
        return abrir(jaAberta.id);
      }
      const r = await registrarOcorrencia({
        cidadeId: cidade.id,
        bairroId,
        categoria,
        descricao,
        gravidade: gravidade ?? undefined,
        situacoes,
        local: ehLocal && ponto ? ponto : undefined,
        noPonto: soNoPonto,
        ehOutroProblema,
      });
      if (r.resultado === 'parecida') return setParecida({ id: r.ocorrenciaId, m: r.distanciaM });
      if (r.resultado === 'somada')
        avisar(r.jaTinhaRelatado ? 'Você já tinha relatado este problema.' : `Somado: ${frasePessoas(r.relatos)}.`);
      else if (fotos.length) void enviarFotos(r.ocorrenciaId, fotos);
      else avisar('Relato publicado no mapa.');
      abrir(r.ocorrenciaId);
    } catch (x) {
      setErro(mensagemErro(x));
    } finally {
      setOcupado(false);
    }
  };

  const confirmarParecida = async (id: string) => {
    setOcupado(true);
    setErro('');
    try {
      await confirmarOcorrencia({ cidadeId: cidade.id, ocorrenciaId: id, voto: 'continua' });
      avisar('Seu relato foi somado ao que já existia.');
      abrir(id);
    } catch (x) {
      setErro(mensagemErro(x));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <form onSubmit={enviar} noValidate>
      <div className={ehLocal ? 'sr-only lado:not-sr-only' : ''}>
        <h1 className="text-2xl leading-tight font-extrabold">Registrar problema</h1>
        <p className="mt-1 text-tinta-2">Sem cadastro. Seu nome e seu endereço não são pedidos nem publicados.</p>
      </div>

      {/* No celular, com o mapa na tela, a escolha feita vira uma linha só e o formulário sobe para perto dele */}
      {ehLocal && categoria && (
        <div className="-mt-2 flex items-center gap-2.5 lado:hidden">
          <Losango categoria={categoria} tamanho={38} />
          <span className="flex-1 pt-0.5 text-xl leading-tight font-extrabold">{soNoPonto ? cat.problema : cat.nome}</span>
          <Botao tom="discreto" className="-mr-4" onClick={() => escolherCategoria(null)}>Trocar</Botao>
        </div>
      )}
      <fieldset className={`mt-5 ${ehLocal ? 'hidden lado:block' : ''}`}>
        <legend className="mb-2 font-bold">O que está acontecendo?</legend>
        <div className="grid grid-cols-2 gap-2">
          {cidade.categorias.map((c, i, l) => (
            <Opcao key={c} larga={l.length % 2 === 1 && i === l.length - 1} nome="categoria" marcada={categoria === c} aoMarcar={() => escolherCategoria(c)}>
              <span className="flex items-center gap-2">
                <Losango categoria={c} tamanho={38} />
                <span className="pt-0.5 leading-tight font-bold">{CATEGORIAS[c].nome}</span>
              </span>
            </Opcao>
          ))}
        </div>
      </fieldset>

      {cat && (
        <div key={cat.id} className={`surgir space-y-6 lado:mt-6 ${ehLocal ? 'mt-3' : 'mt-6'}`}>
          {cat.noPonto && (
            <fieldset className={ehLocal ? 'hidden lado:block' : ''}>
              <legend className="sr-only">Situação</legend>
              <div className="grid gap-2">
                <Opcao nome="tipo" marcada={tipo === 'falta'} aoMarcar={() => escolherTipo('falta')}>
                  <span className="font-bold">{CATEGORIAS[cat.id].acaoRelatar}</span>
                  <span className="block text-sm text-tinta-2">Em casa ou no bairro. No mapa aparece só o bairro</span>
                </Opcao>
                <Opcao nome="tipo" marcada={tipo === 'ponto'} aoMarcar={() => escolherTipo('ponto')}>
                  <span className="font-bold">{cat.noPonto.relatar}</span>
                  <span className="block text-sm text-tinta-2">{cat.noPonto.exemplo}. Você marca o ponto no mapa</span>
                </Opcao>
                <Opcao nome="tipo" marcada={tipo === 'voltou'} aoMarcar={() => escolherTipo('voltou')}>
                  <span className="font-bold">{cat.acaoResolvido}</span>
                </Opcao>
              </div>
            </fieldset>
          )}

          {ehLocal && (
            <section>
              <h2 className="font-bold">Onde fica?</h2>
              <p className="text-tinta-2">
                Mova o mapa até a ponta do marcador ficar sobre o local. O ponto publicado tem margem de cerca de 10 metros.
              </p>
              {soNoPonto && (
                <p className="mt-1 text-tinta-2">
                  <strong className="text-tinta">Não marque a sua casa.</strong> Se falta aí, volte e escolha “{CATEGORIAS[cat.id].acaoRelatar}”.
                </p>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                <Botao onClick={usarPosicao} ocupado={buscando}>
                  <LocateFixed className="size-5" aria-hidden="true" /> Estou no local
                </Botao>
                {ponto && (
                  <span className="inline-flex items-center gap-1 font-bold" role="status">
                    <MapPin className="size-4" aria-hidden="true" /> Local marcado
                  </span>
                )}
              </div>
            </section>
          )}

          <div>
            <Campo
              rotulo="Bairro"
              ajuda={ehLocal ? 'Sugerido pelo ponto do mapa. Corrija se não for este.' : 'Só o bairro aparece no mapa, nunca a sua casa.'}
            >
              <select value={bairroId} onChange={(e) => escolherBairro(e.target.value)} className={CAMPO}>
                <option value="">Escolha o bairro</option>
                {(['urbano', 'rural'] as const).map((t) => (
                  <optgroup key={t} label={t === 'urbano' ? 'Cidade' : 'Zona rural'}>
                    {bairros.filter((b) => b.tipo === t).map((b) => (
                      <option key={b.id} value={b.id}>{b.nome}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </Campo>
            {!ehLocal && (
              <Botao tom="discreto" className="-ml-4" onClick={usarPosicao} ocupado={buscando}>
                <LocateFixed className="size-5" aria-hidden="true" /> Achar meu bairro
              </Botao>
            )}
            <BairroQueFalta aoEscolher={escolherBairro} />
          </div>

          {!ehLocal && bairroId && <SituacaoDoBairro oc={jaAberta} voltou={tipo === 'voltou'} />}

          {categoria === 'buracos' && (
            <fieldset>
              <legend className="mb-2 font-bold">Qual a gravidade?</legend>
              <div className="grid gap-2">
                {GRAVIDADES.map((g) => (
                  <Opcao key={g} nome="gravidade" marcada={gravidade === g} aoMarcar={() => setGravidade(g)}>
                    <span className="font-bold">{ROTULO_GRAVIDADE[g].nome}</span>
                    <span className="block text-sm text-tinta-2">{ROTULO_GRAVIDADE[g].ajuda}</span>
                  </Opcao>
                ))}
              </div>
            </fieldset>
          )}

          {categoria === 'terrenos' && (
            <fieldset>
              <legend className="mb-2 font-bold">O que há no terreno?</legend>
              <div className="grid grid-cols-2 gap-2">
                {SITUACOES_TERRENO.map((s) => (
                  <Opcao
                    key={s}
                    varias
                    nome="situacoes"
                    marcada={situacoes.includes(s)}
                    aoMarcar={() => setSituacoes((l) => (l.includes(s) ? l.filter((x) => x !== s) : [...l, s]))}
                  >
                    <span className="font-bold">{ROTULO_SITUACAO[s]}</span>
                  </Opcao>
                ))}
              </div>
            </fieldset>
          )}

          {(ehLocal || (tipo === 'falta' && !jaAberta)) && (
            <section>
              <h2 className="font-bold">Fotos <span className="font-medium text-tinta-2">(opcional, até {MAX_FOTOS})</span></h2>
              <ul className="mt-2 flex flex-wrap gap-2">
                {fotos.map((f, i) => (
                  <li key={f.id} className="relative">
                    <img src={f.previa} alt={`Foto ${i + 1} escolhida`} className="size-24 rounded-lg object-cover" />
                    <button
                      type="button"
                      aria-label={`Tirar a foto ${i + 1}`}
                      onClick={() => { URL.revokeObjectURL(f.previa); setFotos((l) => l.filter((x) => x.id !== f.id)); }}
                      className="absolute -top-2 -right-2 grid size-8 place-items-center rounded-full bg-tinta text-white ring-2 ring-white"
                    >
                      <X className="size-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
                {fotos.length < MAX_FOTOS && (
                  <li>
                    <label className="grid size-24 cursor-pointer place-items-center content-center gap-1 rounded-lg border-2 border-dashed border-tinta-3 text-sm font-bold hover:border-tinta hover:bg-fundo has-focus-visible:outline-3 has-focus-visible:outline-tinta">
                      <Camera className="size-6" aria-hidden="true" /> Adicionar
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="sr-only"
                        onChange={(e) => { void juntarFotos(e.target.files); e.target.value = ''; }}
                      />
                    </label>
                  </li>
                )}
              </ul>
              <p className="mt-2 text-sm text-tinta-2">
                Evite pessoas{ehLocal ? '' : ', a frente da sua casa'} e placas de carro. {cidade.fotosExigemAprovacao && 'A foto aparece depois de uma análise.'}
              </p>
            </section>
          )}

          {(ehLocal || (tipo === 'falta' && !jaAberta)) && (
            <Campo rotulo="Detalhes (opcional)" ajuda="Não escreva nome, telefone nem o número da sua casa.">
              <textarea
                rows={3}
                maxLength={MAX_DESCRICAO}
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder={
                  soNoPonto ? 'Ex.: a praça do bairro, ao lado do parquinho' : ehLocal ? 'Ex.: em frente à praça, perto da faixa de pedestres' : 'Ex.: acabou por volta das 14h, a rua toda está sem'
                }
                className={CAMPO}
              />
            </Campo>
          )}
          {temDadoPessoal && (
            <Recado>
              Parece haver dado pessoal no texto. Ele será publicado assim: <strong className="text-tinta">{textoLimpo}</strong>
            </Recado>
          )}

          <div ref={refErro}>{erro && <Recado tom="erro">{erro}</Recado>}</div>

          {parecida ? (
            <Parecida
              oc={abertas.find((o) => o.id === parecida.id)}
              m={parecida.m}
              ocupado={ocupado}
              aoSomar={() => confirmarParecida(parecida.id)}
              aoInsistir={() => enviar(null, true)}
            />
          ) : (
            <div className="flex gap-2">
              <Botao type="submit" tom="principal" className="flex-1 text-lg" ocupado={ocupado} disabled={!ehLocal && tipo === 'voltou' && !jaAberta}>
                {!ehLocal && tipo === 'voltou' ? 'Avisar que voltou' : jaAberta ? 'Somar meu relato' : 'Publicar no mapa'}
              </Botao>
              <BotaoLink to={`/${cidade.id}`} tom="discreto">Cancelar</BotaoLink>
            </div>
          )}
          {/* Em outra aba, para não perder o que já foi preenchido */}
          <p className="-mt-3 text-sm text-tinta-2">
            Ao enviar, você concorda com os{' '}
            <Link to={`/${cidade.id}/termos`} target="_blank" className="font-bold text-tinta underline underline-offset-4">termos de uso</Link>.
          </p>
        </div>
      )}
      {!cat && erro && <div className="mt-4"><Recado tom="erro">{erro}</Recado></div>}
    </form>
  );
}

function Opcao(p: { nome: string; marcada: boolean; aoMarcar: () => void; varias?: boolean; larga?: boolean; children: ReactNode }) {
  return (
    <label className={`block min-h-11 cursor-pointer rounded-lg border border-tinta-3 px-3 py-2.5 leading-tight transition-colors hover:bg-fundo has-checked:border-tinta has-checked:bg-amarelo/25 has-checked:ring-2 has-checked:ring-tinta has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-tinta ${p.larga ? 'col-span-2' : ''}`}>
      <input type={p.varias ? 'checkbox' : 'radio'} name={p.nome} checked={p.marcada} onChange={p.aoMarcar} className="sr-only" />
      {p.children}
    </label>
  );
}

function SituacaoDoBairro({ oc, voltou }: { oc?: ComId<Ocorrencia>; voltou: boolean }) {
  const agora = useAgora();
  if (oc)
    return (
      <Recado>
        <strong className="text-tinta">{frasePessoas(oc.relatos)}</strong> isso neste bairro. O primeiro foi {haQuanto(oc.criadaEm, agora)}.{' '}
        {voltou ? 'Seu aviso ajuda a fechar o relato.' : 'O seu será somado.'}
      </Recado>
    );
  return voltou ? <Recado>Não há relato aberto neste bairro.</Recado> : null;
}

function Parecida(p: { oc?: ComId<Ocorrencia>; m: number; ocupado: boolean; aoSomar: () => void; aoInsistir: () => void }) {
  return (
    <section className="rounded-lg border-2 border-tinta bg-amarelo/25 p-4" role="alert">
      <h2 className="text-lg leading-tight font-extrabold">
        Já existe um relato {p.m < 5 ? 'neste ponto' : `a ${p.m} metros daqui`}
      </h2>
      {p.oc && (
        <p className="mt-1">
          {definicao(p.oc).problema} em {p.oc.bairroNome}. {frasePessoas(p.oc.relatos)}.
          {p.oc.descricao && <span className="mt-1 block text-tinta-2">{p.oc.descricao}</span>}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Botao tom="escuro" ocupado={p.ocupado} onClick={p.aoSomar}>É o mesmo, somar meu relato</Botao>
        <Botao disabled={p.ocupado} onClick={p.aoInsistir}>É outro problema</Botao>
      </div>
    </section>
  );
}
