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
  "kind": "bird",
  "model": "seven-colored-tanager",
  "file": "saira-sete-cores.jpg",
  "commonName": "Saíra-sete-cores",
  "scientificName": "Tangara seledon",
  "location": "Parque Municipal, Domingos Martins, ES",
  "date": "2026-06-19",
  "note": "",
  "habitat": "canopy",
  "song": "saira-sete-cores.mp3",
  "conservation": "Pouco preocupante (IUCN)",
  "facts": [
    "É endêmica da Mata Atlântica...",
    "O nome vem da plumagem...",
    "Come principalmente frutos pequenos e insetos..."
  ]
}
```

| Campo | O que é |
|---|---|
| `id` | Identificador único, sem espaços nem acentos (ex.: `saira-sete-cores`). Usado para salvar o progresso do caderno de campo. |
| `kind` | Tipo de animal: `bird` (ave), `reptile` (réptil) etc. Define o ícone na ficha e no caderno. |
| `model` | Modelo 3D que aparece no ponto de observação (ex.: `seven-colored-tanager`, `tegu`, `generic-passerine`). Sem `model`, a estação mostra a foto numa placa de madeira. |
| `file` | Nome do arquivo da foto dentro de `photos/`. |
| `commonName` | Nome popular, como aparece para o visitante. |
| `scientificName` | Nome científico (aparece em itálico). |
| `location` | Onde a foto foi feita. |
| `date` | Data no formato `AAAA-MM-DD` (o site mostra como "19 de junho de 2026"). |
| `note` | Texto curto opcional. Pode deixar `""`. |
| `habitat` | Onde a estação fica na trilha (veja abaixo). |
| `song` | Nome do `.mp3` dentro de `songs/`. Opcional: pode omitir ou deixar `""`. |
| `conservation` | Status de conservação, mostrado na ficha (ex.: "Pouco preocupante (IUCN)"). |
| `facts` | Lista de curiosidades, mostrada na ficha quando o visitante se aproxima. |
| `camera` | Opcional. Só use para corrigir os dados técnicos lidos da foto (veja abaixo). |

**Dados da câmera (EXIF):** câmera, lente, distância focal, abertura, velocidade e ISO são
lidos automaticamente do próprio `.jpg` a cada build (`scripts/exif.mjs`, que gera
`photos/exif.json`) e aparecem na borda direita do quadro. Coordenadas de GPS nunca são
publicadas. Se quiser corrigir algum valor, adicione na entrada:

```json
"camera": { "lens": "FE 200-600mm F5.6-6.3 G OSS", "iso": "ISO 1250" }
```

**Modelos 3D disponíveis hoje:** `seven-colored-tanager` (saíra-sete-cores), `tegu` (teiú) e
`generic-passerine` (pássaro genérico). Novos modelos são gerados por código em
`src/trails/<trilha>/fauna/` usando o kit `src/engine/fauna-kit/`.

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

**Substituindo os exemplos:** as estações 1 (saíra-sete-cores) e 2 (teiú) já têm suas fotos
reais. As estações 3 a 6 ainda são exemplos com imagens provisórias (cor sólida + nome). Basta
sobrescrever o `.jpg` com a sua foto, de preferência com o mesmo nome, e ajustar os textos no
`birds.json`. As miniaturas são regeneradas no próximo build.

**Como o visitante vê cada animal:** na beira da trilha há um ponto de observação (uma estaca
com o emblema de binóculo). O animal fica perto dele: as aves pousadas num galho, os répteis
no chão, com pequenos movimentos naturais. Quem se aproxima vê a **ficha** do animal, com
curiosidades e status de conservação. Com `E` (ou um toque), a foto abre como um **quadro**:
passe-partout branco, com a borda direita mais larga trazendo os dados da câmera.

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
- `?station=1&orbit=60`: olha o animal da estação 1 a partir de outro ângulo (para conferir galhos e apoio)
- `?fauna=tegu`: mostra só o modelo 3D, num ponto neutro (para ajustar modelos)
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
