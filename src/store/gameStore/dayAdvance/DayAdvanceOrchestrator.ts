import {GameState} from '../../../game/types';
import {normalizeCharacters, normalizeWorldConfig} from '../normalizers';
import {AutoExplorationDispatchService} from './AutoExplorationDispatchService';
import {ExplorationProgressService} from './ExplorationProgressService';
import {DayAdvancePorts, defaultPorts} from './ports';
import {RentSettlementService} from './RentSettlementService';
import {TavernCheckInService} from './TavernCheckInService';
import {DayAdvanceContext, DayAdvancePatch, DayAdvanceResult} from './types';

export class DayAdvanceOrchestrator {
    private readonly rentSettlementService = new RentSettlementService();
    private readonly explorationProgressService: ExplorationProgressService;
    private readonly autoExplorationDispatchService: AutoExplorationDispatchService;
    private readonly tavernCheckInService: TavernCheckInService;

    constructor(private readonly ports: DayAdvancePorts = defaultPorts) {
        this.explorationProgressService = new ExplorationProgressService(this.ports);
        this.autoExplorationDispatchService = new AutoExplorationDispatchService(this.ports);
        this.tavernCheckInService = new TavernCheckInService(this.ports);
    }

    execute(sourceState: GameState): {patch: DayAdvancePatch; result: DayAdvanceResult} {
        const context: DayAdvanceContext = {
            sourceState,
            worldConfig: normalizeWorldConfig(sourceState.worldConfig),
            gold: sourceState.gold,
            characters: normalizeCharacters(sourceState.characters),
            replays: {...sourceState.replays},
            activeExploration: sourceState.activeExploration ? {...sourceState.activeExploration} : null,
            explorationHistory: sourceState.explorationHistory || [],
            tavernCharacterIds: [],
            departingExplorationIds: [],
        };

        this.rentSettlementService.run(context);
        this.explorationProgressService.run(context);
        this.autoExplorationDispatchService.run(context);
        this.tavernCheckInService.run(context);

        return {
            patch: {
                currentDay: (sourceState.currentDay || 1) + 1,
                gold: context.gold,
                characters: context.characters,
                replays: context.replays,
                activeExploration: context.activeExploration,
                explorationHistory: context.explorationHistory,
            },
            result: {
                tavernCharacterIds: context.tavernCharacterIds,
                departingExplorationIds: context.departingExplorationIds,
            },
        };
    }
}

