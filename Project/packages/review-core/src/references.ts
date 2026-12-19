import type { TacticalFact } from './explanations.js';
import type { EndgameType, HolisticGameDigest } from './holisticDigest.js';

export interface OpeningPlanReference {
  ecoPrefixes: readonly string[];
  familyNamePt: string;
  familyNameEn: string;
  whitePlanPt: string;
  whitePlanEn: string;
  blackPlanPt: string;
  blackPlanEn: string;
  keyBreaks: readonly string[];
  themesPt: readonly string[];
  themesEn: readonly string[];
}

export interface ChessTechniqueReference {
  id: string;
  category: 'tactical' | 'strategic' | 'endgame' | 'opening';
  namePt: string;
  nameEn: string;
  summaryPt: string;
  summaryEn: string;
  studyTipPt: string;
  studyTipEn: string;
  triggerFacts?: readonly TacticalFact[];
  triggerEndgames?: readonly EndgameType[];
}

export interface HistoricalGameReference {
  id: string;
  white: string;
  black: string;
  year: number;
  event: string;
  eco: string;
  openingName: string;
  result: '1-0' | '0-1' | '1/2-1/2';
  matchEcoPrefixes: readonly string[];
  matchEndgames?: readonly EndgameType[];
  matchFacts?: readonly TacticalFact[];
  matchOppositeCastling?: boolean;
  connectionPt: string;
  connectionEn: string;
  lessonPt: string;
  lessonEn: string;
}

export interface MatchedTechniqueReference {
  ref: ChessTechniqueReference;
  relatedPlies: number[];
}

export interface MatchedGameReferences {
  openingPlan: OpeningPlanReference | null;
  techniques: MatchedTechniqueReference[];
  historicalGames: HistoricalGameReference[];
}

