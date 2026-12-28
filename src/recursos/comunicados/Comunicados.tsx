import { useCidade } from '@/app/CidadeProvedor';
import { Vazio } from '@/componentes/basicos';
import { PlacaOficial } from './PlacaOficial';

export function Comunicados() {
  const { cidade, bairros, comunicados } = useCidade();
  const nome = new Map(bairros.map((b) => [b.id, b.nome]));
  return (
    <>
      <h1 className="text-2xl leading-tight font-extrabold">Comunicados oficiais</h1>
      <p className="mt-1 text-tinta-2">
        Avisos de concessionárias e órgãos públicos, publicados pela administração do site. Os losangos do mapa são outra coisa:
        relatos de moradores, sem verificação oficial.
      </p>
      <div className="mt-5 space-y-4">
        {comunicados.map((c) => (
          <PlacaOficial key={c.id} c={c} bairros={c.bairros.map((b) => nome.get(b) ?? b)} />
        ))}
        {!comunicados.length && (
          <Vazio titulo="Nenhum comunicado no momento">
            Manutenções programadas e avisos oficiais de {cidade.nome} aparecem aqui.
          </Vazio>
        )}
      </div>
    </>
  );
}
