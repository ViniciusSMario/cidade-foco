# Cidade InFoco

> Sua cidade, seus relatos, problemas à vista.

Moradores registram falta de água, falta de energia, buracos, terrenos baldios e lixo acumulado num mapa em tempo real.
Começa por São José do Rio Pardo/SP e está pronto para receber outras cidades.

## Rodar no computador (sem conta no Firebase)

Precisa de Node 22 ou mais novo e Java 21 ou mais novo (nesta máquina há um Java portátil em `.ferramentas/`).

```bash
npm install && npm --prefix functions install
npm run dev
```

Ou dê dois cliques em `iniciar.bat`. Abre o site em <http://localhost:5190>, o painel em <http://localhost:5190/admin> e os emuladores em <http://localhost:4040>.

Acesso de teste ao painel, só neste computador: `admin@cidade-alerta.test`, com a senha que está em `.env.local`.

| Comando | O que faz |
|---|---|
| `npm run demo` | Cria relatos de mentira, só no emulador, passando pelas funções de verdade |
| `npm run celular` | Mostra um link para usar o ambiente de teste no celular (com o `npm run dev` ligado) |
| `npm run perguntar` | Adianta a pergunta "já voltou?", só no emulador, para ver sem esperar horas |
| `npm run admin:criar -- --emulador --email=voce@exemplo.com` | Cria um administrador e mostra o link para definir a senha |
| `npm test` | Testes rápidos (texto, geografia, regras) |
| `npm run test:integracao` | Regras de segurança e funções, em emuladores separados (`-- ocorrencias` roda só um arquivo) |
| `npm run publicar` | Confere a configuração, compila e publica no Firebase |
| `npm run tipos` | Confere os tipos do site, do service worker e das funções |

