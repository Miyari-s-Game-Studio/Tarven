import {Character, Monster} from '../../../game/types';
import {DayAdvancePorts} from './ports';
import {DayAdvanceContext} from './types';

export class ExplorationProgressService {
    constructor(private readonly ports: DayAdvancePorts) {}

    run(context: DayAdvanceContext): void {
        if (!context.activeExploration) {
            return;
        }

        context.activeExploration.daysPassed += 1;
        const playerTeam = context.activeExploration.team
            .map(id => context.characters[id])
            .filter((char): char is Character => Boolean(char && char.hp > 0));

        const dayLog: string[] = [];
        let allDead = playerTeam.length === 0;

        if (!allDead) {
            if (this.ports.random.next() < 0.3) {
                const randomChar = playerTeam[this.ports.random.int(playerTeam.length)];
                const amount = 10 + this.ports.random.int(30);
                randomChar.gold = (randomChar.gold || 0) + amount;
                dayLog.push(`${randomChar.name} 在路上发现了一些金币。(${amount}G)`);
            }

            const itemList = Object.values(context.sourceState.items);
            if (this.ports.random.next() < 0.3 && itemList.length > 0) {
                const randomItem = itemList[this.ports.random.int(itemList.length)];
                const randomChar = playerTeam[this.ports.random.int(playerTeam.length)];
                randomChar.inventory[randomItem.id] = (randomChar.inventory[randomItem.id] || 0) + 1;
                dayLog.push(`${randomChar.name} 发现了一个似乎很有用的物品：[${randomItem.name}]！`);
            }

            const monsterList = Object.values(context.sourceState.monsters);
            if (this.ports.random.next() < 0.4 && monsterList.length > 0) {
                const enemyCount = Math.min(3, Math.max(1, this.ports.random.int(3) + 1));
                const enemyTeam: Monster[] = [];
                for (let i = 0; i < enemyCount; i += 1) {
                    enemyTeam.push(monsterList[this.ports.random.int(monsterList.length)]);
                }

                const {replay, finalPlayerHp, appliedStatuses} = this.ports.battle.runBattle(
                    playerTeam,
                    enemyTeam,
                    context.sourceState.items
                );
                context.replays[replay.id] = replay;

                let log = `遭遇了敌人！记录：[${replay.id}]`;
                log += replay.winner === 'player' ? ' 战斗胜利！' : ' 战斗失败...小队受到重创。';

                playerTeam.forEach(char => {
                    const finalHp = finalPlayerHp[char.id] || 0;
                    if (finalHp < char.hp) {
                        char.hp = finalHp;
                    }
                });

                if (appliedStatuses && Object.keys(appliedStatuses).length > 0) {
                    const charNames = Object.fromEntries(playerTeam.map(char => [char.id, char.name]));
                    const statusParts: string[] = [];
                    for (const charId in appliedStatuses) {
                        const newStatuses = appliedStatuses[charId];
                        const char = context.characters[charId];
                        if (!char) {
                            continue;
                        }

                        if (!char.statusSources) {
                            char.statusSources = {};
                        }

                        newStatuses.forEach(status => {
                            if (!char.statuses.includes(status.id)) {
                                char.statuses.push(status.id);
                            }
                            char.statusSources![status.id] = status.source;
                        });

                        const statusNames = newStatuses
                            .map(status => context.sourceState.statuses[status.id]?.name || status.id)
                            .join('、');
                        statusParts.push(`${charNames[charId] || '未知角色'}被附加了[${statusNames}]`);
                    }

                    if (statusParts.length > 0) {
                        log += ` （${statusParts.join('；')}）`;
                    }
                }

                dayLog.push(log);
            }
        }

        context.activeExploration.log = [...context.activeExploration.log, ...dayLog];

        playerTeam.forEach(char => {
            if (char.hp <= 0) {
                allDead = true;
            }
        });

        if (allDead || context.activeExploration.daysPassed >= context.activeExploration.daysRequired) {
            this.finishExploration(context, allDead);
        }
    }

    private finishExploration(context: DayAdvanceContext, allDead: boolean): void {
        if (!context.activeExploration) {
            return;
        }

        const success = !allDead;
        context.activeExploration.team.forEach(id => {
            const char = context.characters[id];
            if (!char) {
                return;
            }

            char.state = char.hp > 0 ? 'idle' : 'resting';
            char.activeTask = null;

            if (char.hp <= 0) {
                char.hp = 1;
                char.statuses = Array.from(new Set([...char.statuses, 'status_wiped_out']));
            } else if (success) {
                char.gold = (char.gold || 0) + 50;
            }
        });

        context.explorationHistory = [
            ...context.explorationHistory,
            {
                ...context.activeExploration,
                id: this.ports.id.create(),
                timestamp: this.ports.clock.now(),
                success,
            },
        ];
        context.activeExploration = null;
    }
}

