import { Link } from 'react-router';
import { tituloOcorrencia } from '@shared/texto';
import type { FotosDoRelato } from '@shared/tipos';
import { Espera, Recado, Vazio } from '@/componentes/basicos';
import { useLista } from '@/servidor/dados';
import { useCidadeAdmin } from './Admin';
import { FotoPendente } from './FotoPendente';
import { Titulo } from './pecas';
import { useModerar } from './useModerar';

export function FotosPendentes() {
  const { cidade } = useCidadeAdmin();
  const { dados, carregando, erro } = useLista<FotosDoRelato>(`/api/painel/${cidade.id}/fotos`);
  return (
    <>
      <Titulo sobre="Recuse fotos com rostos, placas de carro, fachadas com número ou que não mostrem o problema. Foto recusada é apagada.">
        Fotos a analisar
      </Titulo>
      {!cidade.fotosExigemAprovacao && <div className="mb-4"><Recado>Nesta cidade as fotos são publicadas sem análise. Mude em Bairros, no fim da página.</Recado></div>}
      {erro ? (
        <Recado tom="erro">Não foi possível carregar as fotos.</Recado>
      ) : carregando ? (
        <Espera />
      ) : dados.length ? (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {dados.map((r) => <FotosDe key={r.ocorrencia.id} ocorrencia={r.ocorrencia} pendentes={r.pendentes} />)}
        </ul>
      ) : (
        <Vazio titulo="Nenhuma foto esperando">Quando um morador enviar uma foto, no registro ou depois, ela aparece aqui.</Vazio>
      )}
    </>
  );
}

function FotosDe({ ocorrencia: o, pendentes }: FotosDoRelato) {
  const acoes = useModerar(o.cidadeId);
  return pendentes.map((f, i) => (
    <li key={f.caminho}>
      <Link to={`/admin/${o.cidadeId}?ocorrencia=${o.id}`} className="font-bold underline underline-offset-4">{tituloOcorrencia(o)}, {o.bairroNome}</Link>
      {o.descricao && <p className="text-sm text-tinta-2">{o.descricao}</p>}
      <div className="mt-2"><FotoPendente ocorrenciaId={o.id} fotos={pendentes} indice={i} {...acoes} /></div>
    </li>
  ));
}
