import {
    Character,
    ExplorationState,
    GameState,
    PastExploration,
    Replay,
    TavernWorkshop,
    WorldConfig,
} from '../../../game/types';

export interface DayAdvanceResult {
    tavernCharacterIds: string[];
    departingExplorationIds: string[];
}

export interface DayAdvanceContext {
    sourceState: GameState;
    worldConfig: WorldConfig;
    gold: number;
    workshops: Record<string, TavernWorkshop>;
    characters: Record<string, Character>;
    replays: Record<string, Replay>;
    activeExploration: ExplorationState | null;
    explorationHistory: PastExploration[];
    tavernCharacterIds: string[];
    departingExplorationIds: string[];
}

export interface DayAdvancePatch {
    currentDay: number;
    gold: number;
    workshops: Record<string, TavernWorkshop>;
    characters: Record<string, Character>;
    replays: Record<string, Replay>;
    activeExploration: ExplorationState | null;
    explorationHistory: PastExploration[];
}

