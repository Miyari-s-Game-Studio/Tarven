import { BattleChar, BattleEvent, Replay, Character, Monster, Item } from './types';
import { v4 as uuidv4 } from 'uuid';

export function runBattle(playerChars: Character[], enemies: Monster[], itemsData: Record<string, Item> = {}): { replay: Replay, finalPlayerHp: Record<string, number>, appliedStatuses: Record<string, Array<{id: string, source: string}>> } {
  const pTeam: BattleChar[] = playerChars.map(c => {
    let maxHpBonus = 0;
    let attackBonus = 0;
    let defenseBonus = 0;
    let speedBonus = 0;

    if (c.inventory) {
      Object.keys(c.inventory).forEach(itemId => {
        const item = itemsData[itemId];
        if (item && item.type === 'equipment' && item.statModifiers) {
          const count = c.inventory[itemId];
          maxHpBonus += (item.statModifiers.maxHp || 0) * count;
          attackBonus += (item.statModifiers.attack || 0) * count;
          defenseBonus += (item.statModifiers.defense || 0) * count;
          speedBonus += (item.statModifiers.speed || 0) * count;
        }
      });
    }

    return {
      instanceId: uuidv4(),
      charId: c.id,
      name: c.name,
      maxHp: c.maxHp + maxHpBonus,
      hp: Math.min(c.hp + maxHpBonus, c.maxHp + maxHpBonus), // Assuming max HP bonus gives current HP too basically? Or maybe keep it simple. Let's just keep the proportion or add it.
      attack: c.attack + attackBonus,
      defense: c.defense + defenseBonus,
      speed: c.speed + speedBonus,
      isEnemy: false,
      portraitUrl: c.portraitUrl,
    };
  });

  const eTeam: BattleChar[] = enemies.map(m => ({
    instanceId: uuidv4(),
    charId: m.id,
    name: m.name,
    maxHp: m.maxHp,
    hp: m.maxHp,
    attack: m.attack,
    defense: m.defense,
    speed: m.speed,
    isEnemy: true,
    portraitUrl: m.imageUrl,
    statusesToApply: m.statusesToApply,
  }));

  // Store starting HPs for the replay
  const startPlayerHps = new Map(pTeam.map(c => [c.instanceId, c.hp]));
  const startEnemyHps = new Map(eTeam.map(c => [c.instanceId, c.hp]));

  const events: BattleEvent[] = [];
  const appliedStatuses: Record<string, Array<{id: string, source: string}>> = {};
  let pIndex = 0;
  let eIndex = 0;

  if (pTeam.length > 0 && eTeam.length > 0) {
    events.push({ type: 'enter', instanceId: pTeam[0].instanceId, text: `${pTeam[0].name} 登场！` });
    events.push({ type: 'enter', instanceId: eTeam[0].instanceId, text: `敌方 ${eTeam[0].name} 出现了！` });
  }

  while (pIndex < pTeam.length && eIndex < eTeam.length) {
    const pActive = pTeam[pIndex];
    const eActive = eTeam[eIndex];

    const pSpeed = pActive.speed * (0.8 + Math.random() * 0.4);
    const eSpeed = eActive.speed * (0.8 + Math.random() * 0.4);

    const first = pSpeed >= eSpeed ? pActive : eActive;
    const second = pSpeed >= eSpeed ? eActive : pActive;

    const performAttack = (attacker: BattleChar, target: BattleChar) => {
      let dmg = Math.max(1, attacker.attack - target.defense + Math.floor(Math.random() * 10 - 5));
      let isCrit = Math.random() < 0.1;
      if (isCrit) dmg = Math.floor(dmg * 1.5);
      
      target.hp -= dmg;
      let text = `${attacker.name} 攻击了 ${target.name}，造成了 ${dmg} 点伤害！${isCrit ? '（暴击！）' : ''}`;
      
      if (attacker.isEnemy && !target.isEnemy && attacker.statusesToApply && attacker.statusesToApply.length > 0) {
        if (Math.random() < 0.3) {
          const st = attacker.statusesToApply[Math.floor(Math.random() * attacker.statusesToApply.length)];
          if (!appliedStatuses[target.charId]) appliedStatuses[target.charId] = [];
          if (!appliedStatuses[target.charId].some(s => s.id === st)) {
            appliedStatuses[target.charId].push({id: st, source: attacker.name});
            text += ` 并且附带了负面状态！`;
          }
        }
      }

      events.push({
        type: 'attack',
        attackerId: attacker.instanceId,
        targetId: target.instanceId,
        damage: dmg,
        isCrit,
        text
      });
    };

    // First attacker
    performAttack(first, second);

    if (second.hp <= 0) {
      second.hp = 0;
      events.push({ type: 'death', instanceId: second.instanceId, text: `${second.name} 倒下了。` });
      if (second.isEnemy) {
        eIndex++;
        if (eIndex < eTeam.length) {
          events.push({ type: 'enter', instanceId: eTeam[eIndex].instanceId, text: `敌方 ${eTeam[eIndex].name} 登场！` });
        }
      } else {
        pIndex++;
        if (pIndex < pTeam.length) {
          events.push({ type: 'enter', instanceId: pTeam[pIndex].instanceId, text: `${pTeam[pIndex].name} 登场！` });
        }
      }
      continue; // Skip second attack if dead
    }

    // Second attacker
    performAttack(second, first);

    if (first.hp <= 0) {
      first.hp = 0;
      events.push({ type: 'death', instanceId: first.instanceId, text: `${first.name} 倒下了。` });
      if (first.isEnemy) {
        eIndex++;
        if (eIndex < eTeam.length) {
          events.push({ type: 'enter', instanceId: eTeam[eIndex].instanceId, text: `敌方 ${eTeam[eIndex].name} 登场！` });
        }
      } else {
        pIndex++;
        if (pIndex < pTeam.length) {
          events.push({ type: 'enter', instanceId: pTeam[pIndex].instanceId, text: `${pTeam[pIndex].name} 登场！` });
        }
      }
    }
  }

  const winner = pIndex < pTeam.length ? 'player' : 'enemy';
  events.push({ type: 'win', isPlayer: winner === 'player', text: winner === 'player' ? '战斗胜利！' : '战斗失败...' });

  const finalPlayerHp: Record<string, number> = {};
  pTeam.forEach(c => {
      finalPlayerHp[c.charId] = c.hp;
  });

  // Restore starting HPs for the replay viewer
  pTeam.forEach(c => c.hp = startPlayerHps.get(c.instanceId)!);
  eTeam.forEach(c => c.hp = startEnemyHps.get(c.instanceId)!);

  return {
    replay: {
      id: uuidv4(),
      timestamp: Date.now(),
      playerTeam: pTeam,
      enemyTeam: eTeam,
      events,
      winner,
    },
    finalPlayerHp,
    appliedStatuses
  };
}