export const OPENING_PLAN_REFERENCES: readonly OpeningPlanReference[] = [
  {
    ecoPrefixes: ['C50', 'C51', 'C52', 'C53', 'C54', 'C55', 'C56', 'C57', 'C58', 'C59'],
    familyNamePt: 'Abertura Italiana',
    familyNameEn: 'Italian Game',
    whitePlanPt: 'Pressionar f7 e o centro com c3+d4 (ou jogo posicional com d3, Cbd2-f1-g3) e garantir o roque rápido.',
    whitePlanEn: 'Target f7 and build a central duo with c3+d4 (or slow maneuvering via d3 and Nbd2-f1-g3) after quick castling.',
    blackPlanPt: 'Igualar o centro com ...d6/...d5, manter desenvolvimento harmonioso e neutralizar a diagonal a2-g8.',
    blackPlanEn: 'Contest the center with ...d6/...d5, complete development smoothly, and neutralize the a2-g8 diagonal.',
    keyBreaks: ['d4', 'c3', '...d5', '...f5'],
    themesPt: ['Pressão em f7', 'Luta pelo centro', 'Segurança do rei'],
    themesEn: ['Pressure on f7', 'Central control', 'King safety'],
  },
  {
    ecoPrefixes: ['C6', 'C7', 'C8', 'C9'],
    familyNamePt: 'Ruy Lopez (Espanhola)',
    familyNameEn: 'Ruy Lopez',
    whitePlanPt: 'Acumular vantagem posicional duradoura com c3, d4, Te1 e manobra Cbd2-f1-g3 atacando na ala do rei ou centro.',
    whitePlanEn: 'Build lasting positional pressure with c3, d4, Re1, and the Nbd2-f1-g3 maneuver.',
    blackPlanPt: 'Manter a solidez em e5, buscar contrajogo com ...d5 ou ...c5 e ativar as peças na ala da dama.',
    blackPlanEn: 'Keep e5 fortified, fight for counterplay with ...d5 or ...c5, and activate queenside pieces.',
    keyBreaks: ['d4', 'a4', '...d5', '...c5'],
    themesPt: ['Manobras estratégicas', 'Tensão central prolongada', 'Fraqueza de casas'],
    themesEn: ['Strategic maneuvering', 'Long-term central tension', 'Outpost squares'],
  },
  {
    ecoPrefixes: ['B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B9'],
    familyNamePt: 'Defesa Siciliana',
    familyNameEn: 'Sicilian Defense',
    whitePlanPt: 'Explorar a vantagem de espaço e desenvolvimento rápido, frequentemente preparando ataque direto ao rei ou controle de d5.',
    whitePlanEn: 'Use space and fast development, frequently aiming for a direct kingside attack or control of d5.',
    blackPlanPt: 'Criar contrajogo assimétrico na coluna c semiaberta, pressionar e4 e contra-atacar no centro com ...d5.',
    blackPlanEn: 'Generate asymmetric counterplay down the semi-open c-file, pressure e4, and aim for ...d5.',
    keyBreaks: ['e5', 'f4', 'g4', '...d5', '...b5'],
    themesPt: ['Assimetria', 'Coluna c semiaberta', 'Ataque e contra-ataque'],
    themesEn: ['Asymmetry', 'Semi-open c-file', 'Mutual attacking chances'],
  },
  {
    ecoPrefixes: ['C0', 'C1'],
    familyNamePt: 'Defesa Francesa',
    familyNameEn: 'French Defense',
    whitePlanPt: 'Aproveitar a vantagem de espaço na ala do rei (e5) e proteger a base d4 enquanto dificulta o bispo de c8.',
    whitePlanEn: 'Exploit kingside space (e5), reinforce d4, and keep Black’s light-squared bishop restricted.',
    blackPlanPt: 'Atacar sistematicamente a cadeia de peões com ...c5 e ...f6 para desmontar o centro das Brancas.',
    blackPlanEn: 'Undermine the central pawn chain systematically with ...c5 and ...f6.',
    keyBreaks: ['f4', 'c3', '...c5', '...f6'],
    themesPt: ['Cadeias de peões', 'Bispo ruim em c8', 'Ruptura ...c5'],
    themesEn: ['Pawn chains', 'Restricted c8 bishop', 'The ...c5 break'],
  },
  {
    ecoPrefixes: ['B1'],
    familyNamePt: 'Defesa Caro-Kann',
    familyNameEn: 'Caro-Kann Defense',
    whitePlanPt: 'Obter espaço central e atividade livre de peças antes que as Pretas completem o desenvolvimento.',
    whitePlanEn: 'Claim central space and active piece play before Black finishes untangling.',
    blackPlanPt: 'Manter estrutura de peões muito sólida, desenvolver o bispo de casas claras para fora da cadeia e buscar ...c5 ou ...e5.',
    blackPlanEn: 'Maintain a rock-solid structure, bring the light-squared bishop outside the chain, and break with ...c5 or ...e5.',
    keyBreaks: ['c4', 'h4', '...c5', '...e5'],
    themesPt: ['Estrutura sólida', 'Troca de peças favorável', 'Final saudável'],
    themesEn: ['Solid pawn structure', 'Favorable simplifications', 'Sound endgame prospects'],
  },
  {
    ecoPrefixes: ['B01'],
    familyNamePt: 'Defesa Escandinava',
    familyNameEn: 'Scandinavian Defense',
    whitePlanPt: 'Ganhar tempos sobre a dama exposta das Pretas, dominar o centro e acelerar o desenvolvimento.',
    whitePlanEn: 'Gain tempi against the exposed Black queen, seize the center, and lead in development.',
    blackPlanPt: 'Reposicionar a dama em segurança (a5/d6/d8), montar estrutura sólida ...c6/...e6 e igualar sem fraquezas.',
    blackPlanEn: 'Retreat the queen safely, erect a sturdy ...c6/...e6 setup, and liquidate White’s lead in development.',
    keyBreaks: ['d4', 'c4', '...c6', '...e5'],
    themesPt: ['Tempos e desenvolvimento', 'Dama precoce', 'Estrutura c6/e6'],
    themesEn: ['Development tempi', 'Early queen sortie', 'Solid c6/e6 setup'],
  },
  {
    ecoPrefixes: ['D06', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6'],
    familyNamePt: 'Gambito da Dama / Eslava',
    familyNameEn: 'Queen’s Gambit / Slav Complex',
    whitePlanPt: 'Lutar pelo controle central, usar a coluna c aberta e considerar o ataque da minoria na ala da dama ou expansão central e4.',
    whitePlanEn: 'Contest the center, seize the c-file, and pursue either a minority attack on the queenside or central e4 expansion.',
    blackPlanPt: 'Defender d5 com estabilidade, desenvolver o bispo de c8 e preparar as rupturas libertadoras ...c5 ou ...e5.',
    blackPlanEn: 'Anchor d5 solidly, solve the c8 bishop, and prepare freeing breaks with ...c5 or ...e5.',
    keyBreaks: ['e4', 'b4-b5', '...c5', '...e5'],
    themesPt: ['Ataque da minoria', 'Estrutura Carlsbad', 'Coluna c'],
    themesEn: ['Minority attack', 'Carlsbad structure', 'Control of the c-file'],
  },
  {
    ecoPrefixes: ['D02', 'D05', 'A46', 'A48'],
    familyNamePt: 'Sistema Londres / Colle',
    familyNameEn: 'London / Colle System',
    whitePlanPt: 'Construir pirâmide sólida (d4/e3/c3), assegurar o bispo fora da cadeia, usar o posto avançado e5 e atacar na ala do rei.',
    whitePlanEn: 'Build a sturdy pyramid (d4/e3/c3), keep the bishop outside, plant a knight on e5, and attack the kingside.',
    blackPlanPt: 'Desafiar rapidamente o centro com ...c5, ...Cc6 e ...Db6 pressionando b2 e d4.',
    blackPlanEn: 'Challenge the center promptly with ...c5, ...Nc6, and ...Qb6 hitting b2 and d4.',
    keyBreaks: ['e4', 'Ne5', '...c5', '...e5'],
    themesPt: ['Posto avançado e5', 'Esquema sólido', 'Pressão em b2'],
    themesEn: ['Outpost on e5', 'Solid setup', 'Pressure on b2'],
  },
  {
    ecoPrefixes: ['E6', 'E7', 'E8', 'E9'],
    familyNamePt: 'Defesa Índia do Rei',
    familyNameEn: 'King’s Indian Defense',
    whitePlanPt: 'Avançar na ala da dama com c5 e b4 aproveitando a vantagem de espaço central.',
    whitePlanEn: 'Expand on the queenside via c5 and b4 backed by a commanding central space advantage.',
    blackPlanPt: 'Fechar o centro ou contra-atacar com ...e5 e lançar ataque de peões na ala do rei (...f5-f4).',
    blackPlanEn: 'Counterattack the center with ...e5 and launch a pawn storm on the kingside (...f5-f4).',
    keyBreaks: ['c5', 'b4', '...e5', '...f5'],
    themesPt: ['Corrida de alas opostas', 'Ataque de peões', 'Fianqueto em g7'],
    themesEn: ['Opposite-wing race', 'Pawn storms', 'G7 fianchetto'],
  },
  {
    ecoPrefixes: ['D7', 'D8', 'D9'],
    familyNamePt: 'Defesa Grünfeld',
    familyNameEn: 'Grünfeld Defense',
    whitePlanPt: 'Estabelecer forte centro de peões (e4/d4) e restringir a atividade do bispo em g7.',
    whitePlanEn: 'Establish a dominant pawn center (e4/d4) and blunt Black’s fianchettoed bishop.',
    blackPlanPt: 'Atacar o centro à distância com ...c5, ...Cc6 e pressão na grande diagonal a1-h8.',
    blackPlanEn: 'Undermine the center with pieces, ...c5, and pressure down the long a1-h8 diagonal.',
    keyBreaks: ['d5', 'f4', '...c5', '...e5'],
    themesPt: ['Centro clássico vs. hipermoderno', 'Grande diagonal', 'Atividade de peças'],
    themesEn: ['Classical center vs. hypermodern play', 'Long diagonal', 'Dynamic piece activity'],
  },
  {
    ecoPrefixes: ['E2', 'E3', 'E4', 'E5'],
    familyNamePt: 'Defesa Nimzo-Índia',
    familyNameEn: 'Nimzo-Indian Defense',
    whitePlanPt: 'Reclamar o centro com e3/e4 e potencializar o par de bispos em posições que tendem a se abrir.',
    whitePlanEn: 'Build the center and unleash the bishop pair once the position opens.',
    blackPlanPt: 'Controlar e4, criar danos estruturais (como peões dobrados em c3) e bloquear o centro.',
    blackPlanEn: 'Control e4, induce structural targets such as doubled c-pawns, and blockade the center.',
    keyBreaks: ['e4', 'f3', '...c5', '...d5'],
    themesPt: ['Par de bispos vs. estrutura', 'Controle de e4', 'Jogo posicional'],
    themesEn: ['Bishop pair vs. structure', 'Control of e4', 'Positional restraint'],
  },
  {
    ecoPrefixes: ['A1', 'A2', 'A3', 'A04', 'A05', 'A06', 'A09', 'E01'],
    familyNamePt: 'Aberturas de Flanco / Catalã / Inglesa / Réti',
    familyNameEn: 'Flank Openings / Catalan / English / Réti',
    whitePlanPt: 'Manter flexibilidade estrutural, usar o fianqueto para dominar as casas centrais e pressionar a ala da dama.',
    whitePlanEn: 'Keep pawn flexibility, dominate central squares via fianchetto, and apply queenside pressure.',
    blackPlanPt: 'Ocupar o centro com firmeza sem deixar fraquezas permanentes e disputar a coluna aberta ou diagonal longa.',
    blackPlanEn: 'Occupy the center soundly while contesting the long diagonal and key central files.',
    keyBreaks: ['d4', 'c4', 'b4', '...d5', '...e5'],
    themesPt: ['Flexibilidade', 'Fianqueto', 'Pressão profilática'],
    themesEn: ['Flexibility', 'Fianchetto pressure', 'Prophylaxis'],
  },
  {
    ecoPrefixes: ['C42', 'C44', 'C45', 'C46', 'C47', 'C41', 'C30', 'C33'],
    familyNamePt: 'Jogos Abertos (1.e4 e5)',
    familyNameEn: 'Open Games (1.e4 e5)',
    whitePlanPt: 'Desenvolver rapidamente com ameaças centrais, abrir linhas enquanto o rei rival não está seguro e ativar as torres.',
    whitePlanEn: 'Develop rapidly with central tension, open files against an uncastled king, and connect rooks.',
    blackPlanPt: 'Concluir o desenvolvimento, rocar cedo e não permitir ataques prematuros em f7 ou no centro.',
    blackPlanEn: 'Complete development smoothly, castle early, and neutralize premature strikes on f7 or the center.',
    keyBreaks: ['d4', 'f4', '...d5', '...f5'],
    themesPt: ['Princípios de abertura', 'Desenvolvimento rápido', 'Colunas centrais abertas'],
    themesEn: ['Opening principles', 'Rapid development', 'Open central files'],
  },
  {
    ecoPrefixes: ['A8', 'A56', 'A57', 'A6', 'B06', 'B07', 'B09'],
    familyNamePt: 'Defesas Hipermodernas / Contra-ataque',
    familyNameEn: 'Hypermodern / Counterattacking Defenses',
    whitePlanPt: 'Usar o espaço central extra de forma controlada, evitar sobre-extensão e punir atrasos no desenvolvimento.',
    whitePlanEn: 'Harness the extra central space cleanly, avoid overextending, and punish slow development.',
    blackPlanPt: 'Convidar as Brancas a avançarem demais e golpear o centro posteriormente com peças e rupturas laterais.',
    blackPlanEn: 'Invite White to overextend centrally and strike back later with pieces and flank breaks.',
    keyBreaks: ['e5', 'c5', 'f4', '...c5', '...e5'],
    themesPt: ['Espaço vs. contrajogo', 'Rupturas centrais', 'Coordenação dinâmica'],
    themesEn: ['Space vs. counterplay', 'Central breaks', 'Dynamic coordination'],
  },
];

export const TECHNIQUE_REFERENCES: readonly ChessTechniqueReference[] = [
  {
    id: 'piece_safety',
    category: 'tactical',
    namePt: 'Segurança de peças (blunder check)',
    nameEn: 'Blunder check & piece safety',
    summaryPt: 'Antes de cada lance, verificar quais peças ficam indefesas ou podem ser capturadas com lucro pelo adversário.',
    summaryEn: 'Before committing to a move, scan all hanging or undefended pieces and opponent forcing replies.',
    studyTipPt: 'Use a rotina "Xeques, Capturas e Ameaças" antes de mover em posições tensas.',
    studyTipEn: 'Run a quick Checks-Captures-Threats scan before finalizing moves in sharp positions.',
    triggerFacts: ['hangs_piece'],
  },
  {
    id: 'fork_awareness',
    category: 'tactical',
    namePt: 'Garfo / ataque duplo',
    nameEn: 'Fork / double attack',
    summaryPt: 'Uma única peça ataca dois ou mais alvos valiosos (como rei, dama ou torre) simultaneamente.',
    summaryEn: 'A single piece attacks two or more valuable targets (such as king, queen, or rook) simultaneously.',
    studyTipPt: 'Fique atento a saltos de cavalo e avanços de peão quando duas peças maiores estiverem próximas.',
    studyTipEn: 'Watch out for knight jumps and pawn pushes whenever two valuable pieces sit unprotected nearby.',
    triggerFacts: ['allows_fork'],
  },
  {
    id: 'mating_net',
    category: 'tactical',
    namePt: 'Cálculo de mate forçado',
    nameEn: 'Forcing checkmate calculation',
    summaryPt: 'Reconhecer redes de mate e evitar deixar o próprio rei exposto a xeques forçados em cadeia.',
    summaryEn: 'Spotting forcing checkmate nets and keeping your own king safe from forcing sequences.',
    studyTipPt: 'Resolva puzzles curtos de mate em 2 e 3 lances para afiar o reconhecimento de padrões.',
    studyTipEn: 'Drill short mate-in-2 and mate-in-3 puzzles to sharpen tactical pattern recognition.',
    triggerFacts: ['missed_mate', 'allows_mate', 'finds_forced_mate', 'delivers_checkmate'],
  },
  {
    id: 'back_rank',
    category: 'tactical',
    namePt: 'Fraqueza da oitava fileira (mate do corredor)',
    nameEn: 'Back-rank weakness',
    summaryPt: 'Quando o rei rocado fica preso atrás dos próprios peões sem casa de fuga ("luft"), torres ou dama inimigas podem invadir a fileira de fundo.',
    summaryEn: 'A castled king trapped behind intact pawns with no escape square ("luft") becomes vulnerable to back-rank invasions.',
    studyTipPt: 'Em finais ou meio-jogos com torres nas colunas abertas, crie uma casa de escape (ex.: h3/h6) quando houver oportunidade.',
    studyTipEn: 'When heavy pieces contest open files, consider creating luft (e.g., h3/h6) proactively.',
    triggerFacts: ['back_rank_threat'],
  },
  {
    id: 'pin_skewer',
    category: 'tactical',
    namePt: 'Cravada e espeto',
    nameEn: 'Pin and skewer',
    summaryPt: 'Peças de longo alcance (bispo, torre, dama) imobilizam ou atravessam alvos alinhados em colunas, fileiras ou diagonais.',
    summaryEn: 'Sliding pieces restrict or pierce aligned enemy targets along files, ranks, or diagonals.',
    studyTipPt: 'Evite alinhar dama e rei (ou torre e rei) na mesma linha sem necessidade.',
    studyTipEn: 'Avoid leaving your king and major pieces aligned on open diagonals or files.',
    triggerFacts: ['pin_or_skewer'],
  },
  {
    id: 'discovered_attack',
    category: 'tactical',
    namePt: 'Ataque e xeque descoberto',
    nameEn: 'Discovered attack / check',
    summaryPt: 'Ao mover uma peça da frente, outra peça atrás revela um ataque súbito ou xeque devastador.',
    summaryEn: 'Moving a screening piece uncovers a devastating attack or check from a sliding piece behind it.',
    studyTipPt: 'Sempre observe se o adversário possui bateria alinhada mirando seu rei ou dama.',
    studyTipEn: 'Always check whether an opponent battery lines up against your king or queen.',
    triggerFacts: ['discovered_attack'],
  },
  {
    id: 'tactical_sacrifice',
    category: 'tactical',
    namePt: 'Sacrifício por iniciativa / compensação',
    nameEn: 'Sacrifice for initiative / compensation',
    summaryPt: 'Ceder material conscientemente em troca de ataque decisivo, coordenação superior ou rede de mate.',
    summaryEn: 'Giving up material deliberately in exchange for a decisive attack, superior coordination, or a mating net.',
    studyTipPt: 'Um sacrifício saudável exige peças prontas para entrar no ataque e cálculo concreto da defesa crítica.',
    studyTipEn: 'Sound sacrifices rely on active backup pieces and concrete calculation of the best defense.',
    triggerFacts: ['material_sacrifice'],
  },
  {
    id: 'king_safety',
    category: 'strategic',
    namePt: 'Segurança do rei e integridade dos peões',
    nameEn: 'King safety & pawn shield integrity',
    summaryPt: 'Avanços apressados de f, g ou h na frente do rei rocado abrem diagonais perigosas quando o centro ainda está aberto.',
    summaryEn: 'Hasty f-, g-, or h-pawn pushes in front of a castled king expose critical diagonals before the center is stabilized.',
    studyTipPt: 'Evite enfraquecer o escudo de peões do rei a menos que exista ganho concreto ou plano defensivo claro.',
    studyTipEn: 'Protect your king’s pawn shield unless a move carries a concrete tactical justification.',
    triggerFacts: ['king_safety_risk'],
  },
  {
    id: 'open_files',
    category: 'strategic',
    namePt: 'Domínio de colunas abertas',
    nameEn: 'Open file control',
    summaryPt: 'Torres alcançam máximo potencial em colunas sem peões, preparando invasão na 7ª/2ª fileira.',
    summaryEn: 'Rooks reach maximum activity on open files, paving the way for invasion on the 7th or 2nd rank.',
    studyTipPt: 'Dobre torres em colunas abertas relevantes ou dispute imediatamente a coluna dominada pelo oponente.',
    studyTipEn: 'Double rooks on decisive open files or challenge an opponent’s monopoly early.',
    triggerFacts: ['open_file_control'],
  },
  {
    id: 'passed_pawn',
    category: 'strategic',
    namePt: 'Peão passado e promoção',
    nameEn: 'Passed pawn creation & promotion',
    summaryPt: 'Um peão sem oposição inimiga na mesma coluna ou nas vizinhas restringe as peças adversárias e decide finais.',
    summaryEn: 'A pawn with no opposing pawns on its own or adjacent files ties down enemy pieces and often decides endgames.',
    studyTipPt: 'Regra de Tarrasch: apoie peões passados com a torre por trás sempre que possível.',
    studyTipEn: 'Follow Tarrasch’s rule: place rooks behind passed pawns whenever practical.',
    triggerFacts: ['passed_pawn_push'],
  },
  {
    id: 'simplification',
    category: 'strategic',
    namePt: 'Simplificação para converter vantagem',
    nameEn: 'Simplification to convert an advantage',
    summaryPt: 'Quando à frente em material, trocar peças (especialmente damas) reduz o contrajogo rival e facilita a vitória.',
    summaryEn: 'When ahead in material, trading pieces (especially queens) drains counterplay and simplifies conversion.',
    studyTipPt: 'Prefira trocar peças mantendo peões, mas evite entrar em finais empatados (como bispos de cores opostas).',
    studyTipEn: 'Trade pieces while keeping pawns, avoiding theoretically drawn endgames such as opposite-colored bishops.',
    triggerFacts: ['endgame_simplification'],
  },
  {
    id: 'only_move_precision',
    category: 'strategic',
    namePt: 'Defesa precisa e cálculo de lance único',
    nameEn: 'Defensive accuracy & only-move finding',
    summaryPt: 'Em momentos críticos da partida, apenas uma continuação segura mantém a vantagem ou evita o colapso.',
    summaryEn: 'At critical turning points, only one precise move preserves the advantage or avoids collapse.',
    studyTipPt: 'Reconheça posições críticas (onde há tensão ou sacrifício) e invista mais tempo nelas.',
    studyTipEn: 'Spot critical moments with maximum tension and invest extra calculation time there.',
    triggerFacts: ['only_move'],
  },
  {
    id: 'rook_endgame',
    category: 'endgame',
    namePt: 'Técnica de finais de torres (Lucena e Philidor)',
    nameEn: 'Rook endgame fundamentals (Lucena & Philidor)',
    summaryPt: 'Os finais de torres são os mais comuns na prática; atividade de torre e rei decide mais do que um peão a mais.',
    summaryEn: 'Rook endgames appear most frequently in practice, where rook and king activity outweigh passive extra pawns.',
    studyTipPt: 'Estude a posição defensiva de Philidor e a ponte vencedora de Lucena.',
    studyTipEn: 'Master the defensive Philidor setup and the winning Lucena bridge technique.',
    triggerEndgames: ['rook', 'rook_minor'],
  },
  {
    id: 'pawn_endgame',
    category: 'endgame',
    namePt: 'Finais de peões (oposição e casas críticas)',
    nameEn: 'Pawn endgames (opposition & key squares)',
    summaryPt: 'Sem outras peças no tabuleiro, a atividade do rei, oposição e contagem de tempos determinam a vitória ou empate.',
    summaryEn: 'With only kings and pawns left, king activity, opposition, and pawn-race tempos decide the game.',
    studyTipPt: 'Treine a regra do quadrado e oposição direta/distante.',
    studyTipEn: 'Practice the rule of the square plus direct and distant king opposition.',
    triggerEndgames: ['pawn'],
  },
  {
    id: 'opposite_bishops',
    category: 'endgame',
    namePt: 'Bispos de cores opostas',
    nameEn: 'Opposite-colored bishops',
    summaryPt: 'No meio-jogo favorece quem ataca (um bispo a mais na cor atacada); no final favorece forte tendência ao empate por bloqueio.',
    summaryEn: 'In the middlegame they amplify the attacker’s initiative; in pure endgames they offer huge drawing chances via blockade.',
    studyTipPt: 'Com vantagem no final, evite trocas que levem a bispos de cores opostas; em desvantagem, busque esse bloqueio.',
    studyTipEn: 'Avoid trading into pure opposite-colored bishops when winning, or aim for them when defending.',
    triggerEndgames: ['opposite_colored_bishops'],
  },
  {
    id: 'minor_piece_endgame',
    category: 'endgame',
    namePt: 'Bispo vs. Cavalo e peças menores',
    nameEn: 'Bishop vs. Knight endgames',
    summaryPt: 'Bispos preferem posições abertas com peões em ambos os lados; cavalos brilham em posições fechadas e casas fortes fixas.',
    summaryEn: 'Bishops thrive in open games with pawns on both wings; knights shine in closed centers with anchored outposts.',
    studyTipPt: 'Avalie a estrutura de peões antes de trocar bispo por cavalo ou vice-versa.',
    studyTipEn: 'Read the pawn structure carefully before trading a bishop for a knight or entering the endgame.',
    triggerEndgames: ['bishop_vs_knight', 'minor_piece', 'same_colored_bishops'],
  },
  {
    id: 'queen_endgame',
    category: 'endgame',
    namePt: 'Finais de dama (xeques perpétuos e centralização)',
    nameEn: 'Queen endgames (perpetual check & centralization)',
    summaryPt: 'Em finais de dama, a segurança do rei e a ameaça de xeque perpétuo importam tanto quanto peões passados.',
    summaryEn: 'In queen endgames, king safety and perpetual check threats rival the value of passed pawns.',
    studyTipPt: 'Avance o peão passado protegendo as diagonais abertas contra o seu rei.',
    studyTipEn: 'Push passed pawns while shielding your king along open diagonals against perpetuals.',
    triggerEndgames: ['queen'],
  },
  {
    id: 'castling_opening',
    category: 'opening',
    namePt: 'Desenvolvimento e roque oportuno',
    nameEn: 'Timely development and castling',
    summaryPt: 'Manter o rei no centro enquanto o adversário abre colunas costuma gerar ataques decisivos no meio-jogo.',
    summaryEn: 'Leaving the king stranded in the center while files open frequently invites decisive middlegame attacks.',
    studyTipPt: 'Busque desenvolver peças menores e colocar o rei em segurança nos primeiros 10 lances.',
    studyTipEn: 'Aim to develop minor pieces and castle safely within the first 10 moves.',
    triggerFacts: ['castling'],
  },
];

export const HISTORICAL_GAMES_CATALOG: readonly HistoricalGameReference[] = [
  {
    id: 'morphy_opera_1858',
    white: 'Paul Morphy',
    black: 'Duke of Brunswick & Count Isouard',
    year: 1858,
    event: 'Paris (Opera House)',
    eco: 'C41',
    openingName: 'Philidor Defense',
    result: '1-0',
    matchEcoPrefixes: ['C4', 'C5', 'C2', 'B01'],
    matchFacts: ['open_file_control', 'material_sacrifice', 'pin_or_skewer'],
    connectionPt: 'Mostra de forma cristalina como punir atraso no desenvolvimento e rei preso no centro abrindo colunas para as torres.',
    connectionEn: 'Shows vividly how to punish slow development and an uncastled king by opening files for the rooks.',
    lessonPt: 'Desenvolvimento rápido e coordenação de peças derrotam ganhos lentos de material na abertura.',
    lessonEn: 'Rapid development and piece harmony overpower sluggish play and early material grabs.',
  },
  {
    id: 'anderssen_immortal_1851',
    white: 'Adolf Anderssen',
    black: 'Lionel Kieseritzky',
    year: 1851,
    event: 'London',
    eco: 'C33',
    openingName: "King's Gambit Accepted",
    result: '1-0',
    matchEcoPrefixes: ['C3', 'C2'],
    matchFacts: ['material_sacrifice', 'finds_forced_mate', 'delivers_checkmate'],
    connectionPt: 'Clássico absoluto sobre iniciativa e sacrifício de material para cercar um rei ainda exposto no centro.',
    connectionEn: 'An all-time classic on initiative and sacrificing material to hunt down an exposed king.',
    lessonPt: 'Quando todas as suas peças participam do ataque, o material sacrificado pode valer menos que o tempo e as linhas abertas.',
    lessonEn: 'When every piece joins the attack, time and open lines can outweigh raw material.',
  },
  {
    id: 'anderssen_evergreen_1852',
    white: 'Adolf Anderssen',
    black: 'Jean Dufresne',
    year: 1852,
    event: 'Berlin',
    eco: 'C52',
    openingName: 'Evans Gambit',
    result: '1-0',
    matchEcoPrefixes: ['C5'],
    matchFacts: ['material_sacrifice', 'pin_or_skewer', 'delivers_checkmate'],
    connectionPt: 'Exemplo célebre da Abertura Italiana/Gambito Evans onde cravadas e desvios derrubam a defesa do rei.',
    connectionEn: 'A celebrated Italian/Evans Gambit example where pins and deflections collapse the king’s defenses.',
    lessonPt: 'Cravadas criadas na abertura podem virar o eixo de um golpe tático definitivo no meio-jogo.',
    lessonEn: 'Opening pins often evolve into the pivot of a decisive middlegame tactical strike.',
  },
  {
    id: 'steinitz_bardeleben_1895',
    white: 'Wilhelm Steinitz',
    black: 'Curt von Bardeleben',
    year: 1895,
    event: 'Hastings',
    eco: 'C54',
    openingName: 'Italian Game: Giuoco Piano',
    result: '1-0',
    matchEcoPrefixes: ['C5', 'C6'],
    matchFacts: ['open_file_control', 'back_rank_threat', 'material_sacrifice'],
    connectionPt: 'Partida modelo sobre como usar colunas abertas e a vulnerabilidade da fileira de fundo contra o rei retido no centro.',
    connectionEn: 'A model game on exploiting open files and back-rank danger against a king stuck in the center.',
    lessonPt: 'Não rocar a tempo permite combinações devastadoras mesmo em aberturas inicialmente tranquilas como o Giuoco Piano.',
    lessonEn: 'Delaying castling invites devastating tactics even in quiet Italian setups.',
  },
  {
    id: 'byrne_fischer_1956',
    white: 'Donald Byrne',
    black: 'Bobby Fischer',
    year: 1956,
    event: 'New York (Rosenwald Memorial)',
    eco: 'D92',
    openingName: 'Grünfeld Defense',
    result: '0-1',
    matchEcoPrefixes: ['D7', 'D8', 'D9', 'E6', 'E7'],
    matchFacts: ['material_sacrifice', 'discovered_attack', 'allows_fork'],
    connectionPt: 'A "Partida do Século": ilustra punição exata a perda de tempos na abertura e rei deixado vulnerável no centro.',
    connectionEn: 'The "Game of the Century": illustrates exact punishment for wasted opening tempi and a central king.',
    lessonPt: 'Mesmo com dama a menos, peças menores ultra-coordenadas e xeque descoberto podem demolir o adversário.',
    lessonEn: 'Even down a queen, coordinated pieces and discovered checks can overwhelm the opponent.',
  },
  {
    id: 'kasparov_topalov_1999',
    white: 'Garry Kasparov',
    black: 'Veselin Topalov',
    year: 1999,
    event: 'Wijk aan Zee',
    eco: 'B07',
    openingName: 'Pirc Defense',
    result: '1-0',
    matchEcoPrefixes: ['B06', 'B07', 'B09', 'B7', 'B9'],
    matchFacts: ['material_sacrifice', 'open_file_control', 'finds_forced_mate'],
    connectionPt: 'O famoso sacrifício de torre em d4 mostra cálculo profundo e caça ao rei por todo o tabuleiro.',
    connectionEn: 'The famed rook sacrifice on d4 demonstrates deep calculation and a relentless king hunt.',
    lessonPt: 'Segurança do rei e linhas abertas no meio-jogo transformam ataques ousados em obras-primas concretas.',
    lessonEn: 'King exposure and open lines turn bold middlegame initiative into concrete winning nets.',
  },
  {
    id: 'karpov_kasparov_1985_g16',
    white: 'Anatoly Karpov',
    black: 'Garry Kasparov',
    year: 1985,
    event: 'Moscow (World Championship, Game 16)',
    eco: 'B44',
    openingName: 'Sicilian Defense: Taimanov',
    result: '0-1',
    matchEcoPrefixes: ['B2', 'B3', 'B4', 'B5', 'B8'],
    matchFacts: ['only_move', 'open_file_control'],
    connectionPt: 'Demonstra o poder de um cavalo dominante cravado numa casa forte no coração do campo inimigo em meio-jogos Sicilianos.',
    connectionEn: 'Demonstrates the power of an unshakeable knight outpost deep inside enemy territory in Sicilian play.',
    lessonPt: 'Atividade e restrição das peças adversárias costumam superar pequenos ganhos de peão.',
    lessonEn: 'Piece domination and restriction frequently outweigh grabbing minor pawns.',
  },
  {
    id: 'fischer_petrosian_1971_g7',
    white: 'Bobby Fischer',
    black: 'Tigran Petrosian',
    year: 1971,
    event: 'Buenos Aires (Candidates, Game 7)',
    eco: 'B42',
    openingName: 'Sicilian Defense: Kan',
    result: '1-0',
    matchEcoPrefixes: ['B2', 'B3', 'B4', 'B5'],
    matchEndgames: ['rook', 'rook_minor', 'bishop_vs_knight'],
    matchFacts: ['open_file_control', 'endgame_simplification'],
    connectionPt: 'Exemplo didático de como transformar uma coluna aberta e a invasão das torres em um final tecnicamente ganho.',
    connectionEn: 'A didactic model of turning open-file domination and rook invasion into a clean endgame win.',
    lessonPt: 'Dominar colunas abertas e melhorar o pior peão/peça gera vitórias seguras no final.',
    lessonEn: 'Controlling open files and activating rooks converts pressure into effortless endgame wins.',
  },
  {
    id: 'reti_tartakower_1910',
    white: 'Richard Réti',
    black: 'Savielly Tartakower',
    year: 1910,
    event: 'Vienna',
    eco: 'B15',
    openingName: 'Caro-Kann Defense',
    result: '1-0',
    matchEcoPrefixes: ['B1'],
    matchFacts: ['discovered_attack', 'material_sacrifice', 'delivers_checkmate'],
    connectionPt: 'Miniatura célebre da Caro-Kann que pune ganância na abertura com ataque descoberto e duplo xeque.',
    connectionEn: 'A famous Caro-Kann miniature punishing premature greed with a discovered attack and double check.',
    lessonPt: 'Nunca capture material cedo ignorando segurança do rei e possíveis xeques duplos.',
    lessonEn: 'Avoid grabbing early material when king safety and double-check motifs are lurking.',
  },
  {
    id: 'rotlewi_rubinstein_1907',
    white: 'Georg Rotlewi',
    black: 'Akiba Rubinstein',
    year: 1907,
    event: 'Lodz',
    eco: 'D32',
    openingName: 'Queen’s Gambit Declined: Tarrasch',
    result: '0-1',
    matchEcoPrefixes: ['D1', 'D3', 'D4', 'D5', 'C0', 'C1'],
    matchFacts: ['material_sacrifice', 'pin_or_skewer', 'king_safety_risk'],
    connectionPt: 'A "Imortal de Rubinstein" exibe coordenação perfeita de bispos e torres apontadas contra o roque enfraquecido.',
    connectionEn: 'Rubinstein’s Immortal showcases razor-sharp bishop and rook coordination aimed at a weakened castled king.',
    lessonPt: 'Peças apontadas para o roque inimigo transformam avanços de defesa imprudentes em combinações decisivas.',
    lessonEn: 'Harmonic piece placement aimed at the enemy king turns loose defensive moves into decisive tactics.',
  },
  {
    id: 'fischer_spassky_1972_g6',
    white: 'Bobby Fischer',
    black: 'Boris Spassky',
    year: 1972,
    event: 'Reykjavik (World Championship, Game 6)',
    eco: 'D59',
    openingName: 'Queen’s Gambit Declined',
    result: '1-0',
    matchEcoPrefixes: ['D0', 'D1', 'D3', 'D4', 'D5', 'A1', 'A2', 'A3'],
    matchFacts: ['open_file_control', 'passed_pawn_push'],
    connectionPt: 'Obra-prima posicional que evolui calmamente da abertura para pressão avassaladora em todas as linhas do tabuleiro.',
    connectionEn: 'A positional masterpiece flowing smoothly from opening balance into total board-wide pressure.',
    lessonPt: 'Melhorar cada peça com paciência cria rupturas impossíveis de defender sem perder material.',
    lessonEn: 'Patiently improving every piece creates threats that eventually force material concessions.',
  },
  {
    id: 'capablanca_tartakower_1924',
    white: 'José Raúl Capablanca',
    black: 'Savielly Tartakower',
    year: 1924,
    event: 'New York',
    eco: 'A40',
    openingName: 'Dutch / Queen’s Pawn',
    result: '1-0',
    matchEcoPrefixes: ['A4', 'A8', 'D0'],
    matchEndgames: ['rook', 'pawn'],
    matchFacts: ['passed_pawn_push', 'endgame_simplification'],
    connectionPt: 'Uma das maiores aulas de final de torres da história: o rei branco marcha ativamente para ajudar os peões passados.',
    connectionEn: 'One of chess history’s finest rook endgame lessons: the active king marches forward to escort passed pawns.',
    lessonPt: 'No final, o rei vira uma peça de ataque — centralize-o antes de pensar apenas em defender peões.',
    lessonEn: 'In the endgame, the king becomes an attacking piece — activate it instead of passively guarding pawns.',
  },
  {
    id: 'rubinstein_lasker_1909',
    white: 'Akiba Rubinstein',
    black: 'Emanuel Lasker',
    year: 1909,
    event: 'St. Petersburg',
    eco: 'D32',
    openingName: 'Queen’s Gambit Declined: Tarrasch',
    result: '1-0',
    matchEcoPrefixes: ['D3', 'D4', 'D5', 'D0'],
    matchEndgames: ['rook', 'pawn'],
    matchFacts: ['endgame_simplification', 'open_file_control'],
    connectionPt: 'Exemplo clássico de simplificação precisa para um final de torres ganho com técnica limpa.',
    connectionEn: 'A textbook example of simplifying cleanly into a winning rook endgame through exact technique.',
    lessonPt: 'Saber o momento certo de simplificar para o final costuma ser o caminho mais seguro para converter vantagens.',
    lessonEn: 'Knowing when to simplify into an endgame is often the safest road to converting an advantage.',
  },
  {
    id: 'botvinnik_capablanca_1938',
    white: 'Mikhail Botvinnik',
    black: 'José Raúl Capablanca',
    year: 1938,
    event: 'AVRO Tournament (Netherlands)',
    eco: 'E40',
    openingName: 'Nimzo-Indian Defense',
    result: '1-0',
    matchEcoPrefixes: ['E2', 'E3', 'E4', 'E5', 'E0'],
    matchFacts: ['passed_pawn_push', 'material_sacrifice'],
    connectionPt: 'Lição profunda de como um peão passado central protegido sustenta um ataque fulminante com sacrifício de bispo.',
    connectionEn: 'A profound lesson in how a protected passed pawn fuels a decisive attacking sacrifice.',
    lessonPt: 'A vantagem estratégica no centro prepara o terreno ideal para a tática aparecer.',
    lessonEn: 'Strategic central advantage prepares the exact ground where decisive tactics emerge.',
  },
  {
    id: 'karpov_unzicker_1974',
    white: 'Anatoly Karpov',
    black: 'Wolfgang Unzicker',
    year: 1974,
    event: 'Nice Olympiad',
    eco: 'C92',
    openingName: 'Ruy Lopez: Closed',
    result: '1-0',
    matchEcoPrefixes: ['C6', 'C7', 'C8', 'C9'],
    matchFacts: ['open_file_control', 'only_move'],
    connectionPt: 'Modelo clássico de profilaxia e bloqueio da ala da dama na Ruy Lopez fechada.',
    connectionEn: 'A classical blueprint for prophylaxis and dominating the queenside in the closed Ruy Lopez.',
    lessonPt: 'Bloquear as rupturas do adversário (profilaxia) tira o contrajogo antes mesmo que comece.',
    lessonEn: 'Preventing the opponent’s key breaks (prophylaxis) stops counterplay before it starts.',
  },
  {
    id: 'lasker_bauer_1889',
    white: 'Emanuel Lasker',
    black: 'Johann Hermann Bauer',
    year: 1889,
    event: 'Amsterdam',
    eco: 'A03',
    openingName: "Bird's Opening",
    result: '1-0',
    matchEcoPrefixes: ['A02', 'A03', 'C0', 'D02', 'D05'],
    matchFacts: ['material_sacrifice', 'king_safety_risk'],
    connectionPt: 'O famoso duplo sacrifício de bispos (Bxh7+ e Bxg7+) contra um roque com peças defensoras distantes.',
    connectionEn: 'The famous double bishop sacrifice (Bxh7+ and Bxg7+) dismantling an under-defended castled king.',
    lessonPt: 'Quando os bispos miram o roque e falta defensor próximo ao rei, vigie sacrifícios de destruição de escudo.',
    lessonEn: 'When opposing bishops target your castled king without defenders nearby, watch for shield-wrecking sacrifices.',
  },
  {
    id: 'capablanca_marshall_1918',
    white: 'José Raúl Capablanca',
    black: 'Frank Marshall',
    year: 1918,
    event: 'New York',
    eco: 'C89',
    openingName: 'Ruy Lopez: Marshall Attack',
    result: '1-0',
    matchEcoPrefixes: ['C8', 'C7', 'C6'],
    matchFacts: ['only_move', 'king_safety_risk', 'endgame_simplification'],
    connectionPt: 'Aula magistral de defesa sob pressão contra um gambito violento até neutralizar o ataque e converter a vantagem.',
    connectionEn: 'A defensive masterclass neutralizing a fierce prepared gambit before calmly converting the advantage.',
    lessonPt: 'Em defesa, mantenha a calma, neutralize a peça mais perigosa do adversário e busque simplificar quando seguro.',
    lessonEn: 'When defending, stay calm, neutralize the attacker’s key piece, and simplify once safe.',
  },
  {
    id: 'kasparov_karpov_1985_g24',
    white: 'Anatoly Karpov',
    black: 'Garry Kasparov',
    year: 1985,
    event: 'Moscow (World Championship, Game 24)',
    eco: 'B85',
    openingName: 'Sicilian Defense: Scheveningen',
    result: '0-1',
    matchEcoPrefixes: ['B8', 'B9', 'B7', 'B5'],
    matchOppositeCastling: true,
    matchFacts: ['king_safety_risk', 'material_sacrifice'],
    connectionPt: 'Duelo dramático de Siciliana sob pressão máxima, evidenciando como o contra-ataque rápido vira o jogo.',
    connectionEn: 'A high-stakes Sicilian battle showcasing how timely counterplay flips a tense middlegame.',
    lessonPt: 'Em lutas agudas de alas opostas ou ataques mútuos, o tempo e o cálculo concreto superam avaliações estáticas.',
    lessonEn: 'In sharp mutual attacks, tempo and concrete calculation trump static rules.',
  },
];

function matchEcoPrefix(eco: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefix) => eco.toUpperCase().startsWith(prefix.toUpperCase()));
}

