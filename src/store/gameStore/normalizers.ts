import {
    Character,
    CharacterAppearance,
    CharacterPortraitMode,
    CharacterPortraitSet,
    CharacterTask,
    WorldConfig,
} from '../../game/types';
import {defaultCharacterAppearance, defaultWorldConfig} from './defaults';

function normalizeCharacterAppearance(appearance?: Partial<CharacterAppearance>): CharacterAppearance {
    const appearanceText = (appearance?.appearance || '').trim();
    const outerwearText = (appearance?.outerwear || '').trim();
    const underwearText = (appearance?.underwear || '').trim();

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

export function normalizeWorldConfig(worldConfig?: Partial<WorldConfig> | null): WorldConfig {
    const rentPrice = Number(worldConfig?.rentPrice);
    const roomCapacity = Number(worldConfig?.roomCapacity);

    return {
        era: (worldConfig?.era || defaultWorldConfig.era).trim() || defaultWorldConfig.era,
        tavernDescription: (worldConfig?.tavernDescription || defaultWorldConfig.tavernDescription).trim() || defaultWorldConfig.tavernDescription,
        rentPrice: Number.isFinite(rentPrice) ? Math.max(0, Math.round(rentPrice)) : defaultWorldConfig.rentPrice,
        roomCapacity: Number.isFinite(roomCapacity) ? Math.max(1, Math.round(roomCapacity)) : defaultWorldConfig.roomCapacity,
    };
}

export function normalizeCharacter(char: Character): Character {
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

export function normalizeCharacters(characters: Record<string, Character>): Record<string, Character> {
    return Object.fromEntries(
        Object.entries(characters || {}).map(([id, char]) => [id, normalizeCharacter(char)])
    );
}

