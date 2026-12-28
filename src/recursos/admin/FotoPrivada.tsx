import { useEffect, useState } from 'react';
import type { Foto } from '@shared/tipos';
import { lerFotoPendente } from '@/firebase/chamadas';

/** Foto fora do ar (a analisar ou de relato oculto) não tem link: vem por uma função que confere quem está pedindo. */
export function FotoPrivada(p: { cidadeId: string; ocorrenciaId: string; foto: Foto; className?: string }) {
  const [url, setUrl] = useState('');
  const [falhou, setFalhou] = useState(false);
  const { caminho } = p.foto;
  useEffect(() => {
    let vivo = true;
    lerFotoPendente({ cidadeId: p.cidadeId, ocorrenciaId: p.ocorrenciaId, caminho }).then(
      (r) => vivo && setUrl(`data:image/jpeg;base64,${r.jpeg}`),
      () => vivo && setFalhou(true),
    );
    return () => {
      vivo = false;
    };
  }, [p.cidadeId, p.ocorrenciaId, caminho]);
  if (falhou) return <p className={`grid place-items-center bg-fundo p-3 text-sm text-tinta-2 ${p.className}`}>Não foi possível abrir a foto.</p>;
  return url ? <img src={url} alt="Foto enviada no relato" className={p.className} /> : <div className={`animate-pulse bg-fundo ${p.className}`} />;
}
