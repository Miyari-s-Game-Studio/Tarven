import {create} from 'zustand';
import {createJSONStorage, persist, StateStorage} from 'zustand/middleware';
import {del, get, set} from 'idb-keyval';
import {
    Character,
    CharacterAppearance,
    CharacterPortraitMode,
    CharacterPortraitSet,
    CharacterTask,
    ExplorationState,
    GameState,
    Item,
    Monster,
    Replay,
    Skill,
    StatusEffect,
    WorldConfig
} from '../game/types';
import {runBattle} from '../game/battleEngine';

interface DayAdvanceResult {
    tavernCharacterIds: string[];
    departingExplorationIds: string[];
}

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

function normalizeCharacterAppearance(appearance?: Partial<CharacterAppearance> | any): CharacterAppearance {
    const appearanceText = appearance.appearance.trim()


    const outerwearText = appearance.outerwear.trim()
    const underwearText = appearance.underwear.trim()

    return {
        appearance: appearanceText || defaultCharacterAppearance.appearance,
        outerwear: outerwearText || defaultCharacterAppearance.outerwear,
        underwear: underwearText || defaultCharacterAppearance.underwear,
    };
}

function normalizeCharacterPortraitSet(
    portraitSet: Partial<CharacterPortraitSet> | null | undefined,
    fallbackPortraitUrl: string
): CharacterPortraitSet {
    const fallback = (fallbackPortraitUrl || '').trim();
    const outerwear = (portraitSet?.outerwear || fallback).trim() || fallback;
    const underwear = (portraitSet?.underwear || outerwear || fallback).trim() || outerwear || fallback;
    return {outerwear, underwear};
}

function resolveCharacterPortraitUrl(portraitSet: CharacterPortraitSet, portraitMode: CharacterPortraitMode): string {
    return portraitMode === 'underwear'
        ? (portraitSet.underwear || portraitSet.outerwear)
        : (portraitSet.outerwear || portraitSet.underwear);
}

function getRandomCheckInGold(rentPrice: number): number {
    const days = Math.floor(Math.random() * 30) + 1;
    return Math.max(0, rentPrice) * days;
}

function normalizeWorldConfig(worldConfig?: Partial<WorldConfig> | null): WorldConfig {
    const rentPrice = Number(worldConfig?.rentPrice);
    const roomCapacity = Number(worldConfig?.roomCapacity);

    return {
        era: (worldConfig?.era || defaultWorldConfig.era).trim() || defaultWorldConfig.era,
        tavernDescription: (worldConfig?.tavernDescription || defaultWorldConfig.tavernDescription).trim() || defaultWorldConfig.tavernDescription,
        rentPrice: Number.isFinite(rentPrice) ? Math.max(0, Math.round(rentPrice)) : defaultWorldConfig.rentPrice,
        roomCapacity: Number.isFinite(roomCapacity) ? Math.max(1, Math.round(roomCapacity)) : defaultWorldConfig.roomCapacity,
    };
}

