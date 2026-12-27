# Fichas, termos e SIGSS

Ferramentas de apoio à atenção primária de Santa Maria (RS). Rodam no navegador, de graça, e nenhum dado de paciente é enviado ou guardado por elas.

**Estado:** em uso e em desenvolvimento (dezembro de 2026).

| Ferramenta | Para que serve | Abrir |
|---|---|---|
| Evoluções e Termos | preenche evolução, termo de consentimento e orientações de procedimentos ambulatoriais (DIU, Implanon, pequenas cirurgias, infiltração), prontos para copiar ou imprimir | [página](https://skabite.github.io/fichas-notificacao/) |
| Script do SIGSS | lê a identificação do paciente aberto no prontuário e abre o app acima já preenchido | [instalar](https://skabite.github.io/fichas-notificacao/sigss/sigss-identificacao.user.js) |
| Lançar procedimentos | um botão na barra de favoritos que lança vários procedimentos do mesmo paciente de uma vez no SIGSS | [instruções](https://skabite.github.io/fichas-notificacao/sigss/) |
| Fichas do SINAN | 50 fichas de notificação em PDF e uma lista de 92 agravos com prazo e sistema de cada um | [pasta](fichas) e [lista](indice.json) |

## Como usar

**Evoluções e Termos.** Abra a página, escolha o procedimento e preencha os campos. Confira sempre o texto antes de assinar ou colar no prontuário.

**Script do SIGSS.** Precisa da extensão Tampermonkey no navegador. Com ela instalada, abra o link "instalar" e confirme. No SIGSS, com um paciente aberto, use "Abrir termos". O script não se atualiza sozinho, de propósito: para trocar de versão, abra o link e instale de novo.

**Lançar procedimentos.** Siga as instruções da página. O botão usa a própria tela do SIGSS e para se ela mostrar alguma pergunta ou erro.

**Fichas do SINAN.** Foram baixadas do portal do SINAN em 03/11/2026 e seguem a Portaria GM/MS nº 11.211/2026. As fontes e as limitações estão em [fontes.md](fontes.md). Confira no portal se há versão mais nova antes de imprimir em quantidade.

## Avisos

- Projeto independente, sem relação oficial com a prefeitura, o Ministério da Saúde ou o fornecedor do SIGSS.
- Os termos seguem os modelos usados no serviço. Outro serviço precisa revisar os textos antes de usar.

## Para quem mexe no código

O mapa das pastas e as regras estão no [CLAUDE.md](CLAUDE.md). Para atualizar as fichas e a lista: `python3 baixar.py`.

## Licença

- **Textos escritos para o projeto:** [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.pt-br). Pode usar e adaptar, citando a fonte.
- **Código:** MIT (ver `LICENSE`). O script do SIGSS (`sigss/sigss-identificacao.user.js`) é GPL-3.0, como o projeto de onde ele vem.

Ficam de fora, porque não são do projeto: os modelos de evolução, termo e orientação que vieram do serviço, a imagem da requisição de anatomopatológico, as fichas do SINAN (Ministério da Saúde) e as fontes de `modelos/fontes/`, que têm licença própria (OFL).
