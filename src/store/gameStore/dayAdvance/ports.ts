import {runBattle} from '../../../game/battleEngine';
import {Character, Item, Monster} from '../../../game/types';

export interface RandomPort {
    next(): number;
    int(maxExclusive: number): number;
    shuffle<T>(values: T[]): T[];
}

export interface BattlePort {
    runBattle(playerTeam: Character[], enemyTeam: Monster[], items: Record<string, Item>): ReturnType<typeof runBattle>;
}

export interface ClockPort {
    now(): number;
}

export interface IdPort {
    create(): string;
}

export interface DayAdvancePorts {
    random: RandomPort;
    battle: BattlePort;
    clock: ClockPort;
    id: IdPort;
}

export const defaultRandomPort: RandomPort = {
    next: () => Math.random(),
    int: (maxExclusive: number) => Math.floor(Math.random() * Math.max(0, maxExclusive)),
    shuffle: <T>(values: T[]): T[] => {
        const next = [...values];
        for (let i = next.length - 1; i > 0; i -= 1) {
            const j = Math.floor(Math.random() * (i + 1));
            [next[i], next[j]] = [next[j], next[i]];
        }
        return next;
    },
};

export const defaultPorts: DayAdvancePorts = {
    random: defaultRandomPort,
    battle: {runBattle},
    clock: {now: () => Date.now()},
    id: {create: () => Math.random().toString(36).substring(2, 9)},
};

