export type ToonShortCode = '2' | '3' | '4' | '5';

export type ToonShortCategory = 'como_construir' | 'curiosidade' | 'historia';

export type ToonCharId = 'kael' | 'mira' | 'elgato' | 'prof';

export type ToonPose =
  | 'idle'
  | 'wave'
  | 'point'
  | 'panic'
  | 'hammer'
  | 'celebrate'
  | 'think'
  | 'walk'
  | 'dive'
  | 'look';

export type ToonEmotion = 'none' | 'alert' | 'question' | 'idea' | 'sparkle' | 'angry' | 'heart' | 'sweat';

export type ToonBadgeKind = 'hook' | 'error' | 'fix' | 'fact' | 'twist' | 'win';

export interface ToonActSpec {
  id: number;
  start: number;
  end: number;
  title: string;
  shortLabel: string;
  stepTag: string;
}

export interface ToonCaptionCue {
  id: string;
  start: number;
  end: number;
  text: string;
  narration: string;
  speaker?: ToonCharId | 'narrator';
  badge?: {
    kind: ToonBadgeKind;
    label: string;
    detail?: string;
  };
  progressTag?: string;
}

export interface ToonEpisodeSpec {
  code: ToonShortCode;
  title: string;
  subtitle: string;
  category: ToonShortCategory;
  categoryLabel: string;
  accentHex: string;
  secondaryHex: string;
  duration: number;
  acts: ToonActSpec[];
  cues: ToonCaptionCue[];
  voiceRate: number;
  voicePitch: number;
}

export const TOON_EPISODE_CODES: ToonShortCode[] = ['2', '3', '4', '5'];

