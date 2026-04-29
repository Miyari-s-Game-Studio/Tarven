import {DayAdvanceContext} from './types';

export class RentSettlementService {
    run(context: DayAdvanceContext): void {
        const rentAmount = context.worldConfig.rentPrice;
        const charIdsInTavern = Object.keys(context.characters).filter(id => {
            const char = context.characters[id];
            return char.isInTavern
                && (char.state === 'idle' || char.state === 'resting')
                && !char.activeTask;
        });

        charIdsInTavern.forEach(id => {
            const char = context.characters[id];
            const charGold = char.gold || 0;
            if (charGold >= rentAmount) {
                char.gold = charGold - rentAmount;
                context.gold += rentAmount;
            } else {
                context.gold += charGold;
                char.gold = 0;
                const debt = rentAmount - charGold;
                char.affection = Math.max(0, char.affection - Math.round(debt / 5));
            }

            if (char.state === 'idle' || char.state === 'resting') {
                char.hp = Math.min(char.maxHp, char.hp + Math.floor(char.maxHp * 0.3));
                if (char.hp >= char.maxHp && char.state === 'resting') {
                    char.state = 'idle';
                    char.statuses = char.statuses.filter(s => s !== 'status_wiped_out');
                }
            }
        });
    }
}