/**
 * Matches curated, verified opening plans, tactical/endgame techniques, and historical classics
 * deterministically against a game's holistic digest.
 */
export function matchGameReferences(digest: HolisticGameDigest): MatchedGameReferences {
  const eco = digest.opening?.eco ?? '';
  const openingPlan = eco
    ? (OPENING_PLAN_REFERENCES.find((plan) => matchEcoPrefix(eco, plan.ecoPrefixes)) ?? null)
    : null;

  // Score techniques by actual occurrence count and relevance to the endgame
  const scoredTechniques: Array<{ ref: ChessTechniqueReference; score: number; plies: number[] }> = [];
  for (const tech of TECHNIQUE_REFERENCES) {
    let score = 0;
    const pliesSet = new Set<number>();

    if (tech.triggerFacts) {
      for (const fact of tech.triggerFacts) {
        const count = digest.tacticalMotifCounts[fact] ?? 0;
        if (count > 0) {
          score += Math.min(4, count) * 2;
          for (const p of digest.tacticalMotifPlies[fact] ?? []) {
            pliesSet.add(p);
          }
        }
      }
    }

    if (tech.triggerEndgames && tech.triggerEndgames.includes(digest.endgameType)) {
      score += 5;
      if (digest.endgameStartPly) {
        pliesSet.add(digest.endgameStartPly);
      }
    }

    if (
      tech.id === 'king_safety' &&
      (digest.kingSafety.whiteKingStuckInCenter || digest.kingSafety.blackKingStuckInCenter)
    ) {
      score += 3;
    }

    if (score > 0) {
      scoredTechniques.push({
        ref: tech,
        score,
        plies: [...pliesSet].sort((a, b) => a - b).slice(0, 5),
      });
    }
  }

  scoredTechniques.sort((a, b) => b.score - a.score);
  const techniques = scoredTechniques.slice(0, 6).map(({ ref, plies }) => ({
    ref,
    relatedPlies: plies,
  }));

  // Score historical classics by ECO match, endgame match, and shared tactical motifs
  const scoredHistory = HISTORICAL_GAMES_CATALOG.map((game) => {
    let score = 0;
    if (eco && game.eco.toUpperCase() === eco.toUpperCase()) {
      score += 10;
    } else if (eco && matchEcoPrefix(eco, game.matchEcoPrefixes)) {
      score += 5;
    }
    if (game.matchEndgames && game.matchEndgames.includes(digest.endgameType)) {
      score += 4;
    }
    if (game.matchOppositeCastling && digest.kingSafety.oppositeSideCastling) {
      score += 4;
    }
    if (game.matchFacts) {
      for (const fact of game.matchFacts) {
        if ((digest.tacticalMotifCounts[fact] ?? 0) > 0) {
          score += 2;
        }
      }
    }
    return { game, score };
  })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  const historicalGames =
    scoredHistory.length > 0
      ? scoredHistory.slice(0, 3).map((e) => e.game)
      : HISTORICAL_GAMES_CATALOG.slice(0, 2);

  return {
    openingPlan,
    techniques,
    historicalGames,
  };
}

