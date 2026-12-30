# Cidade InFoco

> Sua cidade, seus relatos, problemas à vista.

Moradores registram falta de água, falta de energia, buracos, terrenos baldios e lixo acumulado num mapa em tempo real.
Começa por São José do Rio Pardo/SP e está pronto para receber outras cidades.

O site, o painel e o banco rodam em um servidor só (Node e MySQL), feito para a hospedagem Premium da Hostinger. **Para pôr no ar, siga [PUBLICAR.md](PUBLICAR.md).**

## Rodar no computador

Precisa de Node 22.12 ou mais novo e do MySQL 8. No Windows, o do Laragon é achado sozinho; em outro lugar, aponte a variável `MYSQLD` para o programa. O banco de teste tem pasta e porta próprias (`.dados/`, 3390) e não mexe nos outros.

```bash
npm install
npm run dev
```

Ou dê dois cliques em `iniciar.bat`. Abre o site em <http://localhost:5190> e o painel em <http://localhost:5190/admin>.

Acesso de teste ao painel, só neste computador: `admin@cidade-alerta.test`, com a senha que está em `SENHA_TESTE`, no `.env.local`.

| Comando | O que faz |
|---|---|
| `npm run demo` | Cria relatos de mentira pelo mesmo caminho que os moradores usam (com o `npm run dev` ligado) |
| `npm run celular` | Mostra um link para usar o ambiente de teste no celular (com o `npm run dev` ligado) |
| `npm run perguntar` | Adianta a pergunta "já voltou?", para ver sem esperar horas |
| `npm test` | Testes rápidos (texto, geografia, regras) |
| `npm run test:integracao` | Servidor e banco de verdade, separados dos de desenvolvimento (`-- ocorrencias` roda só um arquivo) |
| `npm run tipos` | Confere os tipos do site, do service worker e do servidor |
| `npm run build` e `npm start` | Montam e ligam como na hospedagem |