export const TOON_EPISODES: Record<ToonShortCode, ToonEpisodeSpec> = {
  '2': {
    code: '2',
    title: 'CASA NA ÁRVORE 3D',
    subtitle: 'Como construir sem derrubar a árvore!',
    category: 'como_construir',
    categoryLabel: 'COMO CONSTRUIR',
    accentHex: '#4ade80',
    secondaryHex: '#f59e0b',
    duration: 54.0,
    voiceRate: 1.14,
    voicePitch: 1.05,
    acts: [
      { id: 1, start: 0, end: 8.5, title: 'ERRO #1 · PREGOS NO TRONCO', shortLabel: 'Erro Tronco', stepTag: 'PASSO 1/6' },
      { id: 2, start: 8.5, end: 17.5, title: 'SUPORTES & DECK DE MADEIRA', shortLabel: 'Base', stepTag: 'PASSO 2/6' },
      { id: 3, start: 17.5, end: 26.5, title: 'PAREDES & JANELAS PANORÂMICAS', shortLabel: 'Paredes', stepTag: 'PASSO 3/6' },
      { id: 4, start: 26.5, end: 35.5, title: 'TELHADO DUPLO & CLARABOIA', shortLabel: 'Telhado', stepTag: 'PASSO 4/6' },
      { id: 5, start: 35.5, end: 44.5, title: 'ESCADA FIRME & LUZES QUENTES', shortLabel: 'Escada', stepTag: 'PASSO 5/6' },
      { id: 6, start: 44.5, end: 54.0, title: 'PRONTA · TIROLESA & FESTA!', shortLabel: 'Final', stepTag: 'PRONTO ✓' },
    ],
    cues: [
      {
        id: 't2-c1',
        start: 0,
        end: 4.2,
        text: 'NUNCA pregue sua casa direto na árvore!',
        narration: 'Nunca pregue sua casa na árvore direto no tronco!',
        speaker: 'kael',
        badge: { kind: 'hook', label: 'NUNCA FAÇA ISSO!', detail: 'A árvore cresce e rasga a madeira' },
      },
      {
        id: 't2-c2',
        start: 4.2,
        end: 8.5,
        text: 'Com o vento forte... tudo despenca!',
        narration: 'Com um vento forte, tudo entorta e despenca!',
        speaker: 'mira',
        badge: { kind: 'error', label: 'ERRO #1', detail: 'Sem apoio diagonal reforçado' },
      },
      {
        id: 't2-c3',
        start: 8.5,
        end: 13.0,
        text: 'FIX: use abraçadeiras de aço e vigas em X!',
        narration: 'O certo é usar abraçadeiras de aço e vigas inclinadas em formato de X.',
        speaker: 'kael',
        badge: { kind: 'fix', label: 'SOLUÇÃO PRO', detail: 'Abraçadeiras + vigas em diagonal' },
      },
      {
        id: 't2-c4',
        start: 13.0,
        end: 17.5,
        text: 'Agora encaixe o deck nivelado e firme!',
        narration: 'Agora encaixe as tábuas do deck bem niveladas e firmes.',
        speaker: 'kael',
        badge: { kind: 'fact', label: 'BASE TRAVADA', detail: 'Madeira tratada anti-chuva' },
      },
      {
        id: 't2-c5',
        start: 17.5,
        end: 22.0,
        text: 'Sem janela? Parece uma caixa abafada!',
        narration: 'Se fechar tudo sem janela, vai virar uma caixa quente e escura!',
        speaker: 'mira',
        badge: { kind: 'error', label: 'ERRO #2', detail: 'Sem ventilação nem vista' },
      },
      {
        id: 't2-c6',
        start: 22.0,
        end: 26.5,
        text: 'Suba paredes leves com janelões abertos!',
        narration: 'Suba paredes leves com janelas grandes pra entrar sol e brisa.',
        speaker: 'kael',
        badge: { kind: 'fix', label: 'CONFORTO 10/10', detail: 'Vista panorâmica da floresta' },
      },
      {
        id: 't2-c7',
        start: 26.5,
        end: 31.0,
        text: 'Telhado reto junta chuva e vaza tudo!',
        narration: 'Telhado reto acumula água da chuva e vaza dentro da casa!',
        speaker: 'mira',
        badge: { kind: 'error', label: 'ERRO #3', detail: 'Goteira garantida no inverno' },
      },
      {
        id: 't2-c8',
        start: 31.0,
        end: 35.5,
        text: 'Telhado inclinado + claraboia = zero goteira!',
        narration: 'Faça um telhado inclinado com telhas sobrepostas e claraboia no topo.',
        speaker: 'kael',
        badge: { kind: 'fix', label: 'À PROVA DE CHUVA', detail: 'Água escorre rápido pro lado' },
      },
      {
        id: 't2-c9',
        start: 35.5,
        end: 40.0,
        text: 'Escada de corda balança demais na subida!',
        narration: 'Escada de corda bamba é perigosa e difícil de subir!',
        speaker: 'mira',
        badge: { kind: 'error', label: 'ERRO #4', detail: 'Troque por escada fixa!' },
      },
      {
        id: 't2-c10',
        start: 40.0,
        end: 44.5,
        text: 'Escada com corrimão + cordão de lanternas!',
        narration: 'Coloque uma escada de madeira com corrimão e lanternas quentes na varanda.',
        speaker: 'kael',
        badge: { kind: 'fix', label: 'LUZ & SEGURANÇA', detail: 'Fica linda até à noite' },
      },
      {
        id: 't2-c11',
        start: 44.5,
        end: 49.5,
        text: 'Casa na árvore DOS SONHOS pronta em 3D!',
        narration: 'Olha só essa casa na árvore pronta! Visual de filme!',
        speaker: 'mira',
        badge: { kind: 'win', label: 'OBRA PRONTA!', detail: 'Forte, ventilada e iluminada' },
      },
      {
        id: 't2-c12',
        start: 49.5,
        end: 54.0,
        text: 'Curtiu? Teste os códigos 3, 4 e 5!',
        narration: 'Curtiu? Então digita os códigos três, quatro e cinco pra ver os próximos vídeos!',
        speaker: 'kael',
        badge: { kind: 'win', label: 'PRÓXIMO SHORT', detail: 'Códigos: 3 · 4 · 5' },
      },
    ],
  },

  '3': {
    code: '3',
    title: '3 SEGREDOS DO OCEANO & CÉU',
    subtitle: 'Curiosidades insanas explicadas em 3D!',
    category: 'curiosidade',
    categoryLabel: 'CURIOSIDADE',
    accentHex: '#38bdf8',
    secondaryHex: '#facc15',
    duration: 54.0,
    voiceRate: 1.15,
    voicePitch: 1.08,
    acts: [
      { id: 1, start: 0, end: 18.0, title: 'SEGREDO #1 · POR QUE O CÉU É AZUL?', shortLabel: 'Céu Azul', stepTag: 'FATO 1/3' },
      { id: 2, start: 18.0, end: 36.0, title: 'SEGREDO #2 · DE ONDE VEM O SAL?', shortLabel: 'Mar Salgado', stepTag: 'FATO 2/3' },
      { id: 3, start: 36.0, end: 54.0, title: 'SEGREDO #3 · MONSTROS DAS FOSSAS!', shortLabel: 'Fundo do Mar', stepTag: 'FATO 3/3' },
    ],
    cues: [
      {
        id: 't3-c1',
        start: 0,
        end: 5.0,
        text: 'A água do mar NÃO é azul! Sabia disso?',
        narration: 'Sabia que a água do mar não é azul de verdade? Nem o céu!',
        speaker: 'prof',
        badge: { kind: 'hook', label: 'MITO QUEBRADO!', detail: '3 segredos que quase ninguém explica' },
      },
      {
        id: 't3-c2',
        start: 5.0,
        end: 11.5,
        text: 'A luz do Sol é BRANCA e guarda todas as cores!',
        narration: 'A luz do Sol parece branca, mas mistura todas as cores do arco-íris.',
        speaker: 'prof',
        badge: { kind: 'fact', label: 'PRISMA SOLAR', detail: '7 cores dentro de 1 raio' },
      },
      {
        id: 't3-c3',
        start: 11.5,
        end: 18.0,
        text: 'O ar espalha o AZUL 10x mais que o vermelho!',
        narration: 'Quando bate no ar, a cor azul se espalha dez vezes mais e pinta todo o céu!',
        speaker: 'mira',
        badge: { kind: 'win', label: 'ESPALHAMENTO', detail: 'E no pôr do sol sobra o laranja!' },
      },
      {
        id: 't3-c4',
        start: 18.0,
        end: 24.0,
        text: 'Agora... por que o oceano é tão SALGADO?',
        narration: 'Agora a pergunta mais louca: quem colocou tanto sal dentro do mar?',
        speaker: 'mira',
        badge: { kind: 'hook', label: 'FATO #2', detail: 'Parece sopa de sal gigante!' },
      },
      {
        id: 't3-c5',
        start: 24.0,
        end: 30.0,
        text: 'A chuva derrete minerais das rochas dos rios!',
        narration: 'A chuva lava pedacinhos de minerais das montanhas e os rios levam tudo pro mar.',
        speaker: 'prof',
        badge: { kind: 'fact', label: 'CICLO DO SAL', detail: 'Milhões de anos carregando minerais' },
      },
      {
        id: 't3-c6',
        start: 30.0,
        end: 36.0,
        text: 'O Sol evapora a água... mas o SAL fica preso!',
        narration: 'O sol puxa só a água pura pras nuvens, deixando o sal acumulado há bilhões de anos!',
        speaker: 'prof',
        badge: { kind: 'win', label: 'SAL ACUMULADO', detail: '35 gramas por litro de água!' },
      },
      {
        id: 't3-c7',
        start: 36.0,
        end: 42.0,
        text: 'Mergulhando 11 KM abaixo da superfície!',
        narration: 'E se a gente descer onze quilômetros até a fossa mais funda do planeta?',
        speaker: 'mira',
        badge: { kind: 'twist', label: 'FATO #3 · 11.000m', detail: 'Mais fundo que o Monte Everest!' },
      },
      {
        id: 't3-c8',
        start: 42.0,
        end: 48.0,
        text: 'Pressão igual a 100 elefantes num dedão!',
        narration: 'A pressão lá embaixo esmagaria um carro! É como cem elefantes em cima de uma pessoa!',
        speaker: 'prof',
        badge: { kind: 'error', label: 'PRESSÃO EXTREMA', detail: '1.100 vezes maior que a da praia' },
      },
      {
        id: 't3-c9',
        start: 48.0,
        end: 54.0,
        text: 'E mesmo assim... peixes BRILHAM no escuro!',
        narration: 'Mesmo no breu total, existem peixes que criam a própria luz pra sobreviver!',
        speaker: 'mira',
        badge: { kind: 'win', label: 'BIOLUMINESCÊNCIA', detail: 'A natureza é surreal!' },
      },
    ],
  },

  '4': {
    code: '4',
    title: 'O MISTÉRIO DA ILHA RELÓGIO',
    subtitle: 'História animada de suspense em Toon 3D!',
    category: 'historia',
    categoryLabel: 'HISTÓRIA VIRAL',
    accentHex: '#f59e0b',
    secondaryHex: '#a78bfa',
    duration: 56.0,
    voiceRate: 1.06,
    voicePitch: 0.96,
    acts: [
      { id: 1, start: 0, end: 11.5, title: 'ATO I · 03:00 DA MANHÃ', shortLabel: '03:00 AM', stepTag: 'ATO 1/5' },
      { id: 2, start: 11.5, end: 23.0, title: 'ATO II · O ENCONTRO NA PRAÇA', shortLabel: 'El Gato', stepTag: 'ATO 2/5' },
      { id: 3, start: 23.0, end: 35.0, title: 'ATO III · AS ENGRENAGENS PARARAM', shortLabel: 'Torre', stepTag: 'ATO 3/5' },
      { id: 4, start: 35.0, end: 46.5, title: 'ATO IV · O PONTEIRO VOLTOU!', shortLabel: 'Twist!', stepTag: 'ATO 4/5' },
      { id: 5, start: 46.5, end: 56.0, title: 'ATO V · O PORTAL DOURADO', shortLabel: 'Portal', stepTag: 'ATO 5/5' },
    ],
    cues: [
      {
        id: 't4-c1',
        start: 0,
        end: 5.8,
        text: 'Todo dia às 3h... essa ilha congela o tempo.',
        narration: 'Ninguém acreditava, mas todo dia às três da manhã, aquela ilha congelava o tempo.',
        speaker: 'narrator',
        badge: { kind: 'hook', label: '03:00 DA MANHÃ', detail: 'O segredo da Ilha Relógio' },
      },
      {
        id: 't4-c2',
        start: 5.8,
        end: 11.5,
        text: 'As lanternas param no ar. O vento some.',
        narration: 'As lanternas flutuantes travavam no ar e nem o vento tinha coragem de soprar.',
        speaker: 'kael',
        badge: { kind: 'fact', label: 'SILÊNCIO TOTAL', detail: 'Só se ouvia o relógio central' },
      },
      {
        id: 't4-c3',
        start: 11.5,
        end: 17.5,
        text: 'Kael ouviu passos atrás da fonte antiga...',
        narration: 'Kael caminhou pela praça deserta e ouviu passos rápidos atrás da fonte.',
        speaker: 'kael',
        badge: { kind: 'fact', label: 'QUEM ESTÁ AÍ?', detail: 'Algo se mexeu na sombra' },
      },
      {
        id: 't4-c4',
        start: 17.5,
        end: 23.0,
        text: 'Era El Gato! "Não olhe pro relógio ainda!"',
        narration: 'Era El Gato, segurando uma chave brilhante! Ele sussurrou: não olhe pro relógio ainda!',
        speaker: 'elgato',
        badge: { kind: 'twist', label: 'EL GATO CHEGOU', detail: 'Ele sabia o segredo há anos' },
      },
      {
        id: 't4-c5',
        start: 23.0,
        end: 29.0,
        text: 'As engrenagens gigantes pararam com um estrondo!',
        narration: 'De repente, as engrenagens gigantes da torre travaram com um estrondo metálico!',
        speaker: 'narrator',
        badge: { kind: 'error', label: 'TRAVOU TUDO!', detail: 'Faltava 1 dente na engrenagem' },
      },
      {
        id: 't4-c6',
        start: 29.0,
        end: 35.0,
        text: 'El Gato entregou a engrenagem de ouro a Kael!',
        narration: 'El Gato tirou a última peça de ouro da mochila: só você consegue girar de volta!',
        speaker: 'elgato',
        badge: { kind: 'fix', label: 'CHAVE DO TEMPO', detail: 'Encaixe antes da última badalada' },
      },
      {
        id: 't4-c7',
        start: 35.0,
        end: 40.8,
        text: 'PLOT TWIST: a ilha não parava... ela voltava!',
        narration: 'E aí veio o maior susto: o relógio não tava parado! Ele tava voltando pro passado!',
        speaker: 'kael',
        badge: { kind: 'twist', label: 'PLOT TWIST!', detail: 'O ponteiro girou ao contrário!' },
      },
      {
        id: 't4-c8',
        start: 40.8,
        end: 46.5,
        text: 'Um feixe dourado cortou o céu da praça!',
        narration: 'O céu virou dourado, as lanternas subiram e a torre abriu uma passagem secreta!',
        speaker: 'narrator',
        badge: { kind: 'twist', label: 'PORTAL ABERTO', detail: 'Luz mágica da aurora' },
      },
      {
        id: 't4-c9',
        start: 46.5,
        end: 51.5,
        text: 'Cada noite escondia o portal pra uma nova ilha!',
        narration: 'Todo esse tempo, a torre guardava o portal secreto pra um novo mundo!',
        speaker: 'elgato',
        badge: { kind: 'win', label: 'MISTÉRIO RESOLVIDO', detail: 'A aventura apenas começou' },
      },
      {
        id: 't4-c10',
        start: 51.5,
        end: 56.0,
        text: 'Parte 2? Deixa aí nos comentários! (Cód. 2-5)',
        narration: 'Quer a parte dois dentro do portal? Explora os códigos dois, três, quatro e cinco!',
        speaker: 'kael',
        badge: { kind: 'win', label: 'FIM DO ATO I', detail: 'Códigos: 2 · 3 · 4 · 5' },
      },
    ],
  },

  '5': {
    code: '5',
    title: 'BUNKER SUBTERRÂNEO SECRETO',
    subtitle: 'Como esconder uma base embaixo da grama!',
    category: 'como_construir',
    categoryLabel: 'COMO CONSTRUIR',
    accentHex: '#fb923c',
    secondaryHex: '#22d3ee',
    duration: 54.0,
    voiceRate: 1.15,
    voicePitch: 1.04,
    acts: [
      { id: 1, start: 0, end: 9.0, title: 'ERRO #1 · ALÇAPÃO CHAMATIVO', shortLabel: 'Camuflagem', stepTag: 'PASSO 1/6' },
      { id: 2, start: 9.0, end: 18.0, title: 'CAIXA DE CONCRETO & DRENAGEM', shortLabel: 'Escavar', stepTag: 'PASSO 2/6' },
      { id: 3, start: 18.0, end: 27.0, title: 'FILTRO DE AR ESCONDIDO NA PEDRA', shortLabel: 'Ventilação', stepTag: 'PASSO 3/6' },
      { id: 4, start: 27.0, end: 36.0, title: 'ESCADA INTERNA & PORTA BLINDADA', shortLabel: 'Acesso', stepTag: 'PASSO 4/6' },
      { id: 5, start: 36.0, end: 45.0, title: 'QUARTO GAMER, CAMA & ESTOQUE', shortLabel: 'Interior', stepTag: 'PASSO 5/6' },
      { id: 6, start: 45.0, end: 54.0, title: 'PERISCÓPIO SECRETO & BASE PRONTA!', shortLabel: 'Final', stepTag: 'PRONTO ✓' },
    ],
    cues: [
      {
        id: 't5-c1',
        start: 0,
        end: 4.5,
        text: 'Quer esconder uma base debaixo do quintal?',
        narration: 'Quer construir um bunker secreto invisível bem debaixo da grama?',
        speaker: 'kael',
        badge: { kind: 'hook', label: 'BASE INVISÍVEL', detail: 'Corte raio-X passo a passo' },
      },
      {
        id: 't5-c2',
        start: 4.5,
        end: 9.0,
        text: 'Porta de ferro no chão? TODO MUNDO VÊ!',
        narration: 'Mas nunca coloque porta de ferro brilhando na grama! Todo mundo vai achar na hora!',
        speaker: 'mira',
        badge: { kind: 'error', label: 'ERRO #1', detail: 'Use tampa camuflada de grama!' },
      },
      {
        id: 't5-c3',
        start: 9.0,
        end: 13.5,
        text: 'Sem concreto e dreno, a chuva alaga tudo!',
        narration: 'Se cavar só na terra, a primeira chuva forte transforma sua base numa piscina de lama.',
        speaker: 'kael',
        badge: { kind: 'error', label: 'ERRO #2', detail: 'Bunker virou aquário!' },
      },
      {
        id: 't5-c4',
        start: 13.5,
        end: 18.0,
        text: 'FIX: caixa selada + brita drenante embaixo!',
        narration: 'A solução é parede grossa de concreto e camada de pedra com bomba de dreno embaixo.',
        speaker: 'kael',
        badge: { kind: 'fix', label: 'SECO PRA SEMPRE', detail: 'Estrutura reforçada 3D' },
      },
      {
        id: 't5-c5',
        start: 18.0,
        end: 22.5,
        text: 'E o ar pra respirar? Faltou ventilação!',
        narration: 'Mas espera! E o ar pra respirar? Fechado desse jeito ninguém aguenta!',
        speaker: 'mira',
        badge: { kind: 'error', label: 'ERRO #3', detail: 'Precisa de duto de ar fresco' },
      },
      {
        id: 't5-c6',
        start: 22.5,
        end: 27.0,
        text: 'Esconda o tubo de ar dentro de uma PEDRA!',
        narration: 'Puxe um cano de ventilação até a superfície, disfarçado dentro de uma pedra falsa!',
        speaker: 'kael',
        badge: { kind: 'fix', label: 'AR 100% PURO', detail: 'Camuflado na superfície' },
      },
      {
        id: 't5-c7',
        start: 27.0,
        end: 36.0,
        text: 'Tampa com pistão + escada de aço antiderrapante!',
        narration: 'Instale tampa camuflada com pistão hidráulico, porta travada e escada firme pro subsolo!',
        speaker: 'kael',
        badge: { kind: 'fix', label: 'ACESSO SECRETO', detail: 'Abre silencioso por dentro' },
      },
      {
        id: 't5-c8',
        start: 36.0,
        end: 45.0,
        text: 'Por dentro: piso quente, PC gamer, cama e estoque!',
        narration: 'Lá embaixo vira um apartamento: piso de madeira, mesa com PC, cama macia e prateleira!',
        speaker: 'mira',
        badge: { kind: 'win', label: 'CONFORTO TOTAL', detail: 'Energia solar + LED âmbar' },
      },
      {
        id: 't5-c9',
        start: 45.0,
        end: 54.0,
        text: 'Periscópio no gramado pra vigiar tudo lá fora!',
        narration: 'E pra fechar com chave de ouro, um periscópio discreto pra ver quem chega no quintal!',
        speaker: 'kael',
        badge: { kind: 'win', label: 'BUNKER 10/10!', detail: 'Invisível por cima · Top por baixo' },
      },
    ],
  },
};

// Normalize any accidentally typed badge kind alias safely
TOON_EPISODES['4'].cues[7].badge = { kind: 'twist', label: 'PORTAL ABERTO', detail: 'Luz mágica da aurora' };

export function parseToonShortCode(raw: string): ToonShortCode | null {
  const cleaned = raw.replace(/[\s#]/g, '');
  if (cleaned === '2' || cleaned === '3' || cleaned === '4' || cleaned === '5') {
    return cleaned;
  }
  return null;
}