function normalizeCharacter(char: Character): Character {
    const rawChar = char as Character & {
        appearance?: Partial<CharacterAppearance>;
        isInTavern?: boolean;
        hasVisitedTavern?: boolean;
        portraitSet?: Partial<CharacterPortraitSet>;
        portraitMode?: CharacterPortraitMode;
    };
    const restRawChar = {...(rawChar as any)};
    delete restRawChar.prepaidRentDays;
    const inferredTavernState = rawChar.state === 'exploring'
        ? true
        : (rawChar.state === 'idle' || rawChar.state === 'resting');
    const normalizedGold = Number(rawChar.gold);
    const portraitMode: CharacterPortraitMode = rawChar.portraitMode === 'underwear' ? 'underwear' : 'outerwear';
    const portraitSet = normalizeCharacterPortraitSet(rawChar.portraitSet, rawChar.portraitUrl);

    const normalizedTask: CharacterTask | null = rawChar.activeTask
        ? {
            type: rawChar.activeTask.type,
            startedDay: Number(rawChar.activeTask.startedDay) || 0,
            expectedReturnDay: Number.isFinite(Number(rawChar.activeTask.expectedReturnDay))
                ? Number(rawChar.activeTask.expectedReturnDay)
                : undefined,
            status: rawChar.activeTask.status || 'active',
            meta: rawChar.activeTask.meta && typeof rawChar.activeTask.meta === 'object'
                ? {...rawChar.activeTask.meta}
                : undefined,
        }
        : (rawChar.state === 'exploring'
            ? {
                type: 'exploration',
                startedDay: 0,
                status: 'active',
                meta: {migratedFromLegacyState: true},
            }
            : null);

    return {
        ...restRawChar,
        portraitSet,
        portraitMode,
        portraitUrl: resolveCharacterPortraitUrl(portraitSet, portraitMode) || rawChar.portraitUrl,
        appearance: normalizeCharacterAppearance(rawChar.appearance),
        skills: [...(rawChar.skills || [])],
        statuses: [...(rawChar.statuses || [])],
        statusSources: rawChar.statusSources ? {...rawChar.statusSources} : undefined,
        inventory: {...(rawChar.inventory || {})},
        gold: Number.isFinite(normalizedGold) ? Math.max(0, Math.round(normalizedGold)) : 0,
        activeTask: normalizedTask,
        isInTavern: typeof rawChar.isInTavern === 'boolean' ? rawChar.isInTavern : inferredTavernState,
        hasVisitedTavern: typeof rawChar.hasVisitedTavern === 'boolean'
            ? rawChar.hasVisitedTavern
            : (typeof rawChar.isInTavern === 'boolean' ? rawChar.isInTavern : inferredTavernState),
    };
}

function normalizeCharacters(characters: Record<string, Character>): Record<string, Character> {
    return Object.fromEntries(
        Object.entries(characters || {}).map(([id, char]) => [id, normalizeCharacter(char)])
    );
}

function shuffleIds(ids: string[]): string[] {
    const next = [...ids];
    for (let i = next.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [next[i], next[j]] = [next[j], next[i]];
    }
    return next;
}

// Custom storage object
const idbStorage: StateStorage = {
    getItem: async (name: string): Promise<string | null> => {
        return (await get(name)) || null;
    },
    setItem: async (name: string, value: string): Promise<void> => {
        await set(name, value);
    },
    removeItem: async (name: string): Promise<void> => {
        await del(name);
    },
};


export interface GameStore extends GameState {
    addGold: (amount: number) => void;
    updateWorldConfig: (updates: Partial<WorldConfig>) => void;
    upgradeTavernCapacity: () => boolean;
    sellCharacterItemToPlayer: (params: { characterId: string; itemId: string; quantity: number; price: number }) => {
        success: boolean;
        message: string;
    };
    addCharacter: (char: Character) => void;
    updateCharacter: (id: string, updates: Partial<Character>) => void;
    deleteCharacter: (id: string) => void;
    addMonster: (monster: Monster) => void;
    updateMonster: (id: string, updates: Partial<Monster>) => void;
    deleteMonster: (id: string) => void;
    addItem: (item: Item) => void;
    updateItem: (id: string, updates: Partial<Item>) => void;
    deleteItem: (id: string) => void;
    addStatus: (status: StatusEffect) => void;
    updateStatus: (id: string, updates: Partial<StatusEffect>) => void;
    deleteStatus: (id: string) => void;
    addSkill: (skill: Skill) => void;
    addChatMessage: (charId: string, message: {
        role: 'system' | 'user' | 'assistant',
        content: string,
        timestamp: number
    }) => void;
    clearChatHistory: (charId: string) => void;
    addChatArchive: (charId: string, archive: { title: string; content: string; timestamp: number }) => void;
    addReplay: (replay: Replay) => void;
    startExploration: (team: string[]) => void;
    advanceDay: () => Promise<DayAdvanceResult>;
    tick: () => void;
    resetAll: () => void;
}

