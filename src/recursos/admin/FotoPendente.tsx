import { useState } from 'react';
import { DIAS_GUARDAR_AUTORIA } from '@shared/regras';
import type { FotoPendente as Pendente } from '@shared/tipos';
import { Botao } from '@/componentes/basicos';
import { Miniatura } from '@/componentes/Galeria';
import type { useModerar } from './useModerar';

/** Uma foto à espera, com o que dá para fazer com ela. */
export function FotoPendente(p: { ocorrenciaId: string; fotos: Pendente[]; indice: number } & ReturnType<typeof useModerar>) {
  const f = p.fotos[p.indice];
  const [confirmar, setConfirmar] = useState(false);
  const ocupado = p.ocupado !== '';
  const avaliar = (aprovar: boolean, feito: string, suspender = false) =>
    p.moderar(p.ocorrenciaId, { tipo: 'foto', caminho: f.caminho, aprovar, suspender }, feito);
  return (
    <>
      <div className="relative">
        <Miniatura fotos={p.fotos} indice={p.indice} descricao={f.depois ? 'Foto de como ficou' : 'Foto do problema'} className="aspect-4/3" />
        <span className="pointer-events-none absolute top-2 left-2 rounded bg-tinta px-2 pt-1.5 pb-1 text-sm leading-none font-bold text-white">
          {f.depois ? 'Como ficou' : 'O problema'}
        </span>
      </div>
      <div className="mt-1.5 flex gap-1.5">
        <Botao tom="escuro" className="flex-1 px-2!" disabled={ocupado} onClick={() => avaliar(true, 'Foto publicada.')}>Aprovar</Botao>
        <Botao className="flex-1 px-2!" disabled={ocupado} onClick={() => avaliar(false, 'Foto recusada e apagada.')}>Recusar</Botao>
      </div>
      {f.temAutor &&
        (confirmar ? (
          <div className="mt-1.5 rounded-lg border border-perigo p-3" role="alert">
            <p className="font-semibold">Apaga a foto, e o aparelho que a mandou fica {DIAS_GUARDAR_AUTORIA} dias sem relatar, confirmar nem enviar fotos.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Botao tom="perigo" disabled={ocupado} onClick={() => avaliar(false, 'Foto apagada e envio suspenso neste aparelho.', true)}>Suspender</Botao>
              <Botao tom="discreto" onClick={() => setConfirmar(false)}>Cancelar</Botao>
            </div>
          </div>
        ) : (
          <Botao tom="discreto" className="w-full px-1! text-sm" disabled={ocupado} onClick={() => setConfirmar(true)}>Recusar e suspender quem enviou</Botao>
        ))}
    </>
  );
}
