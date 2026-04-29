import {calcWorkshopDailyIncome} from '../defaults';
import {normalizeWorkshop} from '../normalizers';
import {DayAdvanceContext} from './types';

export class WorkshopEconomyService {
    run(context: DayAdvanceContext): void {
        const nextWorkshops = {...context.workshops};

        Object.values(nextWorkshops).forEach((workshop) => {
            const validWorkerIds = workshop.assignedCharacterIds.filter((characterId) => {
                const char = context.characters[characterId];
                return Boolean(char && char.isInTavern);
            });

            const normalizedWorkshop = normalizeWorkshop({
                ...workshop,
                assignedCharacterIds: validWorkerIds,
            });
            const grossIncome = calcWorkshopDailyIncome(normalizedWorkshop, context.worldConfig);

            context.gold += grossIncome;
            nextWorkshops[normalizedWorkshop.id] = normalizedWorkshop;
        });

        context.workshops = nextWorkshops;
    }
}

