import { useId } from 'react';
import { CATEGORIAS, type CategoriaId } from '@shared/categorias';
import { ICONES } from '@shared/icones';
import { CAIXA_SIMBOLO, CORES, NOME, nomeEmLinha, nomeEmpilhado, simboloCompleto, simboloSimples } from '@shared/marca';

export function Icone({ nome, className }: { nome: keyof typeof ICONES; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONES[nome] }} />
  );
}

/** O losango das placas de advertência: em todo o site, significa "relato de morador". */
export function Losango(p: { categoria: CategoriaId; resolvido?: boolean; tamanho?: number }) {
  const t = p.tamanho ?? 40;
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: t, height: t }} aria-hidden="true">
      <span
        className="absolute inset-[14.6%] rotate-45 rounded-[18%]"
        style={
          p.resolvido
            ? { background: '#fff', boxShadow: 'inset 0 0 0 2px var(--color-tinta)' }
            : { background: CATEGORIAS[p.categoria].cor }
        }
      />
      <Icone nome={p.resolvido ? 'resolvido' : p.categoria} className={`relative size-1/2 ${p.resolvido ? 'text-tinta' : 'text-white'}`} />
    </span>
  );
}

/** O símbolo sem as ruas, que só aparecem em tamanho grande. `negativo`: sobre fundo marinho, o canto marinho vira branco. */
export function Marca({ tamanho = 34, negativo }: { tamanho?: number; negativo?: boolean }) {
  const id = useId();
  return (
    <svg
      viewBox={CAIXA_SIMBOLO}
      width={tamanho}
      height={tamanho}
      className="shrink-0"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: simboloSimples(id, negativo ? CORES.branco : CORES.marinho) }}
    />
  );
}

/** O nome com as letras da logo, em uma linha. `altura` é a da letra. */
export function NomeDaMarca({ altura = 14, negativo }: { altura?: number; negativo?: boolean }) {
  return (
    <svg
      viewBox="0 -2 1086 99"
      height={(altura * 99) / 94.5}
      className="block max-w-full"
      role="img"
      aria-label={NOME}
      dangerouslySetInnerHTML={{ __html: nomeEmLinha({ letra: negativo ? CORES.branco : CORES.marinho, destaque: CORES.ciano }) }}
    />
  );
}

/** A logo inteira, como na arte original. Só sobre fundo claro. */
export function Logo({ largura = 176 }: { largura?: number }) {
  const id = useId();
  return (
    <svg
      viewBox="0 0 523 740"
      width={largura}
      height={(largura * 740) / 523}
      role="img"
      aria-label={NOME}
      dangerouslySetInnerHTML={{
        __html: `<g transform="translate(38 0) scale(.4) translate(-42 -36)">${simboloCompleto(id)}</g><g transform="translate(0 517)">${nomeEmpilhado({ letra: CORES.marinho, destaque: CORES.ciano })}</g>`,
      }}
    />
  );
}
