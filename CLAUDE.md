# fichas-notificacao

Ferramentas de apoio à APS (medicina de família, Santa Maria – RS).

## Pastas

- `modelos/`: app "Evoluções e Termos" (`index.html`, `modelos.js`, `img/`). Publicado como artifact em https://claude.ai/artifact/D6Nb8JuYgwzXRtzaxeBzm5; atualizar sempre no mesmo link.
  - `modelos.js` tem os textos (MODELOS) e a lista de procedimentos com as abas de cada um (PROCEDIMENTOS).
  - Textos que vieram do serviço ficam como estão. Texto escrito pelo Claude entra com `rascunho: true` até o usuário aprovar.
  - Em 09/12/2026 os modelos foram conferidos palavra por palavra com os Word originais da Policlínica (16 arquivos). Ficaram de propósito: acentos corrigidos ("estéreis", "íris"), pontos finais acrescentados, listas com marcador e os campos do app no lugar das lacunas. Não vieram originais de "TCLE de DIU com bloqueio anestésico" nem de "Cuidados após inserção de DIU de cobre". A imagem de fundo da requisição de AP é idêntica à do serviço.
  - Dados de paciente nunca vão para o armazenamento do navegador.
  - Trava de segurança (CSP) no `<head>` do `index.html`: a página só carrega arquivos do próprio site e não consegue mandar nada para fora (sem `fetch`, sem imagem, fonte ou formulário de outro endereço). Não afrouxar para resolver um problema: se algo de fora parecer necessário, perguntar antes.
  - As fontes (Atkinson Hyperlegible, IBM Plex Mono, Source Serif 4) ficam em `modelos/fontes/`, com a licença OFL; não voltar a chamar o Google Fonts.
  - Testes: `node modelos/teste-modelos.cjs` (só Node: CSP, fontes e o caminho SIGSS → `lerSigss()` com paciente inventado, usando o `organizar()` do próprio userscript) e `node modelos/teste-navegador.mjs` (Chromium pelo Playwright: abre sem erro, nenhum pedido para fora, fontes carregadas, Ctrl+V do SIGSS preenche, e as páginas que o app conta para o frente e verso batem com o PDF). Rodar os dois depois de mexer no app ou no userscript.
  - Ao publicar o artifact, mandar também `fontes/` (os `.woff2` e o `fontes.css`), além de `modelos.js` e `img/`.
  - A impressão conta as páginas de cada via para o frente e verso. Se mudar a margem do `@page`, mudar também a área útil em `paginasDe()`.
  - Campos de data são texto com máscara dd/mm/aaaa. Não usar `<input type="date">`: o formato dele muda com o idioma do navegador.
  - Os dados do paciente chegam do userscript do SIGSS (`sigss/sigss-identificacao.user.js`) de dois jeitos, e `lerSigss()` lê os dois: o botão "Abrir termos" do painel manda a captura por postMessage (só é aceita de `gestaosaude.santamaria.rs.gov.br`; a aba do SIGSS repete até ouvir "recebido"), e "Colar do SIGSS" (ou Ctrl+V fora de um campo) lê o texto do botão "Copiar JSON". É o mesmo formato que o preenchedor de fichas do Extrator já lê. `lerSigss()` usa `_meta.origem`, `_meta.extraido_em`, `identificacao`, `residencia`, `contato`, `naturalidade` e `vinculo`: se o userscript mudar esses nomes, mudar aqui também. Nenhuma IA participa desse caminho.
- `sigss/`:
  - `sigss-identificacao.user.js`: userscript (Tampermonkey) que lê a identificação do paciente aberto no SIGSS e abre este app já preenchido. É cópia idêntica de `sigss-userscript/sigss-extrator-identificacao.user.js` do repositório privado skabite/Extrator, onde ficam os testes de contrato. Mudar lá, copiar para cá sem alterar nada e subir a `@version`. **Não se atualiza sozinho** (`@downloadURL none`, desde a 0.5.2): o script roda dentro do prontuário, e atualizar deste site público faria da conta do GitHub uma chave para pôr código no SIGSS de todo PC que o instalou. Versão nova = reinstalar na mão pelo link. Nunca religar. O cabeçalho não leva o nome do autor (pedido dele).
  - favorito (bookmarklet) que lança vários procedimentos de uma vez no SIGSS de Santa Maria. Editar `lancar.js` e rodar `python3 sigss/montar.py` para gerar o `index.html` de instalação. Usa as funções da própria tela (`grava`, `novo`, `selectItemChosen`).
  - Não guardar HAR nem nada com dados de paciente no repositório.
- `fichas/`, `indice.json`, `fontes.md`, `baixar.py`: fichas de notificação do SINAN.

## Preferências do usuário

- Layout em tons pastéis e limpo, só com o essencial na tela.
- Paleta (escolhida por ele em 09/12/2026): off-white quente, laranja pastel claro, cinza um pouco mais claro que o grafite e preto. No app, laranja marca o que está selecionado, o botão principal e o campo que falta preencher; bege neutro marca o campo preenchido. Vale também para a página do favorito (`sigss/modelo.html`) e para o painel do userscript do SIGSS. As variáveis ficam no `:root` do `modelos/index.html`, com a versão escura logo abaixo; contraste conferido (texto 4,5:1 ou mais).
- Datas sempre em dd/mm/aaaa, inclusive nos termos.
- Texto sem marcas de texto gerado por IA:
  - sem comparações frequentes ("mais X que Y", "em vez de", "X, mas não Y");
  - sem títulos com epíteto ("Introdução: o que interessa") e sem separadores enfeitados (" · ");
  - sem frases que explicam o óbvio.
- Orientações ao paciente no estilo das folhas do serviço: frases curtas, no infinitivo, com "Sinais de alarme: … Nesses casos, …" no fim.
