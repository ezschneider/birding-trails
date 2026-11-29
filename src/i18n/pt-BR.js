/** Visitor-facing strings (keys in English, values in Brazilian Portuguese). */
export default {
  site: {
    title: 'Trilhas de Passarinhada',
    intro: 'Caminhe por trilhas em 3D e encontre as aves que fotografei em cada bioma.',
  },
  trails: {
    atlanticForest: { title: 'Mata Atlântica' },
  },
  home: {
    birdCount: '{count} aves',
    birdCountOne: '1 ave',
    progress: '{seen}/{total} aves vistas',
    progressOne: '{seen}/1 ave vista',
    totalProgress: 'Total: {seen} de {total} aves vistas',
  },
  trail: {
    enter: 'Entrar na trilha',
    resume: 'Continuar',
    backHome: 'Voltar ao início',
    loading: 'Carregando...',
    loadError: 'Não foi possível carregar a trilha.',
    notFound: 'Trilha não encontrada.',
    instructions: 'Clique para capturar o mouse. Use W A S D para andar, Shift para correr e o mouse para olhar. Pressione E perto de uma moldura para ver a foto e Tab para abrir o caderno de campo. Esc libera o mouse.',
  },
  gallery: {
    prompt: 'Pressione E / toque para ver',
    lookUp: 'Algo brilha no alto: olhe para cima',
    close: 'Fechar',
    photoAlt: 'Foto de {name}',
    photoLoading: 'Carregando foto em alta resolução...',
    notebook: 'Caderno de campo',
    notebookOpen: 'Caderno de campo ({seen}/{total}). Atalho: Tab',
    notebookSummary: '{seen} de {total} aves vistas',
    notebookHelp: 'Escolha uma ave para ir até a foto dela.',
    seen: 'Vista',
    missing: 'Ainda não vista',
    goTo: 'Ir até a foto: {name}',
    seenMark: 'Vista',
  },
};
