# Trilhas de Passarinhada

Portfólio interativo das minhas fotos de aves: o visitante caminha em primeira pessoa por
trilhas na natureza, uma por bioma brasileiro, e encontra pelo caminho estações com as fotos.
A primeira trilha é a **Mata Atlântica**.

Site publicado: **https://ezschneider.github.io/birding-trails/**

Tudo (terreno, plantas, luz, neblina e som ambiente) é gerado por código com Three.js.
Os únicos arquivos externos são as minhas fotos e gravações.

---

## Como rodar (Docker)

Não é preciso ter Node instalado: tudo roda no Docker.

```bash
docker compose up dev
```

Abra **http://localhost:5173/birding-trails/**. O servidor recarrega sozinho quando um arquivo muda.

Para instalar uma dependência nova: `docker compose run --rm dev npm install <pacote>`.

## Como gerar o build

```bash
docker compose run --rm build
```

Isso gera as miniaturas das fotos (`scripts/thumbs.mjs`) e depois o site final em `dist/`.

---

## Como adicionar as minhas fotos

Cada trilha tem sua pasta de dados em `public/trails/<trilha>/`. Para a Mata Atlântica:

```
public/trails/atlantic-forest/
  cover.jpg            ← imagem do card na tela inicial
  photos/
    birds.json         ← a lista de aves da trilha
    saira-sete-cores.jpg
    ...
  songs/
    saira-sete-cores.mp3
    ...
```

1. **Coloque a foto** (`.jpg`) em `public/trails/atlantic-forest/photos/`. Pode ser em alta
   resolução: ela só é baixada quando o visitante abre a estação. Na cena aparece uma
   miniatura de 800 px, gerada automaticamente no build e nunca distorcida nem cortada.
2. **(Opcional) Coloque o canto** (`.mp3`) em `public/trails/atlantic-forest/songs/`.
   Se o arquivo existir, ele toca espacializado perto da estação. Se não existir, nada toca.
3. **Adicione (ou edite) a entrada** em `photos/birds.json`:

```json
{
  "id": "saira-sete-cores",
  "file": "saira-sete-cores.jpg",
  "commonName": "Saíra-sete-cores",
  "scientificName": "Tangara seledon",
  "location": "Domingos Martins, ES",
  "date": "2025-08-14",
  "note": "Texto curto opcional sobre a foto.",
  "habitat": "canopy",
  "song": "saira-sete-cores.mp3"
}
```

| Campo | O que é |
|---|---|
| `id` | Identificador único, sem espaços nem acentos (ex.: `saira-sete-cores`). Usado para salvar o progresso do caderno de campo. |
| `file` | Nome do arquivo da foto dentro de `photos/`. |
| `commonName` | Nome popular, como aparece para o visitante. |
| `scientificName` | Nome científico (aparece em itálico). |
| `location` | Onde a foto foi feita. |
| `date` | Data no formato `AAAA-MM-DD` (o site mostra como "14 de agosto de 2025"). |
| `note` | Texto curto opcional. Pode deixar `""`. |
| `habitat` | Onde a estação fica na trilha (veja abaixo). |
| `song` | Nome do `.mp3` dentro de `songs/`. Opcional: pode omitir ou deixar `""`. |

**Valores de `habitat`:**

- `ground`: no chão, ao lado da trilha
- `understory`: no sub-bosque, de 1 a 2 m de altura
- `trunk`: num tronco, de 2 a 4 m
- `canopy`: no alto da copa; o visitante precisa olhar para cima
- `water`: na margem do córrego
- `clearing`: numa clareira iluminada
- `open-field`: campo aberto (para biomas futuros, como o Pantanal)
- `sky`: moldura flutuando no alto (para biomas abertos)

As estações aparecem **na ordem do `birds.json`** ao longo da trilha. A exceção são as de
`water`, que ficam onde a trilha encontra o córrego.

**Substituindo os exemplos:** as 6 aves atuais são exemplos com imagens provisórias (cor
sólida + nome). Basta sobrescrever o `.jpg` com a sua foto, de preferência com o mesmo nome,
e ajustar os textos no `birds.json`. As miniaturas antigas são regeneradas no próximo build.

