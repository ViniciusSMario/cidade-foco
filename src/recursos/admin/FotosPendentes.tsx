import { limit, query, where } from 'firebase/firestore';
import { tituloOcorrencia } from '@shared/texto';
import type { Autoria, ComId, Ocorrencia } from '@shared/tipos';
import { Botao, Espera, Recado, Vazio } from '@/componentes/basicos';
import { col, useConsulta, useDocumento } from '@/firebase/dados';
import { useCidadeAdmin } from './Admin';
import { FotoPrivada } from './FotoPrivada';
import { Titulo } from './pecas';
import { useModerar } from './useModerar';

export function FotosPendentes() {
  const { cidade } = useCidadeAdmin();
  const { dados, carregando, erro } = useConsulta<Ocorrencia>(`admin/${cidade.id}/fotos`, () =>
    query(col<Ocorrencia>('cidades', cidade.id, 'ocorrencias'), where('fotosPendentes', '>', 0), limit(40)),
  );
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
          {dados.map((o) => <FotosDe key={o.id} o={o} />)}
        </ul>
      ) : (
        <Vazio titulo="Nenhuma foto esperando">Quando um morador enviar uma foto, ela aparece aqui.</Vazio>
      )}
    </>
  );
}

function FotosDe({ o }: { o: ComId<Ocorrencia> }) {
  const { dados: autoria } = useDocumento<Autoria>(`cidades/${o.cidadeId}/ocorrencias/${o.id}/privado/autoria`);
  const { moderar, ocupado } = useModerar(o.cidadeId);
  return autoria?.fotosPendentes.map((f) => (
    <li key={f.caminho}>
      <FotoPrivada cidadeId={o.cidadeId} ocorrenciaId={o.id} foto={f} className="aspect-4/3 w-full rounded-lg object-cover" />
      <p className="mt-2 font-bold">{tituloOcorrencia(o)}, {o.bairroNome}</p>
      {o.descricao && <p className="text-sm text-tinta-2">{o.descricao}</p>}
      <div className="mt-2 flex gap-2">
        <Botao tom="escuro" className="flex-1" disabled={ocupado !== ''} onClick={() => moderar(o.id, { tipo: 'foto', caminho: f.caminho, aprovar: true }, 'Foto publicada.')}>Aprovar</Botao>
        <Botao className="flex-1" disabled={ocupado !== ''} onClick={() => moderar(o.id, { tipo: 'foto', caminho: f.caminho, aprovar: false }, 'Foto recusada e apagada.')}>Recusar</Botao>
      </div>
    </li>
  ));
}
