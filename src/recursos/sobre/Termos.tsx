import { ArrowLeft, Mail } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { DIAS_PEDIDO_BAIRRO } from '@shared/regras';
import { useCidade } from '@/app/CidadeProvedor';
import { useContatos } from '@/componentes/Telefones';
import { ListaPrivacidade } from './Privacidade';
import { LINK, PAGINA_DE_TEXTO } from './estilo';

/** Mudou o texto? Mude a data. */
const ATUALIZADOS_EM = '28 de dezembro de 2026';

const Lista = ({ children }: { children: ReactNode }) => (
  <ul className="mt-1 list-disc space-y-1.5 pl-5 text-tinta-2 marker:text-tinta">{children}</ul>
);

export function Termos() {
  const { cidade } = useCidade();
  const temTelefones = useContatos(cidade.id).length > 0;
  return (
    <div className={PAGINA_DE_TEXTO}>
      <header>
        <Link to={`/${cidade.id}/sobre`} className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 font-bold text-tinta-2 hover:text-tinta">
          <ArrowLeft className="size-5" aria-hidden="true" /> Sobre
        </Link>
        <h1 className="mt-1 text-2xl leading-tight font-extrabold">Termos de uso e privacidade</h1>
        <p>Atualizados em {ATUALIZADOS_EM}.</p>
      </header>

      <section>
        <h2>O que é o Cidade InFoco</h2>
        <p>
          Um mapa em que moradores mostram problemas da cidade e avisam quando eles acabam. É independente: não pertence à prefeitura nem às
          companhias de água e de energia, e não fala por elas. Quem usa o site concorda com estes termos.
        </p>
      </section>

      <section>
        <h2>O que esperar dos relatos</h2>
        <p>
          Quem escreve são moradores, e ninguém confere antes de publicar. Um relato pode estar errado, incompleto ou já ter sido resolvido. Não
          decida nada urgente só por ele.
        </p>
        <p>
          Relatar aqui não abre chamado em lugar nenhum.{' '}
          {temTelefones ? (
            <>Para pedir o conserto, use os telefones da página <Link to={`/${cidade.id}/sobre`} className={LINK}>Sobre</Link>.</>
          ) : (
            'Para pedir o conserto, procure a companhia ou a prefeitura.'
          )}{' '}
          Em emergência, ligue 193 ou 199.
        </p>
      </section>

      <section>
        <h2>Ao relatar, você concorda em</h2>
        <Lista>
          <li>contar só o que viu ou o que acontece com você;</li>
          <li>não citar nem mostrar pessoas, placas de carro, telefones ou endereços de casas;</li>
          <li>não publicar ofensa, ameaça, propaganda ou campanha política;</li>
          <li>enviar só fotos que você tirou ou que tem permissão para usar;</li>
          <li>deixar o texto e as fotos públicos no site e nas imagens que ele gera para compartilhar.</li>
        </Lista>
      </section>

      <section>
        <h2>O que a administração pode fazer</h2>
        <p>
          Corrigir um relato para tirar dados pessoais, recusar fotos, esconder ou apagar relatos e suspender o envio de um aparelho que abuse do
          site. Qualquer pessoa pode denunciar um relato, no fim da página dele.
        </p>
      </section>

      <section>
        <h2>Seus dados</h2>
        <ListaPrivacidade />
        <p className="mt-3!">Também guardamos, só quando for o caso:</p>
        <Lista>
          <li>se você liga os avisos, o código de notificação do aparelho e o que escolheu acompanhar, até você desligar;</li>
          <li>quantos envios cada aparelho e cada internet fez, em código, por poucos dias, para barrar abuso;</li>
          <li>se você pede um bairro que falta, só o nome dele, por até {DIAS_PEDIDO_BAIRRO} dias;</li>
          <li>se um aparelho é suspenso por abuso, o código dele, enquanto durar a suspensão.</li>
        </Lista>
        <p className="mt-3!">
          Usamos esses dados para mostrar o mapa, mandar os avisos que você pediu e evitar abuso. Não vendemos dados nem montamos perfil de
          ninguém. Se a lei obrigar, podemos ter de entregá-los a uma autoridade.
        </p>
      </section>

      <section>
        <h2>Seus direitos</h2>
        <p>
          Pela Lei Geral de Proteção de Dados (LGPD), você pode perguntar o que guardamos sobre você e pedir para corrigir ou apagar. Como não
          sabemos quem fez cada relato, mande o link dele junto com o pedido.
        </p>
        <p>Para apagar o que fica no seu aparelho, limpe os dados deste site nas configurações do navegador.</p>
      </section>

      {cidade.emailContato && (
        <section>
          <h2>Contato</h2>
          <p>Escreva para tirar dúvidas, pedir a retirada de um conteúdo ou falar dos seus dados:</p>
          <a
            href={`mailto:${cidade.emailContato}?subject=Cidade%20InFoco`}
            className="mt-3 inline-flex min-h-11 max-w-full items-center gap-2 rounded-lg px-4 pt-0.5 font-bold ring-1 ring-tinta ring-inset hover:bg-fundo"
          >
            <Mail className="size-5 shrink-0" aria-hidden="true" /> <span className="min-w-0 break-all">{cidade.emailContato}</span>
          </a>
        </section>
      )}

      <p className="text-sm!">Se os termos mudarem, a data no começo desta página muda junto.</p>
    </div>
  );
}