**No celular:** o link do `npm run celular` funciona em qualquer rede, com https, então câmera, "Estou no local" e notificação funcionam. Ele passa pelo [Pinggy](https://pinggy.io) grátis, que mostra um aviso na primeira visita e troca o link a cada 60 minutos. Quem tiver o link usa o site de teste; o painel pede a senha. O site mostrado é o do momento em que o comando começou: depois de mudar o código, rode de novo.

## Como está organizado

```
shared/        Tipos, categorias, geografia, limpeza de texto, regras. Usado pelo site E pelo servidor.
src/app/       Rotas, casca com o mapa, cidade ativa, filtros
src/servidor/  Como o site fala com o servidor: buscas que se renovam, envios, notificações
src/recursos/  mapa, inicio, ocorrencias, registrar, comunicados, alertas, sobre, admin
servidor/      base/ (banco, acesso, limites, fotos, avisos), acoes/ (o que o site envia), leituras/ (o que ele busca), relatorio/ (PDF e planilha),
               tarefas/ (o que roda sozinho), paginas/ (site, card, balanço em imagem e prévia do link), cidades/ (dados iniciais)
scripts/       Ambiente de desenvolvimento, montagem, ícones
testes/        unidade/ e integracao/
```

As tabelas estão em `servidor/base/esquema.ts`, em versões: para mudar o banco, acrescente uma versão, nunca edite uma já publicada. O servidor aplica o que falta ao ligar.

### Decisões que valem lembrar

- **Tudo o que se envia passa por `POST /api/{acao}`**, que valida, limita e limpa. O site nunca fala com o banco.
- **O site busca o mapa de novo a cada 15 segundos**, só com a aba à vista, e na hora depois de cada envio. O servidor guarda o mapa pronto na memória: cem pessoas olhando custam uma leitura ao banco.
- **Água e energia guardam a posição do bairro**, mesmo que o aparelho envie outra. Buracos, terrenos e lixo têm o ponto arredondado para cerca de 11 m.
- **Um lugar só sem água ou energia**, como uma praça, é outro tipo de relato da mesma categoria (`noPonto`): tem ponto exato, prazos próprios e não se soma à falta do bairro. Com um relato na mão, use `definicao(relato)`, e não `CATEGORIAS[...]`. O painel transforma um no outro em **Ocorrências**, marcando o ponto.
- **Quem relatou nunca sai do servidor.** Nem o painel mostra o código, só se dá para suspender. Ele some 180 dias depois de a ocorrência fechar, e os votos, 180 dias depois de dados.
- **Cada aparelho tem um código aleatório em um cookie** que a página não lê, criado no primeiro envio. O banco guarda só um resumo dele. O mesmo vale para a sessão do painel, que dura 30 dias.
- **Fotos:** de qualquer morador, ao criar o relato ou depois, até 3 por vez, 6 do problema e 4 de como ficou em cada relato (`MAX_FOTOS_RELATO`). Resolvido, o relato ainda aceita fotos de como ficou por 30 dias (`fotosAceitas`, em `shared/regras.ts`). O servidor refaz a imagem (ela perde o GPS), e ela só abre para o público depois de aprovada e enquanto o relato estiver no ar.
- **De que aparelho veio uma foto** fica guardado só enquanto ela espera análise, para dar para suspender quem manda imagem indevida. Aprovada ou recusada, some. Fotos novas em relatos antigos avisam a administração, no máximo uma vez por hora. As enviadas pelo painel, em **Ocorrências**, entram já aprovadas, e ali se corrige o que cada uma mostra.
- **"Meus relatos"** (`/:cidade/meus`) vem dos votos do próprio aparelho, que duram 180 dias. Não há cadastro: outro aparelho, ou o mesmo sem os dados do navegador, começa do zero.
- **Cada foto vira dois arquivos WebP:** a inteira, de 1600 px, para a tela cheia, e a leve, de 900 px (`-p.webp`), para as listas. WebP e não AVIF porque iPhones com iOS 15 não abrem AVIF. As antigas, em JPEG, continuam valendo.
- **Sessão não é pessoa.** Abrir várias é de graça, então votos e denúncias contam por rede: uma rede sozinha não fecha nem esconde o relato dos outros. O voto guarda um código embaralhado da rede, que nem a administração vê e que é apagado quando o relato fecha. A regra está em `contarVotos`, em `shared/regras.ts`.
- **O endereço de rede é lido de trás para a frente** (`servidor/base/rede.ts`), porque o começo do cabeçalho é escrito por quem chama. Nunca use `req.ip`.
- **Suspender quem relatou vale para o aparelho, por 180 dias.** A administração pode incluir a internet dele por 3 dias: ninguém nela cria relatos novos, mas todos continuam confirmando. Vários vizinhos podem dividir o mesmo endereço, por isso a opção vem desmarcada.
- **O mapa busca até 300 relatos por categoria**, e cada rede cria no máximo 100 relatos com ponto no mapa por dia. Assim, relatos falsos de um tipo não tiram os outros da tela.
- **Notificação aos moradores tem teto por hora** (3 por bairro e 6 para quem segue a cidade, em cada categoria) e, nas cidades novas, só sai com 2 relatos. Os números ficam em `MAX_AVISOS_HORA` e no painel, em **Bairros**.
- **Toda leitura pública tem limite de linhas**, e cidade desligada não mostra nada do que há dentro dela.
- **O aparelho guarda só o mapa**, para abrir sem internet (`src/sw.ts`). Nada do painel nem do que a pessoa respondeu.
- **Não há e-mail automático.** Quem entra na equipe, ou esqueceu a senha, recebe um link feito em **Equipe**, que vale por 3 dias e uma vez só.
- **"Encerrada" não é "resolvida":** sem novos relatos (24 h em água e energia, 15 dias quando é um lugar só, 30 dias em lixo, 120 em buracos e terrenos), sai do mapa sem dizer que acabou.
- **Marcadores nunca ficam um em cima do outro.** Quem está perto demais se afasta, com um traço até o ponto certo; o que ainda não couber vira um grupo, que abre ao tocar. A conta é refeita a cada zoom, em `src/recursos/mapa/espalhar.ts`.
- **O site não avisa a companhia nem a prefeitura.** Por isso, cada relato aberto mostra o telefone de quem resolve. Eles e o e-mail dos termos de uso são de cada cidade e se editam no painel, em **Contatos**. O painel lembra enquanto faltar o e-mail.
- **"Meu bairro não está na lista"** guarda só o nome e quantas vezes foi pedido, sem quem pediu. A administração cadastra ou descarta, e recebe no máximo um aviso por dia. Pedido que ninguém renova some em 120 dias.
- **A lista de dados guardados está em um lugar só** (`src/recursos/sobre/Privacidade.tsx`), usada em Sobre e nos termos. Passou a guardar algo novo? Mude ali e a data em `Termos.tsx`.
- **Losango é relato de morador; placa azul é informação oficial.** Não misturar.

### "Já voltou?": ninguém precisa conferir

O sistema pergunta a quem relatou, e a resposta fecha o relato ou o mantém no mapa.

| | Água | Energia | Lixo | Buracos | Terrenos |
|---|---|---|---|---|---|
| Primeira pergunta, sem relato novo | 6 h | 3 h | 3 dias | 15 dias | 30 dias |

- Água ou energia em um lugar só: 24 h.
- Sem resposta, a espera dobra a cada vez, até o relato encerrar por prazo. "Ainda não" recomeça a contagem.
- Quando um morador diz que acabou e ainda faltam votos, os outros são perguntados na rodada seguinte (a cada 15 minutos).
- A notificação sai das 8h às 21h (horário de Brasília), só para quem relatou e a ativou. Os demais veem a pergunta na página inicial e no relato.
- Os botões da notificação chamam `/api/responderPergunta`. Quem autoriza é uma chave aleatória que só foi para aquele aparelho, vale um voto e vence em 7 dias; no banco fica apenas o hash dela.
- No iPhone a notificação não tem botões: o toque abre o relato com a mesma pergunta.

Os tempos ficam em `shared/categorias.ts` (`perguntarAposH`) e a lógica em `shared/regras.ts` e `servidor/tarefas/perguntas.ts`.

### Relatórios, para enviar à prefeitura

Em **Relatórios**, no painel: semana (segunda a domingo), quinzena (1 a 15 e 16 ao fim do mês) ou mês, em PDF ou planilha do Excel.

- Entram as ocorrências registradas no período, resolvidas ou não, e as anteriores que ainda estavam abertas quando ele começou. A situação é a da hora em que o relatório é feito.
- As ocultas pela moderação ficam de fora, e nada diz quem relatou.
- O PDF leva até 240 fotos, só as aprovadas; o resto fica no link de cada ocorrência.
- **Imagem para postar**, no mesmo lugar: os números do período, os tipos e os bairros com mais problemas, em formato de feed (1080 x 1350) ou de stories (1080 x 1920). Só somas. "Resolvidos" são os do período, mesmo os registrados antes; tipos e bairros contam também os que já estavam abertos. O desenho está em `servidor/paginas/balanco.ts`.
- **O endereço dos arquivos não usa `?` nem termina em `.png`** (`caminhoDoArquivo`): no site, a rede da hospedagem trata imagens à parte, e o pedido chegava ao servidor sem o que vinha depois do `?`. Vale para qualquer endereço novo de imagem.
- As contas estão em `shared/relatorio.ts` e os arquivos em `servidor/relatorio/`. O que o morador escreveu entra na planilha como texto, nunca como fórmula.

### Avisos e visitas, só para a administração

- **Relato novo:** cada administrador liga a notificação em **Ocorrências**, em cada aparelho onde quer receber. Sai uma por relato criado; confirmações de vizinhos não avisam de novo. O acesso é conferido no envio: quem sai da equipe para de receber.
- **Relato escondido por denúncias** também avisa. Depois que a administração o põe de volta no ar, denúncias novas só voltam para a fila, sem esconder de novo.
- Com o painel aberto, o relato novo também aparece na tela, com ou sem notificação.
- **Visitas**, em **Estatísticas**: uma soma por dia (visitas, aparelhos, aparelhos novos), sem IP, conta ou sessão. Quem sabe se já veio hoje é o próprio aparelho; reabrir em menos de 30 minutos não conta, nem as visitas de administradores.
- Limpar os dados do navegador ou usar aba anônima conta como aparelho novo. O número mostra tendência, não pessoas exatas.

**Mapa:** o servidor gratuito do OpenStreetMap serve para uso leve. Se o acesso crescer, contrate um provedor e troque `VITE_MAPA_URL` e `VITE_MAPA_CREDITO`.

## Nova cidade

Pelo painel, em **Cidades**: crie, cadastre os bairros e só então marque "Cidade no ar". Cada cidade tem os próprios bairros, relatos, comunicados e administradores.

São José do Rio Pardo tem 80 bairros em `servidor/cidades/sao-jose-do-rio-pardo.ts`. O comentário no topo do arquivo diz de onde veio cada dado e lista 23 que ainda não têm posição confiável.

## Marca

A logo está em vetor em `shared/marca.ts`, de onde saem o topo do site, o painel, os ícones e o card do WhatsApp. A arte original fica em `arte/logo-original.jpg`, e `arte/logo.svg` serve para impressos e redes sociais. Se mudar `shared/marca.ts`, rode `node scripts/icones.mjs` (Node 22.18 ou mais novo).

- Sobre fundo marinho, o canto marinho da moldura e as letras viram brancos. Em tamanho pequeno, o símbolo perde as ruas e a casa, que virariam borrão.
- O painel tem atalho próprio na tela de início do celular, com fundo marinho (`public/painel.webmanifest`). Para criar, abra `/admin` no navegador e adicione por lá.
- O projeto se chamava Cidade Alerta. A pasta, o e-mail de teste e as chaves guardadas no navegador mantêm o nome antigo, para não perder o que já está nos aparelhos. Nada disso aparece para o morador.

## Nova categoria

1. `shared/categorias.ts` (nome, cor, distância, pergunta e prazos) e `shared/icones.ts` (desenho);
2. a cor em `src/estilo.css`;
3. publicar e ligar a categoria no painel, em **Bairros**, para cada cidade.

## Preparado, mas fora do MVP

Patrocinadores têm só o tipo, em `shared/tipos.ts`. Nenhuma tabela ou tela os usa.

## Créditos

Mapa e posição dos bairros: colaboradores do [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL). Nomes dos bairros: cadastro de CEP dos Correios. Fonte: Overpass (OFL). Ícones: Lucide (ISC) e desenhos próprios.