/**
 * Formats curated matched references into a concise block for LLM grounding.
 */
export function formatReferencesForPrompt(
  refs: MatchedGameReferences,
  locale: 'pt-BR' | 'en',
): string {
  const lines: string[] = ['CURATED_VERIFIED_REFERENCES:'];

  if (refs.openingPlan) {
    lines.push(
      `OPENING_PLAN: ${locale === 'pt-BR' ? refs.openingPlan.familyNamePt : refs.openingPlan.familyNameEn} | W: ${locale === 'pt-BR' ? refs.openingPlan.whitePlanPt : refs.openingPlan.whitePlanEn} | B: ${locale === 'pt-BR' ? refs.openingPlan.blackPlanPt : refs.openingPlan.blackPlanEn} | Breaks: ${refs.openingPlan.keyBreaks.join(', ')}`,
    );
  }

  if (refs.techniques.length > 0) {
    lines.push('VERIFIED_TECHNIQUES:');
    for (const item of refs.techniques) {
      const name = locale === 'pt-BR' ? item.ref.namePt : item.ref.nameEn;
      const summary = locale === 'pt-BR' ? item.ref.summaryPt : item.ref.summaryEn;
      lines.push(`- id=${item.ref.id} | ${name} | plies=[${item.relatedPlies.join(',')}] | ${summary}`);
    }
  }

  if (refs.historicalGames.length > 0) {
    lines.push('VERIFIED_HISTORICAL_GAMES:');
    for (const g of refs.historicalGames) {
      const lesson = locale === 'pt-BR' ? g.lessonPt : g.lessonEn;
      lines.push(
        `- id=${g.id} | ${g.white} vs ${g.black} (${g.year}, ${g.event}, ${g.eco} ${g.openingName}, ${g.result}) | ${lesson}`,
      );
    }
  }

  return lines.join('\n');
}
