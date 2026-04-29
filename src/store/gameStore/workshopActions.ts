import {Character, TavernWorkshop, WorldConfig} from '../../game/types';
import {calcWorkshopCreationCost} from './defaults';
import {normalizeCharacter, normalizeWorkshop} from './normalizers';

export type CreateWorkshopInput = Pick<TavernWorkshop, 'name' | 'environmentDescription' | 'workDescription' | 'maxWorkers' | 'dailyWage' | 'extraInvestment'>;

export interface WorkshopActions {
    createWorkshop: (input: CreateWorkshopInput) => { success: boolean; message: string; workshopId?: string };
    updateWorkshop: (id: string, updates: Partial<TavernWorkshop>) => void;
    deleteWorkshop: (id: string) => void;
    assignCharacterToWorkshop: (characterId: string, workshopId: string) => { success: boolean; message: string };
    approveCharacterWorkshopAssignment: (characterId: string, workshopId: string) => { success: boolean; message: string };
    unassignCharacterFromWorkshop: (characterId: string, workshopId: string) => { success: boolean; message: string };
}

type WorkshopState = {
    currentDay: number;
    gold: number;
    worldConfig: WorldConfig;
    workshops: Record<string, TavernWorkshop>;
    characters: Record<string, Character>;
};

export function createWorkshopActions(set: (updater: any) => void, get: () => WorkshopState): WorkshopActions {
    const assignCharacterInternal = (characterId: string, workshopId: string) => {
        const state = get();
        const char = state.characters[characterId];
        const workshop = state.workshops[workshopId];
        if (!char) return {success: false, message: '找不到该角色。'};
        if (!workshop) return {success: false, message: '找不到该工作间。'};
        if (!char.isInTavern) return {success: false, message: `${char.name} 当前不在酒馆。`};
        if (char.activeTask && char.activeTask.type !== 'tavernJob') {
            return {success: false, message: `${char.name} 当前有其他任务，无法安排到工作间。`};
        }
        if (workshop.assignedCharacterIds.includes(characterId)) {
            return {success: false, message: `${char.name} 已在该工作间工作。`};
        }
        if (workshop.assignedCharacterIds.length >= workshop.maxWorkers) {
            return {success: false, message: `工作间「${workshop.name}」已满员。`};
        }

        const nextWorkshop = normalizeWorkshop({
            ...workshop,
            assignedCharacterIds: [...workshop.assignedCharacterIds, characterId],
        });

        set({
            workshops: {
                ...state.workshops,
                [workshopId]: nextWorkshop,
            },
            characters: {
                ...state.characters,
                [characterId]: normalizeCharacter({
                    ...char,
                    activeTask: {
                        type: 'tavernJob',
                        status: 'active',
                        startedDay: state.currentDay,
                        meta: {
                            workshopId,
                            workshopName: workshop.name,
                        },
                    },
                } as Character),
            },
        });

        return {success: true, message: `已安排 ${char.name} 到「${workshop.name}」工作。`};
    };

    return {
        createWorkshop: (input) => {
            const state = get();
            const workshopId = `workshop_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
            const normalized = normalizeWorkshop({
                id: workshopId,
                name: input.name,
                environmentDescription: input.environmentDescription,
                workDescription: input.workDescription,
                maxWorkers: input.maxWorkers,
                dailyWage: input.dailyWage,
                extraInvestment: input.extraInvestment,
                assignedCharacterIds: [],
                createdDay: state.currentDay,
            });
            const cost = calcWorkshopCreationCost(normalized, state.worldConfig);

            if (state.gold < cost) {
                return {success: false, message: `金币不足，创建该工作间需要 ${cost}G。`};
            }

            set({
                gold: state.gold - cost,
                workshops: {
                    ...state.workshops,
                    [normalized.id]: normalized,
                },
            });

            return {
                success: true,
                message: `已创建工作间「${normalized.name}」，花费 ${cost}G。`,
                workshopId: normalized.id,
            };
        },

        updateWorkshop: (id, updates) => set((state: WorkshopState) => {
            const existing = state.workshops[id];
            if (!existing) return state;
            return {
                workshops: {
                    ...state.workshops,
                    [id]: normalizeWorkshop({...existing, ...updates}),
                },
            };
        }),

        deleteWorkshop: (id) => set((state: WorkshopState) => {
            const existing = state.workshops[id];
            if (!existing) return state;

            const nextWorkshops = {...state.workshops};
            delete nextWorkshops[id];

            const nextCharacters = {...state.characters};
            existing.assignedCharacterIds.forEach((characterId) => {
                const char = nextCharacters[characterId];
                if (!char) return;
                const taskWorkshopId = char.activeTask?.type === 'tavernJob'
                    ? (char.activeTask.meta?.workshopId as string | undefined)
                    : undefined;
                if (taskWorkshopId !== id) return;
                nextCharacters[characterId] = normalizeCharacter({
                    ...char,
                    activeTask: null,
                } as Character);
            });

            return {
                workshops: nextWorkshops,
                characters: nextCharacters,
            };
        }),

        assignCharacterToWorkshop: (characterId, workshopId) => {
            void characterId;
            void workshopId;
            return {success: false, message: '老板不能直接安排岗位。请通过角色对话中的工作申请来批准入岗。'};
        },

        approveCharacterWorkshopAssignment: (characterId, workshopId) => assignCharacterInternal(characterId, workshopId),

        unassignCharacterFromWorkshop: (characterId, workshopId) => {
            const state = get();
            const char = state.characters[characterId];
            const workshop = state.workshops[workshopId];
            if (!char) return {success: false, message: '找不到该角色。'};
            if (!workshop) return {success: false, message: '找不到该工作间。'};
            if (!workshop.assignedCharacterIds.includes(characterId)) {
                return {success: false, message: `${char.name} 不在该工作间。`};
            }

            set({
                workshops: {
                    ...state.workshops,
                    [workshopId]: normalizeWorkshop({
                        ...workshop,
                        assignedCharacterIds: workshop.assignedCharacterIds.filter(id => id !== characterId),
                    }),
                },
                characters: {
                    ...state.characters,
                    [characterId]: normalizeCharacter({
                        ...char,
                        activeTask: char.activeTask?.type === 'tavernJob' ? null : char.activeTask,
                    } as Character),
                },
            });

            return {success: true, message: `已让 ${char.name} 离开「${workshop.name}」。`};
        },
    };
}

