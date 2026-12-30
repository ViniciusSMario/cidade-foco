import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router';
import type { Cidade, ComId } from '@shared/tipos';
import { Avisador } from '@/componentes/Avisador';
import { Botao, BotaoLink, Espera } from '@/componentes/basicos';
import { Tela } from '@/componentes/Tela';
import { Alertas } from '@/recursos/alertas/Alertas';
import { Comunicados } from '@/recursos/comunicados/Comunicados';
import { Inicio } from '@/recursos/inicio/Inicio';
import { ControleMapa } from '@/recursos/mapa/controle';
import { Detalhe } from '@/recursos/ocorrencias/Detalhe';
import { Meus } from '@/recursos/ocorrencias/Meus';
import { Registrar } from '@/recursos/registrar/Registrar';
import { Sobre } from '@/recursos/sobre/Sobre';
import { Termos } from '@/recursos/sobre/Termos';
import { useLista } from '@/servidor/dados';
import { Casca } from './Casca';
import { CidadeProvedor } from './CidadeProvedor';

const CIDADE_PADRAO: string = import.meta.env.VITE_CIDADE_PADRAO || 'sao-jose-do-rio-pardo';
const Admin = lazy(() => import('@/recursos/admin/Admin'));

function Cidades() {
  const { dados, carregando } = useLista<ComId<Cidade>>('/api/cidades', 0);
  return (
    <Tela>
      <h1 className="text-2xl font-extrabold">Não encontramos esta cidade</h1>
      {carregando ? (
        <Espera />
      ) : dados.length ? (
        <>
          <p>O Cidade InFoco já funciona em:</p>
          {dados.map((c) => (
            <BotaoLink key={c.id} to={`/${c.id}`} tom="principal">{c.nome}/{c.uf}</BotaoLink>
          ))}
        </>
      ) : (
        <p>Nenhuma cidade disponível agora. Confira sua conexão e recarregue a página.</p>
      )}
    </Tela>
  );
}

const SemConexao = () => (
  <Tela>
    <h1 className="text-2xl font-extrabold">Sem conexão</h1>
    <p>Não conseguimos carregar o mapa. Ele abre sozinho quando a conexão voltar.</p>
    <Botao tom="principal" onClick={() => location.reload()}>Tentar de novo</Botao>
  </Tela>
);

function RotaCidade() {
  const { cidade = '' } = useParams();
  if (!/^[a-z0-9-]{2,60}$/.test(cidade)) return <Cidades />;
  return (
    <CidadeProvedor
      key={cidade}
      cidadeId={cidade}
      aoFaltar={<Cidades />}
      semConexao={<SemConexao />}
      espera={<Tela><Espera texto="Abrindo o mapa" /></Tela>}
    >
      <ControleMapa>
        <Casca />
      </ControleMapa>
    </CidadeProvedor>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Avisador>
        <Routes>
          <Route path="/" element={<Navigate to={`/${CIDADE_PADRAO}`} replace />} />
          <Route path="/admin/*" element={<Suspense fallback={<Tela><Espera /></Tela>}><Admin /></Suspense>} />
          <Route path="/:cidade" element={<RotaCidade />}>
            <Route index element={<Inicio />} />
            <Route path="ocorrencia/:ocorrenciaId" element={<Detalhe />} />
            <Route path="registrar" element={<Registrar />} />
            <Route path="meus" element={<Meus />} />
            <Route path="comunicados" element={<Comunicados />} />
            <Route path="alertas" element={<Alertas />} />
            <Route path="sobre" element={<Sobre />} />
            <Route path="termos" element={<Termos />} />
            <Route path="*" element={<Navigate to=".." replace />} />
          </Route>
        </Routes>
      </Avisador>
    </BrowserRouter>
  );
}