const initialState: GameState = {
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

export const useGameStore = create<GameStore>()(
    persist(
        (set, get) => ({
            ...initialState,

            addGold: (amount) => set((state) => ({gold: state.gold + amount})),

            updateWorldConfig: (updates) => set((state) => ({
                worldConfig: normalizeWorldConfig({
                    ...state.worldConfig,
                    ...updates,
                })
            })),

            upgradeTavernCapacity: () => {
                const state = get();
                const cost = getTavernCapacityUpgradeCost(state.tavernLevel);

                if (state.gold < cost) {
                    return false;
                }

                set({
                    gold: state.gold - cost,
                    tavernLevel: state.tavernLevel + 1,
                    worldConfig: normalizeWorldConfig({
                        ...state.worldConfig,
                        roomCapacity: state.worldConfig.roomCapacity + 1,
                    })
                });

                return true;
            },

            sellCharacterItemToPlayer: ({characterId, itemId, quantity, price}) => {
                const state = get();
                const character = state.characters[characterId];
                const item = state.items[itemId];
                const normalizedQuantity = Math.max(1, Math.round(Number(quantity) || 1));
                const normalizedPrice = Math.max(1, Math.round(Number(price) || 0));

                if (!character) {
                    return {success: false, message: '找不到发起交易的角色。'};
                }

                if (!item) {
                    return {success: false, message: '找不到要交易的物品。'};
                }

                const ownedCount = character.inventory?.[itemId] || 0;
                if (ownedCount < normalizedQuantity) {
                    return {success: false, message: `${character.name} 当前并没有足够的「${item.name}」。`};
                }

                if (state.gold < normalizedPrice) {
                    return {success: false, message: `老板的金币不足，无法支付 ${normalizedPrice}G。`};
                }

                const nextCharacters = {...state.characters};
                const nextCharacterInventory = {...(character.inventory || {})};
                const remainingCount = ownedCount - normalizedQuantity;

                if (remainingCount > 0) {
                    nextCharacterInventory[itemId] = remainingCount;
                } else {
                    delete nextCharacterInventory[itemId];
                }

                nextCharacters[characterId] = normalizeCharacter({
                    ...character,
                    inventory: nextCharacterInventory,
                    gold: (character.gold || 0) + normalizedPrice,
                } as Character);

                const nextInventory = {...state.inventory};
                nextInventory[itemId] = (nextInventory[itemId] || 0) + normalizedQuantity;

                set({
                    characters: nextCharacters,
                    inventory: nextInventory,
                    gold: state.gold - normalizedPrice,
                });

                return {
                    success: true,
                    message: `你以 ${normalizedPrice}G 收购了 ${character.name} 的「${item.name}」${normalizedQuantity > 1 ? ` x${normalizedQuantity}` : ''}。`,
                };
            },

            addCharacter: (char) => set((state) => ({
                characters: {...state.characters, [char.id]: normalizeCharacter(char)}
            })),

            updateCharacter: (id, updates) => set((state) => {
                const existing = state.characters[id];
                if (!existing) return state;

                return {
                    characters: {
                        ...state.characters,
                        [id]: normalizeCharacter({...existing, ...updates} as Character)
                    }
                };
            }),

            deleteCharacter: (id) => set((state) => {
                const newChars = {...state.characters};
                delete newChars[id];
                return {characters: newChars};
            }),

            addMonster: (monster) => set((state) => ({
                monsters: {...state.monsters, [monster.id]: monster}
            })),

            updateMonster: (id, updates) => set((state) => ({
                monsters: {
                    ...state.monsters,
                    [id]: {...state.monsters[id], ...updates}
                }
            })),

            deleteMonster: (id) => set((state) => {
                const newMonsters = {...state.monsters};
                delete newMonsters[id];
                return {monsters: newMonsters};
            }),

            addItem: (item) => set((state) => ({
                items: {...state.items, [item.id]: item}
            })),

            updateItem: (id, updates) => set((state) => ({
                items: {
                    ...state.items,
                    [id]: {...state.items[id], ...updates}
                }
            })),

            deleteItem: (id) => set((state) => {
                const newItems = {...state.items};
                delete newItems[id];
                return {items: newItems};
            }),

            addStatus: (status) => set((state) => ({
                statuses: {...state.statuses, [status.id]: status}
            })),

            updateStatus: (id, updates) => set((state) => ({
                statuses: {
                    ...state.statuses,
                    [id]: {...state.statuses[id], ...updates}
                }
            })),

            deleteStatus: (id) => set((state) => {
                const newStatuses = {...state.statuses};
                delete newStatuses[id];
                return {statuses: newStatuses};
            }),

            addSkill: (skill) => set((state) => ({
                skills: {...state.skills, [skill.id]: skill}
            })),

            addChatMessage: (charId, message) => set((state) => {
                const history = state.chatHistory[charId] || [];
                return {
                    chatHistory: {
                        ...state.chatHistory,
                        [charId]: [...history, message]
                    }
                };
            }),

            clearChatHistory: (charId) => set((state) => ({
                chatHistory: {
                    ...state.chatHistory,
                    [charId]: []
                }
            })),

            addChatArchive: (charId, archive) => set((state) => {
                const archives = state.chatArchives?.[charId] || [];
                return {
                    chatArchives: {
                        ...state.chatArchives,
                        [charId]: [...archives, archive]
                    }
                };
            }),

            addReplay: (replay) => set((state) => ({
                replays: {
                    ...state.replays,
                    [replay.id]: replay
                }
            })),

            startExploration: (team) => set((state) => {
                const newExploration: ExplorationState = {
                    team,
                    daysRequired: 3 + Math.floor(Math.random() * 2), // 3 to 4 days
                    daysPassed: 0,
                    log: ['探索开始了！少女们踏入了未知的领域。']
                };
                const newChars = normalizeCharacters(state.characters);
                team.forEach(id => {
                    if (newChars[id]) {
                        const expectedReturnDay = (state.currentDay || 1) + newExploration.daysRequired;
                        newChars[id] = normalizeCharacter({
                            ...newChars[id],
                            state: 'idle',
                            activeTask: {
                                type: 'exploration',
                                status: 'active',
                                startedDay: state.currentDay || 1,
                                expectedReturnDay,
                                meta: {
                                    daysRequired: newExploration.daysRequired,
                                },
                            },
                        });
                    }
                });
                return {activeExploration: newExploration, characters: newChars};
            }),

            advanceDay: async () => {
                const state = get();
                const normalizedWorldConfig = normalizeWorldConfig(state.worldConfig);
                let newGold = state.gold;
                const newChars = normalizeCharacters(state.characters);
                const charIdsInTavern = Object.keys(newChars).filter(id =>
                    newChars[id].isInTavern
                    && (newChars[id].state === 'idle' || newChars[id].state === 'resting')
                    && !newChars[id].activeTask
                );

                // Base rent
                const rentAmount = normalizedWorldConfig.rentPrice;
                const roomCapacity = normalizedWorldConfig.roomCapacity;

                charIdsInTavern.forEach(id => {
                    const char = newChars[id];
                    const charGold = char.gold || 0;
                    if (charGold >= rentAmount) {
                        char.gold = charGold - rentAmount;
                        newGold += rentAmount;
                    } else {
                        // pays what they have
                        newGold += charGold;
                        char.gold = 0;
                        // drops affection since they couldn't afford rent fully
                        const debt = rentAmount - charGold;
                        char.affection = Math.max(0, char.affection - Math.round(debt / 5));
                    }

                    // recovery
                    if (char.state === 'idle' || char.state === 'resting') {
                        char.hp = Math.min(char.maxHp, char.hp + Math.floor(char.maxHp * 0.3)); // 30% recovery per day
                        if (char.hp >= char.maxHp && char.state === 'resting') {
                            char.state = 'idle'; // fully recovered from wipeout
                            char.statuses = char.statuses.filter(s => s !== 'status_wiped_out');
                        }
                    }
                });

                const newReplays = {...state.replays};
                let activeExp = state.activeExploration ? {...state.activeExploration} : null;
                let newExplorationHistory = state.explorationHistory || [];
                const departingExplorationIds: string[] = [];

                if (activeExp) {
                    activeExp.daysPassed += 1;
                    const playerTeam = activeExp.team.map(id => newChars[id]).filter(c => c && c.hp > 0);

                    // Simulate a day of events
                    const dayLog: string[] = [];
                    let allDead = playerTeam.length === 0;

                    if (!allDead) {
                        // Event 1: Find Gold
                        if (Math.random() < 0.3) {
                            const randomChar = playerTeam[Math.floor(Math.random() * playerTeam.length)];
                            const amount = 10 + Math.floor(Math.random() * 30);
                            randomChar.gold = (randomChar.gold || 0) + amount;
                            dayLog.push(`${randomChar.name} 在路上发现了一些金币。(${amount}G)`);
                        }

                        // Event 2: Find Item
                        const itemList = Object.values(state.items);
                        if (Math.random() < 0.3 && itemList.length > 0) {
                            const randomItem = itemList[Math.floor(Math.random() * itemList.length)];
                            const randomChar = playerTeam[Math.floor(Math.random() * playerTeam.length)];
                            if (!randomChar.inventory) randomChar.inventory = {};
                            randomChar.inventory[randomItem.id] = (randomChar.inventory[randomItem.id] || 0) + 1;
                            dayLog.push(`${randomChar.name} 发现了一个似乎很有用的物品：[${randomItem.name}]！`);
                        }

                        // Event 3: Battle
                        const monsterList = Object.values(state.monsters);
                        if (Math.random() < 0.4 && monsterList.length > 0) {
                            const enemyCount = Math.min(3, Math.max(1, Math.floor(Math.random() * 3) + 1));
                            const enemyTeam = [];
                            for (let i = 0; i < enemyCount; i++) {
                                enemyTeam.push(monsterList[Math.floor(Math.random() * monsterList.length)]);
                            }

                            const {
                                replay,
                                finalPlayerHp,
                                appliedStatuses
                            } = runBattle(playerTeam, enemyTeam, state.items);
                            newReplays[replay.id] = replay;

                            let log = `遭遇了敌人！记录：[${replay.id}]`;
                            if (replay.winner === 'player') {
                                log += ' 战斗胜利！';
                            } else {
                                log += ' 战斗失败...小队受到重创。';
                            }

                            // Apply Damage
                            playerTeam.forEach(c => {
                                const finalHp = finalPlayerHp[c.id] || 0;
                                if (finalHp < c.hp) c.hp = finalHp;
                            });

                            // Apply Statuses
                            if (appliedStatuses && Object.keys(appliedStatuses).length > 0) {
                                const charNames = Object.fromEntries(playerTeam.map(c => [c.id, c.name]));
                                let statusParts: string[] = [];
                                for (const charId in appliedStatuses) {
                                    const newSts = appliedStatuses[charId];
                                    const char = newChars[charId];
                                    if (char) {
                                        if (!char.statusSources) char.statusSources = {};
                                        newSts.forEach(st => {
                                            if (!char.statuses.includes(st.id)) char.statuses.push(st.id);
                                            char.statusSources![st.id] = st.source;
                                        });
                                        const statusNames = newSts.map(st => state.statuses[st.id]?.name || st.id).join('、');
                                        statusParts.push(`${charNames[charId] || '未知角色'}被附加了[${statusNames}]`);
                                    }
                                }
                                if (statusParts.length > 0) log += ' （' + statusParts.join('；') + '）';
                            }

                            dayLog.push(log);
                        }
                    }

                    activeExp.log = [...activeExp.log, ...dayLog];

                    playerTeam.forEach(c => {
                        if (c.hp <= 0) allDead = true;
                    });

                    if (allDead || activeExp.daysPassed >= activeExp.daysRequired) {
                        // Finish Exploration
                        const success = !allDead;
                        activeExp.team.forEach(id => {
                            if (newChars[id]) {
                                newChars[id].state = newChars[id].hp > 0 ? 'idle' : 'resting';
                                newChars[id].activeTask = null;
                                if (newChars[id].hp <= 0) {
                                    newChars[id].hp = 1;
                                    newChars[id].statuses = Array.from(new Set([...newChars[id].statuses, 'status_wiped_out']));
                                } else if (success) {
                                    newChars[id].gold = (newChars[id].gold || 0) + 50;
                                }
                            }
                        });

                        const historyEntry = {
                            ...activeExp,
                            id: Math.random().toString(36).substring(2, 9),
                            timestamp: Date.now(),
                            success
                        };
                        newExplorationHistory = [...newExplorationHistory, historyEntry];
                        activeExp = null;
                    }
                }

                // Auto-dispatch a new exploration team at day end if no exploration is currently active.
                if (!state.activeExploration && !activeExp) {
                    const candidates = Object.values(newChars).filter(char =>
                        char.isInTavern
                        && char.state === 'idle'
                        && char.hp > 0
                        && !char.activeTask
                    );

                    if (candidates.length > 0) {
                        const shuffledCandidates = shuffleIds(candidates.map(char => char.id));
                        const maxTeamSize = Math.min(3, shuffledCandidates.length);
                        const teamSize = 1 + Math.floor(Math.random() * maxTeamSize);
                        const team = shuffledCandidates.slice(0, teamSize);
                        const daysRequired = 3 + Math.floor(Math.random() * 2);
                        const expectedReturnDay = (state.currentDay || 1) + daysRequired;

                        activeExp = {
                            team,
                            daysRequired,
                            daysPassed: 0,
                            log: ['探索开始了！少女们踏入了未知的领域。'],
                        };

                        team.forEach(id => {
                            const char = newChars[id];
                            if (!char) return;
                            char.activeTask = {
                                type: 'exploration',
                                status: 'active',
                                startedDay: state.currentDay || 1,
                                expectedReturnDay,
                                meta: {
                                    daysRequired,
                                },
                            };
                            departingExplorationIds.push(id);
                        });
                    }
                }

                const tavernCandidates = Object.values(newChars)
                    .filter(char => !char.isInTavern && (char.state === 'idle' || char.state === 'resting'))
                    .map(char => char.id);
                const occupiedRooms = Object.values(newChars).filter(char => char.isInTavern && !char.activeTask).length;
                const availableRooms = Math.max(0, roomCapacity - occupiedRooms);
                const nextResidentCount = tavernCandidates.length === 0 || availableRooms === 0
                    ? 0
                    : Math.min(tavernCandidates.length, availableRooms, Math.floor(Math.random() * Math.min(5, availableRooms)) + 1);
                const tavernCharacterIds = shuffleIds(tavernCandidates).slice(0, nextResidentCount);

                tavernCharacterIds.forEach(id => {
                    const char = newChars[id];
                    if (!char) return;
                    char.gold = (char.gold || 0) + getRandomCheckInGold(rentAmount);
                    char.isInTavern = true;
                    char.hasVisitedTavern = true;
                });

                set({
                    currentDay: (state.currentDay || 1) + 1,
                    gold: newGold,
                    characters: newChars,
                    replays: newReplays,
                    activeExploration: activeExp,
                    explorationHistory: newExplorationHistory
                });

                return {
                    tavernCharacterIds,
                    departingExplorationIds,
                };
            },

            tick: () => set((state) => {
                // Auto regenerate resting characters?
                // Let's implement background exploration progression
                return state;
            }),

            resetAll: () => set(initialState),
        }),
        {
            name: 'tavern-game-storage',
            storage: createJSONStorage(() => idbStorage),
            merge: (persistedState, currentState) => {
                const typedPersistedState = (persistedState as Partial<GameStore>) || {};

                return {
                    ...currentState,
                    ...typedPersistedState,
                    worldConfig: normalizeWorldConfig(typedPersistedState.worldConfig || currentState.worldConfig),
                    characters: normalizeCharacters(typedPersistedState.characters || currentState.characters),
                };
            },
        }
    )
);
