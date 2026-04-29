import {create} from 'zustand';
import {createJSONStorage, persist} from 'zustand/middleware';
import {
    Character,
    ExplorationState,
    GameState,
    Item,
    LibraryPayload,
    Monster,
    Replay,
    SaveSlot,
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
const DEFAULT_SAVE_SLOT_ID = 'slot_1';

function normalizeGameState(candidate?: Partial<GameState> | null): GameState {
    const currentDay = Number(candidate?.currentDay);
    const gold = Number(candidate?.gold);
    const tavernLevel = Number(candidate?.tavernLevel);

    return {
        currentDay: Number.isFinite(currentDay) ? Math.max(1, Math.round(currentDay)) : initialState.currentDay,
        gold: Number.isFinite(gold) ? Math.max(0, Math.round(gold)) : initialState.gold,
        tavernLevel: Number.isFinite(tavernLevel) ? Math.max(1, Math.round(tavernLevel)) : initialState.tavernLevel,
        worldConfig: normalizeWorldConfig(candidate?.worldConfig || initialState.worldConfig),
        workshops: normalizeWorkshops((candidate?.workshops || {}) as GameState['workshops']),
        characters: normalizeCharacters((candidate?.characters || {}) as GameState['characters']),
        monsters: {...(candidate?.monsters || {})},
        items: {...(candidate?.items || {})},
        statuses: {...(candidate?.statuses || {})},
        skills: {...(candidate?.skills || {})},
        inventory: {...(candidate?.inventory || {})},
        chatHistory: {...(candidate?.chatHistory || {})},
        chatArchives: {...(candidate?.chatArchives || {})},
        workshopLogs: normalizeWorkshopLogs(candidate?.workshopLogs || initialState.workshopLogs) as Record<string, WorkshopWorkLog[]>,
        workshopInspections: normalizeWorkshopLogs(candidate?.workshopInspections || initialState.workshopInspections) as Record<string, WorkshopInspectionRecord[]>,
        replays: {...(candidate?.replays || {})},
        activeExploration: candidate?.activeExploration
            ? {
                ...candidate.activeExploration,
                team: [...(candidate.activeExploration.team || [])],
                log: [...(candidate.activeExploration.log || [])],
            }
            : null,
        explorationHistory: Array.isArray(candidate?.explorationHistory)
            ? candidate!.explorationHistory.map((entry) => ({
                ...entry,
                team: [...(entry.team || [])],
                log: [...(entry.log || [])],
            }))
            : [],
    };
}

function createSaveSlot(id: string, name: string, data: GameState, timestamp: number): SaveSlot {
    return {
        id,
        name: name.trim() || '未命名存档',
        createdAt: timestamp,
        updatedAt: timestamp,
        data: normalizeGameState(data),
    };
}

function getDefaultSaveSlotName(count: number): string {
    return `存档 ${count}`;
}

export {calcWorkshopCreationCost, calcWorkshopDailyIncome, defaultCharacterAppearance, defaultWorldConfig, getTavernCapacityUpgradeCost};
export type {DayAdvanceResult};

export interface GameStore extends GameState, WorkshopActions {
    activeSaveSlotId: string;
    saveSlots: Record<string, SaveSlot>;
    createSaveSlot: (name?: string) => string;
    switchSaveSlot: (slotId: string) => boolean;
    renameSaveSlot: (slotId: string, name: string) => boolean;
    deleteSaveSlot: (slotId: string) => boolean;
    duplicateSaveSlot: (slotId: string, name?: string) => string | null;
    exportCurrentLibrary: () => string;
    importLibraryToCurrentSave: (payloadText: string) => {success: boolean; message: string};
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
            activeSaveSlotId: DEFAULT_SAVE_SLOT_ID,
            saveSlots: {
                [DEFAULT_SAVE_SLOT_ID]: createSaveSlot(DEFAULT_SAVE_SLOT_ID, getDefaultSaveSlotName(1), initialState, Date.now()),
            },

            createSaveSlot: (name) => {
                const state = get();
                const now = Date.now();
                const slotId = `slot_${now}_${Math.random().toString(36).slice(2, 8)}`;
                const slotName = (name || '').trim() || getDefaultSaveSlotName(Object.keys(state.saveSlots).length + 1);
                const currentSlot = state.saveSlots[state.activeSaveSlotId];
                const normalizedCurrentState = normalizeGameState(state);

                const nextSlots: Record<string, SaveSlot> = {
                    ...state.saveSlots,
                    [state.activeSaveSlotId]: {
                        ...(currentSlot || createSaveSlot(state.activeSaveSlotId, getDefaultSaveSlotName(1), normalizedCurrentState, now)),
                        updatedAt: now,
                        data: normalizedCurrentState,
                    },
                };

                const newSlot = createSaveSlot(slotId, slotName, initialState, now);
                nextSlots[slotId] = newSlot;

                set({
                    ...newSlot.data,
                    activeSaveSlotId: slotId,
                    saveSlots: nextSlots,
                });

                return slotId;
            },

            switchSaveSlot: (slotId) => {
                const state = get();
                if (slotId === state.activeSaveSlotId) return true;
                const targetSlot = state.saveSlots[slotId];
                if (!targetSlot) return false;

                const now = Date.now();
                const normalizedCurrentState = normalizeGameState(state);
                const currentSlot = state.saveSlots[state.activeSaveSlotId];
                const nextSlots = {
                    ...state.saveSlots,
                    [state.activeSaveSlotId]: {
                        ...(currentSlot || createSaveSlot(state.activeSaveSlotId, getDefaultSaveSlotName(1), normalizedCurrentState, now)),
                        updatedAt: now,
                        data: normalizedCurrentState,
                    },
                };

                set({
                    ...normalizeGameState(targetSlot.data),
                    activeSaveSlotId: slotId,
                    saveSlots: nextSlots,
                });

                return true;
            },

            renameSaveSlot: (slotId, name) => {
                const normalizedName = name.trim();
                if (!normalizedName) return false;

                const state = get();
                const target = state.saveSlots[slotId];
                if (!target) return false;

                set({
                    saveSlots: {
                        ...state.saveSlots,
                        [slotId]: {
                            ...target,
                            name: normalizedName,
                        },
                    },
                });

                return true;
            },

            deleteSaveSlot: (slotId) => {
                const state = get();
                const slotIds = Object.keys(state.saveSlots);
                if (!state.saveSlots[slotId] || slotIds.length <= 1) return false;

                const now = Date.now();
                const nextSlots = {...state.saveSlots};
                const activeSlotId = state.activeSaveSlotId;

                if (slotId !== activeSlotId) {
                    const normalizedCurrentState = normalizeGameState(state);
                    const activeSlot = nextSlots[activeSlotId];
                    nextSlots[activeSlotId] = {
                        ...(activeSlot || createSaveSlot(activeSlotId, getDefaultSaveSlotName(1), normalizedCurrentState, now)),
                        updatedAt: now,
                        data: normalizedCurrentState,
                    };
                }

                delete nextSlots[slotId];

                if (slotId !== activeSlotId) {
                    set({saveSlots: nextSlots});
                    return true;
                }

                const fallbackSlotId = Object.keys(nextSlots)[0];
                const fallbackSlot = nextSlots[fallbackSlotId];
                set({
                    ...normalizeGameState(fallbackSlot.data),
                    activeSaveSlotId: fallbackSlotId,
                    saveSlots: nextSlots,
                });
                return true;
            },

            duplicateSaveSlot: (slotId, name) => {
                const state = get();
                const source = state.saveSlots[slotId];
                if (!source) return null;

                const now = Date.now();
                const newId = `slot_${now}_${Math.random().toString(36).slice(2, 8)}`;
                const newName = (name || '').trim() || `${source.name} 副本`;
                const sourceData = slotId === state.activeSaveSlotId
                    ? normalizeGameState(state)
                    : normalizeGameState(source.data);

                set({
                    saveSlots: {
                        ...state.saveSlots,
                        [newId]: {
                            id: newId,
                            name: newName,
                            createdAt: now,
                            updatedAt: now,
                            data: sourceData,
                        },
                    },
                });

                return newId;
            },

            exportCurrentLibrary: () => {
                const state = get();
                const slot = state.saveSlots[state.activeSaveSlotId];
                const payload: LibraryPayload = {
                    version: 1,
                    exportedAt: Date.now(),
                    saveSlotId: state.activeSaveSlotId,
                    saveSlotName: slot?.name || '当前存档',
                    characters: state.characters,
                    monsters: state.monsters,
                    items: state.items,
                    statuses: state.statuses,
                };
                return JSON.stringify(payload, null, 2);
            },

            importLibraryToCurrentSave: (payloadText) => {
                try {
                    const parsed = JSON.parse(payloadText) as Partial<LibraryPayload>;
                    if (parsed.version !== 1) {
                        return {success: false, message: '导入失败：仅支持 version=1 的图鉴文件。'};
                    }

                    const characters = normalizeCharacters((parsed.characters && typeof parsed.characters === 'object' ? parsed.characters : {}) as Record<string, Character>);
                    const monsters = {...((parsed.monsters && typeof parsed.monsters === 'object' ? parsed.monsters : {}) as Record<string, Monster>)};
                    const items = {...((parsed.items && typeof parsed.items === 'object' ? parsed.items : {}) as Record<string, Item>)};
                    const statuses = {...((parsed.statuses && typeof parsed.statuses === 'object' ? parsed.statuses : {}) as Record<string, StatusEffect>)};

                    set((state) => {
                        const now = Date.now();
                        const activeSlotId = state.activeSaveSlotId;
                        const activeSlot = state.saveSlots[activeSlotId];
                        const nextStateCandidate = {
                            ...state,
                            characters,
                            monsters,
                            items,
                            statuses,
                        };

                        return {
                            characters,
                            monsters,
                            items,
                            statuses,
                            saveSlots: {
                                ...state.saveSlots,
                                [activeSlotId]: {
                                    ...(activeSlot || createSaveSlot(activeSlotId, getDefaultSaveSlotName(1), normalizeGameState(nextStateCandidate), now)),
                                    updatedAt: now,
                                    data: normalizeGameState(nextStateCandidate),
                                },
                            },
                        };
                    });

                    return {
                        success: true,
                        message: `导入成功：角色 ${Object.keys(characters).length}，怪物 ${Object.keys(monsters).length}，状态 ${Object.keys(statuses).length}，物品 ${Object.keys(items).length}。`,
                    };
                } catch {
                    return {success: false, message: '导入失败：JSON 格式不正确。'};
                }
            },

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

            resetAll: () => set((state) => {
                const now = Date.now();
                const activeSlotId = state.activeSaveSlotId;
                const activeSlot = state.saveSlots[activeSlotId];
                const normalizedInitialState = normalizeGameState(initialState);

                return {
                    ...normalizedInitialState,
                    saveSlots: {
                        ...state.saveSlots,
                        [activeSlotId]: {
                            ...(activeSlot || createSaveSlot(activeSlotId, getDefaultSaveSlotName(1), normalizedInitialState, now)),
                            updatedAt: now,
                            data: normalizedInitialState,
                        },
                    },
                };
            }),
        }),
        {
            name: 'tavern-game-storage',
            storage: createJSONStorage(() => idbStorage),
            merge: (persistedState, currentState) => {
                const typedPersistedState = (persistedState as Partial<GameStore>) || {};
                const legacyGameState = normalizeGameState(typedPersistedState);
                const rawPersistedSlots = (typedPersistedState.saveSlots && typeof typedPersistedState.saveSlots === 'object')
                    ? typedPersistedState.saveSlots
                    : null;

                const normalizedPersistedSlots: Record<string, SaveSlot> = rawPersistedSlots
                    ? Object.entries(rawPersistedSlots).reduce<Record<string, SaveSlot>>((acc, [slotId, rawSlot]) => {
                        if (!rawSlot || typeof rawSlot !== 'object') return acc;
                        const createdAt = Number(rawSlot.createdAt);
                        const updatedAt = Number(rawSlot.updatedAt);
                        acc[slotId] = {
                            id: rawSlot.id || slotId,
                            name: (rawSlot.name || getDefaultSaveSlotName(Object.keys(acc).length + 1)).trim(),
                            createdAt: Number.isFinite(createdAt) ? createdAt : Date.now(),
                            updatedAt: Number.isFinite(updatedAt) ? updatedAt : Date.now(),
                            data: normalizeGameState(rawSlot.data),
                        };
                        return acc;
                    }, {})
                    : {};

                const resolvedSlots = Object.keys(normalizedPersistedSlots).length > 0
                    ? normalizedPersistedSlots
                    : {
                        [DEFAULT_SAVE_SLOT_ID]: createSaveSlot(
                            DEFAULT_SAVE_SLOT_ID,
                            getDefaultSaveSlotName(1),
                            legacyGameState,
                            Date.now()
                        ),
                    };

                const resolvedActiveSlotId = (typedPersistedState.activeSaveSlotId && resolvedSlots[typedPersistedState.activeSaveSlotId])
                    ? typedPersistedState.activeSaveSlotId
                    : Object.keys(resolvedSlots)[0];
                // Persist writes the current active game fields at root level; keep active slot aligned with that latest snapshot.
                resolvedSlots[resolvedActiveSlotId] = {
                    ...(resolvedSlots[resolvedActiveSlotId] || createSaveSlot(resolvedActiveSlotId, getDefaultSaveSlotName(1), legacyGameState, Date.now())),
                    data: legacyGameState,
                };
                const activeSlotData = normalizeGameState(resolvedSlots[resolvedActiveSlotId]?.data || legacyGameState);

                return {
                    ...currentState,
                    ...activeSlotData,
                    activeSaveSlotId: resolvedActiveSlotId,
                    saveSlots: resolvedSlots,
                };
            },
        }
    )
);
