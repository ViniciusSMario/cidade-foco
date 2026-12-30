import { MapPin } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { CATEGORIAS, ROTULO_GRAVIDADE, ROTULO_SITUACAO, definicao, type CategoriaId } from '@shared/categorias';
import { DIAS_GUARDAR_AUTORIA, DIAS_REDE_SUSPENSA } from '@shared/regras';
import { MAX_DESCRICAO, plural, tituloOcorrencia } from '@shared/texto';
import {
  ROTULO_STATUS,
  STATUS,
  STATUS_ATIVOS,
  type ComId,
  type DetalheAdmin,
  type OcorrenciaAdmin,
  type Ponto,
  type StatusOcorrencia,
} from '@shared/tipos';
import { diaHora, haQuanto, useAgora } from '@/app/tempo';
import { Botao, CAMPO, Campo, Espera, Recado, SeloStatus, Vazio } from '@/componentes/basicos';
import { Miniatura } from '@/componentes/Galeria';
import { Losango } from '@/componentes/simbolos';
import { enviarFotoDoPainel } from '@/servidor/acoes';
import { useBusca, useLista } from '@/servidor/dados';
import { JuntarFotos } from '../fotos/JuntarFotos';
import { useCidadeAdmin } from './Admin';
import { FotoPendente } from './FotoPendente';
import { MapaPonto } from './MapaPonto';
import { Janela, Titulo } from './pecas';
import { AvisoNesteAparelho } from './RelatosNovos';
import { useModerar } from './useModerar';

const VISOES = {
  ativas: 'Abertas',
  denunciadas: 'Denunciadas',
  ocultas: 'Ocultas',
  resolvidas: 'Resolvidas',
  todas: 'Todas',
} as const;
type Visao = keyof typeof VISOES;

