import {create} from 'zustand';
import {createJSONStorage, persist} from 'zustand/middleware';
import {
    Character,
    ExplorationState,
    GameState,
    Item,
    Monster,
    Replay,
    Skill,
    StatusEffect,
    WorkshopInspectionRecord,
    WorkshopWorkLog,
    WorldConfig,
} from '../game/types';
import {
    calcWorkshopCreationCost,
    calcWorkshopDailyIncome,
    defaultCharacterAppearance,
    defaultWorldConfig,
    getTavernCapacityUpgradeCost,
    initialState,
} from './gameStore/defaults';
import {DayAdvanceOrchestrator, DayAdvanceResult} from './gameStore/dayAdvance';
import {
    normalizeCharacter,
    normalizeCharacters,
    normalizeWorkshopLogs,
    normalizeWorldConfig,
    normalizeWorkshops
} from './gameStore/normalizers';
import {idbStorage} from './gameStore/storage';
import {createWorkshopActions, WorkshopActions} from './gameStore/workshopActions';

const dayAdvanceOrchestrator = new DayAdvanceOrchestrator();

export {calcWorkshopCreationCost, calcWorkshopDailyIncome, defaultCharacterAppearance, defaultWorldConfig, getTavernCapacityUpgradeCost};
export type {DayAdvanceResult};

export interface GameStore extends GameState, WorkshopActions {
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
    deleteChatMessage: (charId: string, messageIndex: number) => void;
    addChatArchive: (charId: string, archive: { title: string; content: string; timestamp: number }) => void;
    addReplay: (replay: Replay) => void;
    addWorkshopLog: (workshopId: string, entry: WorkshopWorkLog) => void;
    addWorkshopInspection: (workshopId: string, entry: WorkshopInspectionRecord) => void;
    startExploration: (team: string[]) => void;
    advanceDay: () => Promise<DayAdvanceResult>;
    tick: () => void;
    resetAll: () => void;
}

export const useGameStore = create<GameStore>()(
    persist(
        (set, get) => ({
            ...initialState,

            addGold: (amount) => set((state) => ({gold: state.gold + amount})),

            updateWorldConfig: (updates) => set((state) => ({
                worldConfig: normalizeWorldConfig({
                    ...state.worldConfig,
                    ...updates,
                }),
            })),

            ...createWorkshopActions(set, get),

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
                    }),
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
                characters: {...state.characters, [char.id]: normalizeCharacter(char)},
            })),

            updateCharacter: (id, updates) => set((state) => {
                const existing = state.characters[id];
                if (!existing) return state;

                return {
                    characters: {
                        ...state.characters,
                        [id]: normalizeCharacter({...existing, ...updates} as Character),
                    },
                };
            }),

            deleteCharacter: (id) => set((state) => {
                const newChars = {...state.characters};
                delete newChars[id];
                return {characters: newChars};
            }),

            addMonster: (monster) => set((state) => ({
                monsters: {...state.monsters, [monster.id]: monster},
            })),

            updateMonster: (id, updates) => set((state) => ({
                monsters: {
                    ...state.monsters,
                    [id]: {...state.monsters[id], ...updates},
                },
            })),

            deleteMonster: (id) => set((state) => {
                const newMonsters = {...state.monsters};
                delete newMonsters[id];
                return {monsters: newMonsters};
            }),

            addItem: (item) => set((state) => ({
                items: {...state.items, [item.id]: item},
            })),

            updateItem: (id, updates) => set((state) => ({
                items: {
                    ...state.items,
                    [id]: {...state.items[id], ...updates},
                },
            })),

            deleteItem: (id) => set((state) => {
                const newItems = {...state.items};
                delete newItems[id];
                return {items: newItems};
            }),

            addStatus: (status) => set((state) => ({
                statuses: {...state.statuses, [status.id]: status},
            })),

            updateStatus: (id, updates) => set((state) => ({
                statuses: {
                    ...state.statuses,
                    [id]: {...state.statuses[id], ...updates},
                },
            })),

            deleteStatus: (id) => set((state) => {
                const newStatuses = {...state.statuses};
                delete newStatuses[id];
                return {statuses: newStatuses};
            }),

            addSkill: (skill) => set((state) => ({
                skills: {...state.skills, [skill.id]: skill},
            })),

            addChatMessage: (charId, message) => set((state) => {
                const history = state.chatHistory[charId] || [];
                return {
                    chatHistory: {
                        ...state.chatHistory,
                        [charId]: [...history, message],
                    },
                };
            }),

            clearChatHistory: (charId) => set((state) => ({
                chatHistory: {
                    ...state.chatHistory,
                    [charId]: [],
                },
            })),

            deleteChatMessage: (charId, messageIndex) => set((state) => {
                const history = state.chatHistory[charId] || [];
                if (messageIndex < 0 || messageIndex >= history.length) {
                    return state;
                }

                return {
                    chatHistory: {
                        ...state.chatHistory,
                        [charId]: history.filter((_, idx) => idx !== messageIndex),
                    },
                };
            }),

            addChatArchive: (charId, archive) => set((state) => {
                const archives = state.chatArchives?.[charId] || [];
                return {
                    chatArchives: {
                        ...state.chatArchives,
                        [charId]: [...archives, archive],
                    },
                };
            }),

            addReplay: (replay) => set((state) => ({
                replays: {
                    ...state.replays,
                    [replay.id]: replay,
                },
            })),

            addWorkshopLog: (workshopId, entry) => set((state) => ({
                workshopLogs: {
                    ...state.workshopLogs,
                    [workshopId]: [...(state.workshopLogs?.[workshopId] || []), entry],
                },
            })),

            addWorkshopInspection: (workshopId, entry) => set((state) => ({
                workshopInspections: {
                    ...state.workshopInspections,
                    [workshopId]: [...(state.workshopInspections?.[workshopId] || []), entry],
                },
            })),

            startExploration: (team) => set((state) => {
                const newExploration: ExplorationState = {
                    team,
                    daysRequired: 3 + Math.floor(Math.random() * 2),
                    daysPassed: 0,
                    log: ['探索开始了！少女们踏入了未知的领域。'],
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
                        } as Character);
                    }
                });
                return {activeExploration: newExploration, characters: newChars};
            }),

            advanceDay: async () => {
                const state = get();
                const {patch, result} = dayAdvanceOrchestrator.execute(state);
                set(patch);
                return result;
            },

            tick: () => set((state) => {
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
                    workshops: normalizeWorkshops(typedPersistedState.workshops || currentState.workshops),
                    characters: normalizeCharacters(typedPersistedState.characters || currentState.characters),
                    workshopLogs: normalizeWorkshopLogs(typedPersistedState.workshopLogs || currentState.workshopLogs) as Record<string, WorkshopWorkLog[]>,
                    workshopInspections: normalizeWorkshopLogs(typedPersistedState.workshopInspections || currentState.workshopInspections) as Record<string, WorkshopInspectionRecord[]>,
                };
            },
        }
    )
);