**No celular:** o link do `npm run celular` funciona em qualquer rede, com https, então câmera e "Estou no local" também funcionam. Ele passa pelo [Pinggy](https://pinggy.io) grátis, que mostra um aviso na primeira visita e troca o link a cada 60 minutos. Sem a chave do fim do link, nada abre; com ela, a pessoa pode mexer em tudo no ambiente de teste, então não divulgue. O site mostrado é o do momento em que o comando começou: depois de mudar o código, rode de novo. Notificação de verdade continua só no projeto publicado.

## Como está organizado

```
shared/       Tipos, categorias, geografia, limpeza de texto. Usado pelo site E pelas funções.
src/app/      Rotas, casca com o mapa, cidade ativa, filtros
src/firebase/ Conexão, sessão anônima, chamadas, leitura em tempo real, notificações
src/recursos/ mapa, inicio, ocorrencias, registrar, comunicados, alertas, sobre, admin
functions/    chamadas/ (o que o site chama), gatilhos/, agendadas/, paginas/ (card e prévia do link)
scripts/      Dados iniciais por cidade, administrador, emuladores
testes/       unidade/ e integracao/
```

### Banco de dados

```
categorias/{id}         administradores/{uid}/aparelhos/{id}      limites, perguntas, sistema (só as funções)
cidades/{cidade}/
  bairros/{id}          resumos/{bairro}           comunicados/{id}
  inscricoes/{uid}      bloqueados/{uid}           avisos/{id}       patrocinadores/{id}
  ocorrencias/{id}/     confirmacoes/{uid}         historico/{id}    privado/{autoria, votos}
  visitas/{aaaa-mm-dd}  contatos/{id}              pedidosBairro/{nome}
```

### Decisões que valem lembrar

- **Morador nunca escreve direto no banco.** Tudo passa por função, que valida, limita e limpa.
- **Água e energia guardam a posição do bairro**, mesmo que o aparelho envie outra. Buracos, terrenos e lixo têm o ponto arredondado para cerca de 11 m.
- **Quem relatou fica em `privado/autoria`**, que só a administração lê, e some 180 dias depois de a ocorrência fechar. Os votos (`confirmacoes`), que só a própria pessoa lê, somem 180 dias depois de dados. Quem apaga é o Firestore, pelo campo `apagarEm`.
- **Fotos entram pela função `enviarFoto`**, até 3 por relato, só de quem o criou e logo depois de criar. Ninguém grava direto no Storage. O servidor refaz a imagem (ela perde o GPS) e a deixa em `pendentes/`, uma pasta sem acesso, até a aprovação. Relato oculto leva as fotos aprovadas para `ocultas/`, também fechada; elas voltam com ele.
- **Sessão não é pessoa.** Abrir várias é de graça, então votos e denúncias contam por rede: uma rede sozinha não fecha nem esconde o relato dos outros. `privado/votos` guarda um código embaralhado da rede, que nem a administração lê e que é apagado quando o relato fecha. A regra está em `contarVotos`, em `shared/regras.ts`.
- **O endereço de rede é lido de trás para a frente** (`functions/src/base/rede.ts`), porque o começo do cabeçalho é escrito por quem chama. Nunca use `req.ip`.
- **Suspender quem relatou vale para o aparelho, por 180 dias.** A administração pode incluir a internet dele por 3 dias: ninguém nela cria relatos novos, mas todos continuam confirmando. Vários vizinhos podem dividir o mesmo endereço, por isso a opção vem desmarcada.
- **O mapa busca até 300 relatos por categoria**, e cada rede cria no máximo 100 relatos com ponto no mapa por dia. Assim, relatos falsos de um tipo não tiram os outros da tela.
- **Notificação aos moradores tem teto por hora** (3 por bairro e 6 para quem segue a cidade, em cada categoria) e, nas cidades novas, só sai com 2 relatos. Os números ficam em `MAX_AVISOS_HORA` e no painel, em **Bairros**.
- **Consulta pública sempre leva `limit`**, de até 500. Sem ele, as regras recusam, para um pedido só não cobrar a leitura da coleção inteira. Cidade desligada não mostra nada do que há dentro dela.
- **O painel não guarda nada no aparelho.** O mapa guarda, para abrir sem internet; por isso, ir do mapa ao painel recarrega a página (`src/firebase/conexao.ts`). **Sair** apaga também o que o mapa guardou e recarrega o mapa que estiver aberto em outra aba.
- **Conta que já existia não herda acesso ao painel.** Se o e-mail de um novo administrador já tem conta e ela não é da equipe, a conta é apagada e refeita (`shared/contas.ts`).
- **Contadores usam incremento, sem travar a ocorrência**, para aguentar um bairro inteiro relatando no mesmo minuto.
- **"Encerrada" não é "resolvida":** sem novos relatos (24 h em água e energia, 30 dias em lixo, 120 em buracos e terrenos), sai do mapa sem dizer que acabou.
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

- Sem resposta, a espera dobra a cada vez, até o relato encerrar por prazo. "Ainda não" recomeça a contagem.
- Quando um morador diz que acabou e ainda faltam votos, os outros são perguntados na rodada seguinte (a cada 15 minutos).
- A notificação sai das 8h às 21h (horário de Brasília), só para quem relatou e a ativou. Os demais veem a pergunta na página inicial e no relato.
- Os botões da notificação chamam `/responder`. Quem autoriza é uma chave aleatória que só foi para aquele aparelho, vale um voto e vence em 7 dias; no banco fica apenas o hash dela.
- No iPhone a notificação não tem botões: o toque abre o relato com a mesma pergunta.

Os tempos ficam em `shared/categorias.ts` (`perguntarAposH`) e a lógica em `shared/regras.ts` e `functions/src/agendadas/perguntas.ts`.

### Avisos e visitas, só para a administração

- **Relato novo:** cada administrador liga a notificação em **Ocorrências**, em cada aparelho onde quer receber. Sai uma por relato criado; confirmações de vizinhos não avisam de novo. O acesso é conferido no envio: quem sai da equipe para de receber.
- **Relato escondido por denúncias** também avisa. Depois que a administração o põe de volta no ar, denúncias novas só voltam para a fila, sem esconder de novo.
- Com o painel aberto, o relato novo também aparece na tela, com ou sem notificação.
- **Visitas**, em **Estatísticas**: uma soma por dia (visitas, aparelhos, aparelhos novos), sem IP, conta ou sessão. Quem sabe se já veio hoje é o próprio aparelho; reabrir em menos de 30 minutos não conta, nem as visitas de administradores.
- Limpar os dados do navegador ou usar aba anônima conta como aparelho novo. O número mostra tendência, não pessoas exatas.

## Publicar no Firebase

As funções, o Storage e as tarefas agendadas exigem o plano **Blaze** (pago por uso). Crie um alerta de orçamento antes de divulgar.

1. Em <https://console.firebase.google.com>, crie o projeto e ative o plano Blaze.
2. **Firestore:** crie o banco em `southamerica-east1` (São Paulo). A região não muda depois e precisa ser a mesma das funções.
3. **Authentication:** ative *Anônimo* e *E-mail/senha*. **Não desligue a criação de contas pelos usuários**, em *Configurações > Ações do usuário*: pela documentação do Google, ela vale para qualquer tipo de conta, inclusive a sessão anônima dos moradores, e ninguém conseguiria relatar.
4. **Storage:** ative.
5. **App da Web:** registre e copie os dados para `.env.production` (modelo em `.env.example`).
6. **App Check:** registre o app com reCAPTCHA Enterprise e ponha a chave em `VITE_APPCHECK_CHAVE`. As funções recusam chamadas sem App Check. Depois de conferir que funciona, ligue a exigência também no Firestore, pelo console. No Storage não: as fotos aprovadas abrem por endereço direto, sem App Check, e deixariam de aparecer.
7. **Cloud Messaging:** em *Certificados push da Web*, gere o par de chaves e ponha a pública em `VITE_FCM_VAPID`.
8. Opcional: copie `functions/.env.example` para `functions/.env` se for usar domínio próprio.
9. Publique (o comando confere a configuração e para se faltar algo):

```bash
npx firebase login
npm run publicar
```

10. Grave os dados iniciais e crie seu acesso (usa a sua conta do Google na máquina, pelo `gcloud auth application-default login`):

```bash
npm run semear -- --projeto=ID-DO-PROJETO
npm run admin:criar -- --projeto=ID-DO-PROJETO --email=voce@exemplo.com --nome="Seu nome"
```

No painel, em **Contatos**, ponha o e-mail público da cidade e ligue para cada telefone, para confirmar que atende. Antes de divulgar, confira também um relato real, uma foto, a notificação no celular e a prévia do link no WhatsApp: essas integrações não existem nos emuladores ou se comportam diferente neles.

**Confira também o limite por rede**, que só existe de verdade depois de publicado. Abra o site em dois aparelhos, um no Wi-Fi e outro nos dados do celular. No Firestore, em `limites`, devem aparecer dois documentos diferentes que começam com `visitar_r_`. Se aparecer um só, não divulgue ainda: o endereço está sendo lido errado, e a cidade inteira dividiria o mesmo limite.

**Mapa:** o servidor gratuito do OpenStreetMap serve para uso leve. Se o acesso crescer, contrate um provedor e troque `VITE_MAPA_URL` e `VITE_MAPA_CREDITO`.

## Nova cidade

Pelo painel, em **Cidades**: crie, cadastre os bairros e só então marque "Cidade no ar". Cada cidade tem os próprios bairros, relatos, comunicados e administradores.

São José do Rio Pardo tem 80 bairros em `scripts/cidades/sao-jose-do-rio-pardo.ts`. O comentário no topo do arquivo diz de onde veio cada dado e lista 23 que ainda não têm posição confiável.

## Marca

A logo está em vetor em `shared/marca.ts`, de onde saem o topo do site, o painel, os ícones e o card do WhatsApp. A arte original fica em `arte/logo-original.jpg`, e `arte/logo.svg` serve para impressos e redes sociais. Se mudar `shared/marca.ts`, rode `node functions/icones.mjs` (Node 22.18 ou mais novo).

- Sobre fundo marinho, o canto marinho da moldura e as letras viram brancos. Em tamanho pequeno, o símbolo perde as ruas e a casa, que virariam borrão.
- O projeto se chamava Cidade Alerta. A pasta, o projeto de teste `demo-cidade-alerta`, o e-mail de teste e as chaves guardadas no navegador mantêm o nome antigo, para não perder os dados de teste. Nada disso aparece para o morador.

## Nova categoria

1. `shared/categorias.ts` (nome, cor, distância, pergunta e prazos) e `shared/icones.ts` (desenho);
2. a cor em `src/estilo.css` e o nome nas duas listas de `firestore.rules`;
3. publicar, rodar `npm run semear` e ligar a categoria no painel, em **Bairros**, para cada cidade.

## Preparado, mas fora do MVP

`patrocinadores` tem tipo e regra de acesso (só administrador geral). Nenhuma tela lê ou mostra.

## Créditos

Mapa e posição dos bairros: colaboradores do [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL). Nomes dos bairros: cadastro de CEP dos Correios. Fonte: Overpass (OFL). Ícones: Lucide (ISC) e desenhos próprios.
