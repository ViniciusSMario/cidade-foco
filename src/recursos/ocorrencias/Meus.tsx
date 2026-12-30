import { DIAS_GUARDAR_AUTORIA } from '@shared/regras';
import { plural } from '@shared/texto';
import { STATUS_ATIVOS, type MeusRelatos } from '@shared/tipos';
import { useCidade } from '@/app/CidadeProvedor';
import { BotaoLink, Espera, Recado, Vazio } from '@/componentes/basicos';
import { useBusca } from '@/servidor/dados';
import { ListaOcorrencias } from './Lista';
import { PerguntaPendente } from './Pergunta';

type Meu = MeusRelatos['relatos'][number];
const aberto = (r: Meu) => STATUS_ATIVOS.includes(r.ocorrencia.status);

/** Tudo o que este aparelho registrou ou confirmou, aberto ou já fechado. */
export function Meus() {
  const { cidade } = useCidade();
  const { dados, carregando, erro, semConexao } = useBusca<MeusRelatos>(`/api/cidades/${cidade.id}/meus`, 30_000);
  const grupos = [
    { nome: 'Abertos', itens: dados?.relatos.filter(aberto) ?? [] },
    { nome: 'Já fechados', itens: dados?.relatos.filter((r) => !aberto(r)) ?? [] },
  ].filter((g) => g.itens.length > 0);

  return (
    <>
      <h1 className="text-2xl leading-tight font-extrabold">Meus relatos</h1>
      <p className="mt-1 mb-6 text-tinta-2">O que você registrou ou confirmou neste aparelho.</p>
      {semConexao || erro ? (
        <Recado tom="erro">Não foi possível buscar os seus relatos. Confira a internet.</Recado>
      ) : carregando ? (
        <Espera />
      ) : (
        <>
          <PerguntaPendente />
          {dados && dados.foraDoAr > 0 && (
            <div className="mb-6">
              <Recado>{plural(dados.foraDoAr, 'relato seu está', 'relatos seus estão')} fora do ar, em revisão pela administração.</Recado>
            </div>
          )}
          {grupos.map((g) => (
            <section key={g.nome} className="mb-8">
              <h2 className="text-lg font-extrabold">{g.nome} ({g.itens.length})</h2>
              <Grupo itens={g.itens} />
            </section>
          ))}
          {!grupos.length && (
            <Vazio titulo="Nenhum relato por aqui ainda">
              <p>O que você registrar ou confirmar aparece nesta página, para você acompanhar até acabar.</p>
              <BotaoLink to={`/${cidade.id}/registrar`} tom="principal" className="mt-3">Registrar problema</BotaoLink>
            </Vazio>
          )}
        </>
      )}
      <p className="mt-6 text-sm text-tinta-2">
        Só você vê esta lista. Como não há cadastro, ela é deste aparelho: some se você limpar os dados do navegador, e cada relato sai dela{' '}
        {DIAS_GUARDAR_AUTORIA} dias depois da sua última resposta. No iPhone, o site aberto no Safari e o da tela de início têm listas separadas.
      </p>
    </>
  );
}

function Grupo({ itens }: { itens: Meu[] }) {
  const porId = new Map(itens.map((r) => [r.ocorrencia.id, r]));
  return (
    <ListaOcorrencias
      itens={itens.map((r) => r.ocorrencia)}
      nota={(o) => {
        const { minha } = porId.get(o.id)!;
        const disse = minha.autor ? 'Você registrou' : minha.relatou ? 'Você confirmou' : 'Você avisou que acabou';
        return `${disse}${o.fotosPendentes ? `. ${plural(o.fotosPendentes, 'foto em análise', 'fotos em análise')}` : ''}`;
      }}
    />
  );
}
