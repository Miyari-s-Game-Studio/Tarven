import {
    Character,
    ExplorationState,
    GameState,
    PastExploration,
    Replay,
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
    characters: Record<string, Character>;
    replays: Record<string, Replay>;
    activeExploration: ExplorationState | null;
    explorationHistory: PastExploration[];
}

