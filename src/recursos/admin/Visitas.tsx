import { orderBy, query, where } from 'firebase/firestore';
import { MINUTOS_MESMA_VISITA, diaBrasilia } from '@shared/regras';
import { plural } from '@shared/texto';
import type { VisitasDoDia } from '@shared/tipos';
import { Espera, Recado, Vazio } from '@/componentes/basicos';
import { col, useConsulta } from '@/firebase/dados';
import { Barras, DIA, Dado, GRADE_DADOS, dividir } from './graficos';

const meioDia = (dia: string) => Date.parse(`${dia}T12:00:00-03:00`);
const numero = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: n < 10 ? 1 : 0 });

/** O site está sendo usado? Só somas por dia, vistas apenas por quem administra. */
export function Visitas({ cidadeId, inicio, dias }: { cidadeId: string; inicio: number; dias: number }) {
  const { dados, carregando, erro } = useConsulta<VisitasDoDia>(`admin/${cidadeId}/visitas/${dias}`, () =>
    query(col<VisitasDoDia>('cidades', cidadeId, 'visitas'), where('dia', '>=', diaBrasilia(inicio)), orderBy('dia')),
  );
  const soma = (campo: 'visitas' | 'aparelhos' | 'novos') => dados.reduce((s, d) => s + d[campo], 0);
  const visitas = soma('visitas');
  const aparelhos = soma('aparelhos');
  const novos = soma('novos');
  const hoje = dados.find((d) => d.dia === diaBrasilia(Date.now()));
  // A média conta a partir do primeiro dia medido, senão os dias antes do lançamento a puxariam para baixo
  const diasMedidos = dados.length ? Math.floor((Date.now() - meioDia(dados[0].dia) + DIA / 2) / DIA) + 1 : 1;

  const passo = dias <= 30 ? 1 : dias <= 180 ? 7 : 28;
  const { inicios, faixaDe } = dividir(inicio, dias, passo);
  const totais = inicios.map((de) => ({ de, total: 0 }));
  dados.forEach((d) => (totais[faixaDe(meioDia(d.dia))].total += d.visitas));

  return (
    <section>
      <h2 className="text-xl font-extrabold">Visitas ao site</h2>
      <p className="mb-4 text-tinta-2">
        Reabrir em menos de {MINUTOS_MESMA_VISITA} minutos não conta de novo, e as visitas de administradores ficam de fora.
      </p>
      {erro ? (
        <Recado tom="erro">Não foi possível carregar as visitas.</Recado>
      ) : carregando ? (
        <Espera />
      ) : !visitas ? (
        <Vazio titulo="Nenhuma visita neste período">A contagem começa quando alguém abre o site.</Vazio>
      ) : (
        <div className="space-y-7">
          <dl className={GRADE_DADOS}>
            <Dado nome="Visitas hoje" valor={numero(hoje?.visitas ?? 0)} nota={`em ${plural(hoje?.aparelhos ?? 0, 'aparelho', 'aparelhos')}`} />
            <Dado nome="No período" valor={numero(visitas)} nota={`${numero(visitas / diasMedidos)} por dia, em média`} />
            <Dado nome="Aparelhos novos" valor={numero(novos)} nota="abriram o site pela primeira vez" />
            <Dado
              nome="Já conheciam"
              valor={aparelhos ? `${Math.round((Math.max(0, aparelhos - novos) / aparelhos) * 100)}%` : '0%'}
              nota="de quem entra a cada dia, em média"
            />
          </dl>
          <Barras
            titulo={passo === 1 ? 'Visitas por dia' : passo === 7 ? 'Visitas por semana' : 'Visitas a cada quatro semanas'}
            passo={passo}
            faixas={totais.map((f) => ({ ...f, legenda: plural(f.total, 'visita', 'visitas') }))}
          />
        </div>
      )}
    </section>
  );
}
