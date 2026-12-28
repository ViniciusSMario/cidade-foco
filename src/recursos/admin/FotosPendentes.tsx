import { tituloOcorrencia } from '@shared/texto';
import type { FotosDoRelato } from '@shared/tipos';
import { Botao, Espera, Recado, Vazio } from '@/componentes/basicos';
import { useLista } from '@/servidor/dados';
import { urlFoto } from '../ocorrencias/Detalhe';
import { useCidadeAdmin } from './Admin';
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
        <Vazio titulo="Nenhuma foto esperando">Quando um morador enviar uma foto, ela aparece aqui.</Vazio>
      )}
    </>
  );
}

function FotosDe({ ocorrencia: o, pendentes }: FotosDoRelato) {
  const { moderar, ocupado } = useModerar(o.cidadeId);
  return pendentes.map((f) => (
    <li key={f.caminho}>
      <img src={urlFoto(f.caminho)} alt="Foto enviada no relato" className="aspect-4/3 w-full rounded-lg bg-fundo object-cover" />
      <p className="mt-2 font-bold">{tituloOcorrencia(o)}, {o.bairroNome}</p>
      {o.descricao && <p className="text-sm text-tinta-2">{o.descricao}</p>}
      <div className="mt-2 flex gap-2">
        <Botao tom="escuro" className="flex-1" disabled={ocupado !== ''} onClick={() => moderar(o.id, { tipo: 'foto', caminho: f.caminho, aprovar: true }, 'Foto publicada.')}>Aprovar</Botao>
        <Botao className="flex-1" disabled={ocupado !== ''} onClick={() => moderar(o.id, { tipo: 'foto', caminho: f.caminho, aprovar: false }, 'Foto recusada e apagada.')}>Recusar</Botao>
      </div>
    </li>
  ));
}
