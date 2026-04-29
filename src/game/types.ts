export interface CharacterAppearance {
  appearance: string;
  outerwear: string;
  underwear: string;
}

export type CharacterPortraitMode = 'outerwear' | 'underwear';

export interface CharacterPortraitSet {
  outerwear: string;
  underwear: string;
}

export type CharacterTaskType = 'exploration' | 'shopping' | 'partTimeJob' | (string & {});

export interface CharacterTask {
  type: CharacterTaskType;
  startedDay: number;
  expectedReturnDay?: number;
  status?: 'active' | 'paused' | 'returning';
  meta?: Record<string, unknown>;
}

export interface Character {
  id: string;
  name: string;
  description: string;
  portraitUrl: string;
  portraitSet: CharacterPortraitSet;
  portraitMode: CharacterPortraitMode;
  appearance: CharacterAppearance;
  isInTavern: boolean;
  hasVisitedTavern: boolean;
  hp: number;
  maxHp: number;
  attack: number;
  defense: number;
  speed: number;
  affection: number; // 0-100
  skills: string[]; // skill IDs
  statuses: string[]; // status IDs
  statusSources?: Record<string, string>; // status ID -> source name
  inventory: Record<string, number>; // item ID -> count
  gold?: number; // character's own gold
  state: 'idle' | 'exploring' | 'resting'; // exploring kept for legacy save compatibility
  activeTask?: CharacterTask | null;
}

export interface Monster {
  id: string;
  name: string;
  description: string;
  imageUrl: string;
  hp: number;
  maxHp: number;
  attack: number;
  defense: number;
  speed: number;
  statusesToApply: string[]; // status IDs applied on hit
}

export interface Item {
  id: string;
  name: string;
  description: string;
  imageUrl: string;
  type: 'equipment' | 'consumable';
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  statModifiers?: {
    maxHp?: number;
    attack?: number;
    defense?: number;
    speed?: number;
  };
}

export interface StatusEffect {
  id: string;
  name: string;
  description: string;
  iconUrl: string;
  type: 'buff' | 'debuff';
  statModifiers?: {
    attack?: number;
    defense?: number;
    speed?: number;
  };
  advRemovalText?: string; // Text to remove it in ADV mode
}

export interface Skill {
  id: string;
  name: string;
  description: string;
  iconUrl: string;
  power: number;
  statusToApply?: string;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  timestamp: number;
}


export interface BattleChar {
  instanceId: string;
  charId: string;
  name: string;
  maxHp: number;
  hp: number;
  attack: number;
  defense: number;
  speed: number;
  isEnemy: boolean;
  portraitUrl: string;
  statusesToApply?: string[];
}

export type BattleEvent =
  | { type: 'enter'; instanceId: string; text: string; }
  | { type: 'attack'; attackerId: string; targetId: string; damage: number; isCrit: boolean; text: string; }
  | { type: 'skill'; attackerId: string; targetId: string; skillName: string; damage: number; text: string; }
  | { type: 'death'; instanceId: string; text: string; }
  | { type: 'win'; isPlayer: boolean; text: string; };

export interface Replay {
  id: string;
  timestamp: number;
  playerTeam: BattleChar[];
  enemyTeam: BattleChar[];
  events: BattleEvent[];
  winner: 'player' | 'enemy';
}

export interface ChatArchive {
  title: string;
  content: string;
  timestamp: number;
}

export interface WorldConfig {
  era: string;
  tavernDescription: string;
  rentPrice: number;
  roomCapacity: number;
  workshopEconomy: WorkshopEconomyConfig;
}

export interface WorkshopEconomyConfig {
  creationBaseCost: number;
  creationCapacityFactor: number;
  revenueWageFactor: number;
  revenueInvestmentFactor: number;
}

export interface TavernWorkshop {
  id: string;
  name: string;
  environmentDescription: string;
  workDescription: string;
  maxWorkers: number;
  dailyWage: number;
  extraInvestment: number;
  assignedCharacterIds: string[];
  createdDay: number;
}

export interface WorkshopWorkLog {
  id: string;
  workshopId: string;
  workshopName: string;
  characterId: string;
  characterName: string;
  day: number;
  content: string;
  timestamp: number;
}

export interface WorkshopInspectionRecord {
  id: string;
  workshopId: string;
  workshopName: string;
  day: number;
  content: string;
  timestamp: number;
}

export interface GameState {
  currentDay: number;
  gold: number;
  tavernLevel: number;
  worldConfig: WorldConfig;
  workshops: Record<string, TavernWorkshop>;
  characters: Record<string, Character>;
  monsters: Record<string, Monster>;
  items: Record<string, Item>;
  statuses: Record<string, StatusEffect>;
  skills: Record<string, Skill>;
  inventory: Record<string, number>; // item ID -> count
  chatHistory: Record<string, ChatMessage[]>; // char ID -> history
  chatArchives?: Record<string, ChatArchive[]>; // char ID -> archives
  workshopLogs: Record<string, WorkshopWorkLog[]>; // workshop ID -> logs
  workshopInspections: Record<string, WorkshopInspectionRecord[]>; // workshop ID -> inspections
  replays: Record<string, Replay>;
  activeExploration: ExplorationState | null;
  explorationHistory: PastExploration[];
}

export interface SaveSlot {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  data: GameState;
}

export interface LibraryPayload {
  version: 1;
  exportedAt: number;
  saveSlotId: string;
  saveSlotName: string;
  characters: Record<string, Character>;
  monsters: Record<string, Monster>;
  items: Record<string, Item>;
  statuses: Record<string, StatusEffect>;
}

export interface ExplorationState {
  team: string[]; // character IDs
  daysRequired: number;
  daysPassed: number;
  log: string[];
}

export interface PastExploration extends ExplorationState {
  id: string;
  timestamp: number;
  success: boolean;
}