export function Ocorrencias() {
  const { cidade, bairros } = useCidadeAdmin();
  const agora = useAgora();
  const [visao, setVisao] = useState<Visao>('ativas');
  const [categoria, setCategoria] = useState<CategoriaId | ''>('');
  const [bairro, setBairro] = useState('');
  // No endereço, para a notificação de relato novo abrir direto nele
  const [params, setParams] = useSearchParams();
  const abertaId = params.get('ocorrencia');
  const setAbertaId = (id: string | null) => setParams(id ? { ocorrencia: id } : {}, { replace: true });
  const { dados, carregando, erro } = useLista<ComId<OcorrenciaAdmin>>(`/api/painel/${cidade.id}/ocorrencias?visao=${visao}`);
  const itens = dados.filter((o) => (!categoria || o.categoria === categoria) && (!bairro || o.bairroId === bairro));

  return (
    <>
      <Titulo sobre="Tudo o que os moradores enviaram, inclusive o que está oculto do público.">Ocorrências</Titulo>
      <AvisoNesteAparelho />
      <div className="mb-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <div className="col-span-2 flex flex-wrap rounded-lg bg-fundo p-1" role="group" aria-label="Quais ocorrências">
          {(Object.keys(VISOES) as Visao[]).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={visao === v}
              onClick={() => setVisao(v)}
              className={`min-h-11 flex-1 rounded-md px-3 pt-0.5 sm:min-h-9 font-bold ${visao === v ? 'bg-tinta text-white' : 'text-tinta-2 hover:text-tinta'}`}
            >
              {VISOES[v]}
            </button>
          ))}
        </div>
        <select aria-label="Categoria" value={categoria} onChange={(e) => setCategoria(e.target.value as CategoriaId | '')} className={`${CAMPO} sm:!w-auto`}>
          <option value="">Categorias</option>
          {cidade.categorias.map((c) => <option key={c} value={c}>{CATEGORIAS[c].nome}</option>)}
        </select>
        <select aria-label="Bairro" value={bairro} onChange={(e) => setBairro(e.target.value)} className={`${CAMPO} sm:!w-auto`}>
          <option value="">Bairros</option>
          {bairros.map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}
        </select>
      </div>

      {erro ? (
        <Recado tom="erro">Não foi possível carregar as ocorrências.</Recado>
      ) : carregando ? (
        <Espera />
      ) : !itens.length ? (
        <Vazio titulo="Nada por aqui">{visao === 'denunciadas' ? 'Nenhum morador denunciou relatos.' : 'Nenhuma ocorrência com estes filtros.'}</Vazio>
      ) : (
        <ul className="divide-y divide-linha border-y border-linha">
          {itens.map((o) => (
            <li key={o.id}>
              <button type="button" onClick={() => setAbertaId(o.id)} className="flex w-full items-center gap-3 px-1 py-3 text-left hover:bg-fundo">
                <Losango categoria={o.categoria} resolvido={!STATUS_ATIVOS.includes(o.status)} />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{tituloOcorrencia(o)}, {o.bairroNome}</span>
                  <span className="block truncate text-sm text-tinta-2">
                    Criada em {diaHora(o.criadaEm)}
                    <span className="hidden sm:inline">{o.descricao && `. ${o.descricao}`}</span>
                  </span>
                  <span className="block text-sm leading-snug text-tinta-2">
                    {plural(o.relatos, 'relato', 'relatos')}, o último {haQuanto(o.ultimoRelatoEm, agora)}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <SeloStatus oc={o} />
                  {!o.visivel && <Selo>Oculta</Selo>}
                  {o.denuncias > 0 && <Selo>{plural(o.denuncias, 'denúncia', 'denúncias')}</Selo>}
                  {o.fotosPendentes > 0 && <Selo>{plural(o.fotosPendentes, 'foto a analisar', 'fotos a analisar')}</Selo>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Janela aberta={abertaId !== null} aoFechar={() => setAbertaId(null)} titulo="Moderar ocorrência">
        {abertaId && <Moderar id={abertaId} aoSair={() => setAbertaId(null)} />}
      </Janela>
    </>
  );
}

const Selo = ({ children }: { children: React.ReactNode }) => (
  <span className="rounded border border-perigo px-1.5 pt-1 pb-0.5 text-[0.8125rem] leading-none font-bold text-perigo">{children}</span>
);

function Moderar({ id, aoSair }: { id: string; aoSair: () => void }) {
  const { cidade, bairros } = useCidadeAdmin();
  const { dados, carregando } = useBusca<DetalheAdmin>(`/api/painel/${cidade.id}/ocorrencia?id=${encodeURIComponent(id)}`);
  const o = dados?.ocorrencia;
  const { moderar, ocupado } = useModerar(cidade.id);
  const [status, setStatus] = useState<StatusOcorrencia>('aberta');
  const [nota, setNota] = useState('');
  const [descricao, setDescricao] = useState('');
  const [bairroId, setBairroId] = useState('');
  /** null = o mapa está fechado; igual ao do relato = aberto, sem mudança. */
  const [local, setLocal] = useState<Ponto | null>(null);
  const [confirmar, setConfirmar] = useState<'' | 'excluir' | 'bloquear'>('');
  const [redeTambem, setRedeTambem] = useState(false);

  useEffect(() => {
    if (!o) return;
    setStatus(o.status);
    setDescricao(o.descricao);
    setBairroId(o.bairroId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o?.status, o?.descricao, o?.bairroId]);

  if (carregando) return <Espera />;
  if (!dados || !o) return <Vazio titulo="Esta ocorrência foi excluída" />;
  const { autoria } = dados;
  const mexendo = ocupado !== '';
  const doBairro = definicao(o).modo === 'interrupcao';
  const mudouPonto = local !== null && local !== o.local;
  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <Losango categoria={o.categoria} tamanho={48} />
        <div>
          <p className="text-lg leading-tight font-extrabold">{tituloOcorrencia(o)}, {o.bairroNome}</p>
          <p className="text-tinta-2">
            {plural(o.relatos, 'relato', 'relatos')}, criada em {diaHora(o.criadaEm)}
            {o.gravidade && `. Gravidade ${ROTULO_GRAVIDADE[o.gravidade].nome.toLowerCase()}`}
            {o.situacoes.length > 0 && `. ${o.situacoes.map((s) => ROTULO_SITUACAO[s]).join(', ')}`}
          </p>
        </div>
      </div>

      {autoria.fotosPendentes.length > 0 && (
        <section>
          <h3 className="font-extrabold">Fotos a analisar</h3>
          <ul className="mt-2 grid gap-3 min-[26rem]:grid-cols-2">
            {autoria.fotosPendentes.map((f, i) => (
              <li key={f.caminho}>
                <FotoPendente ocorrenciaId={id} fotos={autoria.fotosPendentes} indice={i} moderar={moderar} ocupado={ocupado} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h3 className="font-extrabold">{o.visivel ? 'Fotos publicadas' : 'Fotos (fora do ar com o relato)'}</h3>
        {o.fotos.length > 0 && (
          <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {o.fotos.map((f, i) => (
              <li key={f.caminho}>
                <Miniatura fotos={o.fotos} indice={i} descricao={f.depois ? 'Foto de como ficou' : 'Foto do problema'} className="aspect-square" />
                <select
                  aria-label="O que a foto mostra"
                  value={f.depois ? 'depois' : 'antes'}
                  disabled={mexendo}
                  onChange={(e) => moderar(id, { tipo: 'marcarFoto', caminho: f.caminho, depois: e.target.value === 'depois' }, 'Foto atualizada.')}
                  className={`${CAMPO} mt-1.5`}
                >
                  <option value="antes">O problema</option>
                  <option value="depois">Como ficou</option>
                </select>
                <Botao tom="discreto" className="w-full px-1! text-sm" disabled={mexendo} onClick={() => moderar(id, { tipo: 'removerFoto', caminho: f.caminho }, 'Foto apagada.')}>Apagar</Botao>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          {([[false, 'Foto do problema'], [true, 'Foto de como ficou']] as const).map(([depois, rotulo]) => (
            <JuntarFotos
              key={rotulo}
              rotulo={rotulo}
              aviso="Entra no site na hora, sem passar pela análise."
              emAnalise={false}
              enviar={(jpeg) => enviarFotoDoPainel({ cidadeId: cidade.id, ocorrenciaId: id, jpeg, depois })}
            />
          ))}
        </div>
      </section>

      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await moderar(id, { tipo: 'status', status, nota }, 'Status atualizado.')) setNota('');
        }}
      >
        <Campo rotulo="Status">
          <select value={status} onChange={(e) => setStatus(e.target.value as StatusOcorrencia)} className={CAMPO}>
            {STATUS.map((s) => <option key={s} value={s}>{ROTULO_STATUS[s]}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Nota pública (opcional)" ajuda="Aparece no histórico da ocorrência.">
          <input value={nota} maxLength={300} onChange={(e) => setNota(e.target.value)} placeholder="Ex.: equipe da prefeitura programada para sexta" className={CAMPO} />
        </Campo>
        <Botao type="submit" tom="principal" ocupado={ocupado === `${id}:status`} disabled={mexendo || status === o.status}>Salvar status</Botao>
      </form>

      <form
        className="space-y-3 border-t border-linha pt-5"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await moderar(id, { tipo: 'editar', descricao, bairroId, local: mudouPonto ? local : undefined }, 'Relato corrigido.')) setLocal(null);
        }}
      >
        <Campo rotulo="Bairro">
          <select value={bairroId} onChange={(e) => setBairroId(e.target.value)} className={CAMPO}>
            {bairros.map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Descrição">
          <textarea rows={3} maxLength={MAX_DESCRICAO} value={descricao} onChange={(e) => setDescricao(e.target.value)} className={CAMPO} />
        </Campo>
        {local ? (
          <div>
            <p className="mb-1 font-bold">Ponto no mapa</p>
            <MapaPonto ponto={local} zoom={17} aoMudar={setLocal} />
            <p className="mt-1 text-sm text-tinta-2">
              Toque no lugar certo ou arraste o marcador.
              {doBairro && ` Ao salvar, o relato deixa de valer para o bairro todo e vira “${definicao({ ...o, noPonto: true }).problema}”.`}
            </p>
          </div>
        ) : (
          <Botao tom="discreto" className="-ml-4" onClick={() => setLocal(o.local)}>
            <MapPin className="size-5" aria-hidden="true" /> {doBairro ? 'É em um lugar só? Marcar o ponto' : 'Corrigir o ponto no mapa'}
          </Botao>
        )}
        <div className="flex gap-2">
          <Botao type="submit" ocupado={ocupado === `${id}:editar`} disabled={mexendo || (descricao === o.descricao && bairroId === o.bairroId && !mudouPonto)}>Salvar correção</Botao>
          {local && <Botao tom="discreto" onClick={() => setLocal(null)}>Cancelar</Botao>}
        </div>
      </form>

      {autoria.denuncias.length > 0 && (
        <section className="border-t border-linha pt-5">
          <h3 className="font-extrabold">Denúncias</h3>
          <ul className="mt-1 list-disc pl-5">
            {autoria.denuncias.map((d, i) => <li key={i}>{d.motivo} <span className="text-sm text-tinta-2">({diaHora(d.em)})</span></li>)}
          </ul>
        </section>
      )}

      <section className="border-t border-linha pt-5">
        <div className="flex flex-wrap gap-2">
          <Botao disabled={mexendo} onClick={() => moderar(id, { tipo: 'visibilidade', visivel: !o.visivel }, o.visivel ? 'Relato oculto do público.' : 'Relato visível de novo.')}>
            {o.visivel ? 'Ocultar do público' : 'Mostrar ao público'}
          </Botao>
          {autoria.temAutor && <Botao tom="perigo" disabled={mexendo} onClick={() => setConfirmar('bloquear')}>Suspender quem relatou</Botao>}
          <Botao tom="perigo" disabled={mexendo} onClick={() => setConfirmar('excluir')}>Excluir</Botao>
        </div>
        {confirmar && (
          <div className="mt-3 rounded-lg border border-perigo p-3" role="alert">
            <p className="font-semibold">
              {confirmar === 'excluir'
                ? 'Apaga o relato, as confirmações e as fotos. Não dá para desfazer. Para só tirar do ar, use "Ocultar do público".'
                : `Este aparelho fica ${DIAS_GUARDAR_AUTORIA} dias sem relatar nem confirmar nesta cidade, e este relato sai do ar. Quem limpa os dados do navegador consegue voltar.`}
            </p>
            {confirmar === 'bloquear' && (
              <label className="mt-2 flex cursor-pointer gap-2">
                <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-tinta" checked={redeTambem} onChange={(e) => setRedeTambem(e.target.checked)} />
                <span>
                  <span className="font-bold">Suspender também a internet, por {DIAS_REDE_SUSPENSA} dias</span>
                  <span className="block text-sm text-tinta-2">
                    Ninguém nessa rede cria relatos novos. Use só se a pessoa insistir: em alguns provedores, vários vizinhos dividem o mesmo endereço.
                  </span>
                </span>
              </label>
            )}
            <div className="mt-2 flex gap-2">
              <Botao
                tom="perigo"
                ocupado={mexendo}
                onClick={async () => {
                  const excluir = confirmar === 'excluir';
                  const ok = await moderar(
                    id,
                    excluir ? { tipo: 'excluir' } : { tipo: 'bloquearAutor', redeTambem },
                    excluir ? 'Relato excluído.' : redeTambem ? 'Envio suspenso para o aparelho e a internet dele.' : 'Envio suspenso para este aparelho.',
                  );
                  setConfirmar('');
                  if (ok && excluir) aoSair();
                }}
              >
                {confirmar === 'excluir' ? 'Excluir de vez' : 'Suspender'}
              </Botao>
              <Botao tom="discreto" onClick={() => setConfirmar('')}>Cancelar</Botao>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
