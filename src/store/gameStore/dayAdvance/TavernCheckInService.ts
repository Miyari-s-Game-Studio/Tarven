import {DayAdvancePorts} from './ports';
import {DayAdvanceContext} from './types';

export class TavernCheckInService {
    constructor(private readonly ports: DayAdvancePorts) {}

    run(context: DayAdvanceContext): void {
        const tavernCandidates = Object.values(context.characters)
            .filter(char => !char.isInTavern && (char.state === 'idle' || char.state === 'resting'))
            .map(char => char.id);

        const occupiedRooms = Object.values(context.characters)
            .filter(char => char.isInTavern && !char.activeTask)
            .length;
        const availableRooms = Math.max(0, context.worldConfig.roomCapacity - occupiedRooms);
        const nextResidentCount = tavernCandidates.length === 0 || availableRooms === 0
            ? 0
            : Math.min(
                tavernCandidates.length,
                availableRooms,
                this.ports.random.int(Math.min(5, availableRooms)) + 1
            );

        context.tavernCharacterIds = this.ports.random
            .shuffle(tavernCandidates)
            .slice(0, nextResidentCount);

        context.tavernCharacterIds.forEach(id => {
            const char = context.characters[id];
            if (!char) {
                return;
            }

            char.gold = (char.gold || 0) + this.getRandomCheckInGold(context.worldConfig.rentPrice);
            char.isInTavern = true;
            char.hasVisitedTavern = true;
        });
    }

    private getRandomCheckInGold(rentPrice: number): number {
        const days = this.ports.random.int(30) + 1;
        return Math.max(0, rentPrice) * days;
    }
}

