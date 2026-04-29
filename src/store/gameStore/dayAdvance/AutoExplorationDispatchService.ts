import {ExplorationState} from '../../../game/types';
import {DayAdvancePorts} from './ports';
import {DayAdvanceContext} from './types';

export class AutoExplorationDispatchService {
    constructor(private readonly ports: DayAdvancePorts) {}

    run(context: DayAdvanceContext): void {
        if (context.sourceState.activeExploration || context.activeExploration) {
            return;
        }

        const candidates = Object.values(context.characters).filter(char =>
            char.isInTavern
            && char.state === 'idle'
            && char.hp > 0
            && !char.activeTask
        );

        if (candidates.length === 0) {
            return;
        }

        const shuffledCandidates = this.ports.random.shuffle(candidates.map(char => char.id));
        const maxTeamSize = Math.min(3, shuffledCandidates.length);
        const teamSize = 1 + this.ports.random.int(maxTeamSize);
        const team = shuffledCandidates.slice(0, teamSize);
        const daysRequired = 3 + this.ports.random.int(2);
        const expectedReturnDay = (context.sourceState.currentDay || 1) + daysRequired;

        context.activeExploration = {
            team,
            daysRequired,
            daysPassed: 0,
            log: ['探索开始了！少女们踏入了未知的领域。'],
        } satisfies ExplorationState;

        team.forEach(id => {
            const char = context.characters[id];
            if (!char) {
                return;
            }

            char.activeTask = {
                type: 'exploration',
                status: 'active',
                startedDay: context.sourceState.currentDay || 1,
                expectedReturnDay,
                meta: {daysRequired},
            };
            context.departingExplorationIds.push(id);
        });
    }
}