**Capa da trilha:** `cover.jpg` hoje é uma imagem renderizada da própria cena. Se você
colocar a sua, ela nunca será sobrescrita: o script `scripts/cover.mjs` só regenera a capa
enquanto ela for a que ele mesmo gerou.

---

## Como criar uma trilha nova (outro bioma)

Resumo:

1. Crie `src/trails/<id>/` (ex.: `pantanal`) com `index.js` exportando o contrato da trilha:
   terreno, flora, preset de atmosfera, preset de som e 6 pontos de vista.
2. Registre a trilha em `src/trails/index.js`.
3. Crie `public/trails/<id>/` com `cover.jpg`, `photos/birds.json`, as fotos e `songs/`.
4. Adicione o título em `src/i18n/pt-BR.js`.

O motor (`src/engine/`) é compartilhado. Cada trilha só descreve o seu bioma: formato do
terreno, quais plantas e como espalhá-las, cor da luz e da neblina, sons. Abrir uma trilha
nunca baixa o código das outras.

Guia completo (em inglês): [`docs/ADDING_A_TRAIL.md`](docs/ADDING_A_TRAIL.md).

---

## Deploy no GitHub Pages

Todo `git push` na branch `main` dispara o workflow `.github/workflows/deploy.yml`, que:

1. faz o build dentro do mesmo container `node:22-alpine` usado localmente;
2. publica a pasta `dist/` no GitHub Pages.

Em 2 a 3 minutos o site atualizado está em https://ezschneider.github.io/birding-trails/.
O andamento aparece na aba **Actions** do repositório. As rotas usam `#` (ex.:
`#/atlantic-forest`), então funcionam no Pages sem configuração extra.

---

## Controles

**Computador**

- Clique em "Entrar na trilha" e mova o mouse para olhar
- `W A S D` para andar, `Shift` para correr
- `E` para abrir a foto quando estiver perto de uma estação; `Esc` para fechar
- `Tab` abre o caderno de campo (lista de aves vistas e as que faltam; clique para ir até a estação)
- O **Menu** tem: qualidade gráfica (Alta/Média/Baixa), som, passeio guiado e voltar ao início

**Celular**

- O **passeio guiado** liga sozinho: a câmera percorre a trilha e para em cada estação
- Joystick à esquerda para andar, arrastar à direita para olhar
- Toque no aviso perto de uma moldura para ver a foto. Tocar ou arrastar pausa o passeio

O visitante anda na trilha e um pouco fora dela (até ~10 m), sem paredes visíveis.

**Parâmetros de depuração (na URL)**

- `#/atlantic-forest?view=3`: abre num dos 6 pontos de vista fixos (1 a 6)
- `?station=2&open=1`: vai até a estação 2 e abre a foto; `&notebook=1` abre o caderno
- `?bench=1`: caminhada automática de 30 s com relatório de fps, p99 e draw calls
  (`&quality=low|medium|high` força a qualidade)

## Scripts úteis

- **Capturas de tela** dos pontos de vista, estações, foto aberta e caderno, em `shots/`:
  `docker compose up -d dev && docker compose run --rm shots`
- **Teste do teclado e do passeio guiado:** veja o cabeçalho de `scripts/test-tour.mjs`
- **Medição de desempenho nos 3 níveis:** veja o cabeçalho de `scripts/bench.mjs`

---

## Créditos

- [three.js](https://threejs.org/) e [Vite](https://vitejs.dev/) (MIT)
- [sharp](https://sharp.pixelplumbing.com/) e [Playwright](https://playwright.dev/) (Apache-2.0)
- Inspiração: [Noniv/abyssal-garden](https://github.com/Noniv/abyssal-garden)
- Terreno, vegetação, luz e som gerados por código, sem modelos ou texturas de terceiros
- Fotos e gravações das aves: © Ezequiel Schneider, todos os direitos reservados

Detalhes em [`CREDITS.md`](CREDITS.md).
