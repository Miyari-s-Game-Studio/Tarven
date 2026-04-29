import {CharacterAppearance, GameState, WorldConfig} from '../../game/types';

export const defaultWorldConfig: WorldConfig = {
    era: '剑与魔法仍与旧日遗迹并存的冒险时代，各地旅人与探索者会在酒馆交换情报、委托与传闻。',
    tavernDescription: '幻境酒馆位于冒险者往来频繁的街区，既是临时落脚处，也是疗伤、交易、交换情报与结识同伴的安全据点。',
    rentPrice: 5,
    roomCapacity: 4,
};

export const defaultCharacterAppearance: CharacterAppearance = {
    appearance: '中长发，深棕发色，五官柔和，棕色眼睛，体态匀称，神情安静。',
    outerwear: '便于行动的简洁外衣，搭配基础长袜与轻便短靴，饰品较少。',
    underwear: '基础款内衣。',
};

export function getTavernCapacityUpgradeCost(tavernLevel: number): number {
    return 80 + Math.max(0, tavernLevel - 1) * 60;
}

export const initialState: GameState = {
    currentDay: 1,
    gold: 0,
    tavernLevel: 1,
    worldConfig: defaultWorldConfig,
    characters: {},
    monsters: {},
    items: {},
    statuses: {},
    skills: {},
    inventory: {},
    chatHistory: {},
    chatArchives: {},
    replays: {},
    activeExploration: null,
    explorationHistory: [],
};

