import { Camera } from 'lucide-react';
import { useState } from 'react';
import type { FotoResposta } from '@shared/tipos';
import { useAvisar } from '@/componentes/Avisador';
import { Botao, FORMA, Recado, TONS } from '@/componentes/basicos';
import { enviarFotos, fraseFotosEnviadas } from './preparar';
import { EscolherFoto, SeletorFotos, useFotos } from './Seletor';

/** Junta fotos a um relato que já existe. O botão abre a câmera; escolhida a foto, a pessoa confere antes de enviar. */
export function JuntarFotos(p: { rotulo: string; aviso: string; emAnalise: boolean; enviar: (jpeg: string) => Promise<FotoResposta> }) {
  const avisar = useAvisar();
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const selecao = useFotos(setErro);
  const { fotos, escolher, limpar } = selecao;

  const enviar = async () => {
    setErro('');
    setOcupado(true);
    const { falhas, motivo } = await enviarFotos(fotos.map((f) => f.blob), p.enviar);
    setOcupado(false);
    if (falhas === fotos.length) return setErro(motivo);
    avisar(falhas ? `Nem todas as fotos chegaram. ${motivo}` : fraseFotosEnviadas(fotos.length, p.emAnalise));
    limpar();
  };

  const recado = erro && <div className="mt-2"><Recado tom="erro">{erro}</Recado></div>;
  if (!fotos.length)
    return (
      <>
        <EscolherFoto escolher={escolher} className={`${FORMA} ${TONS.contorno}`}>
          <Camera className="size-5" aria-hidden="true" /> {p.rotulo}
        </EscolherFoto>
        {recado}
      </>
    );
  return (
    <section className="w-full rounded-lg bg-fundo p-4" aria-label={p.rotulo}>
      <p className="mb-3 font-bold">{p.rotulo}</p>
      <SeletorFotos {...selecao} />
      <p className="mt-3 text-sm text-tinta-2">{p.aviso}</p>
      {recado}
      <div className="mt-3 flex gap-2">
        <Botao tom="principal" className="flex-1" ocupado={ocupado} onClick={enviar}>{ocupado ? 'Enviando' : fotos.length > 1 ? 'Enviar fotos' : 'Enviar foto'}</Botao>
        <Botao tom="discreto" disabled={ocupado} onClick={() => { limpar(); setErro(''); }}>Cancelar</Botao>
      </div>
    </section>
  );
}
