import React, { useState, useEffect, useRef } from 'react';
import { useGameStore } from '../../store/gameStore';
import { ChevronLeft, Play, Pause, SkipForward } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { BattleChar, BattleEvent } from '../../game/types';

export function ReplayViewer({ replayId, onBack }: { replayId: string, onBack: () => void }) {
  const replay = useGameStore(state => state.replays[replayId]);
  
  const [currentStep, setCurrentStep] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [activePlayer, setActivePlayer] = useState<BattleChar | null>(null);
  const [activeEnemy, setActiveEnemy] = useState<BattleChar | null>(null);
  
  const [combatText, setCombatText] = useState<{id: string, text: string, type: 'damage' | 'heal', isEnemy: boolean}[]>([]);
  const logEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!replay) return;
    
    // Set initial active chars based on first events (we can just derive state up to currentStep!)
    let pActive: BattleChar | null = null;
    let eActive: BattleChar | null = null;
    let pTeamValues = new Map(replay.playerTeam.map(c => [c.instanceId, c.hp]));
    let eTeamValues = new Map(replay.enemyTeam.map(c => [c.instanceId, c.hp]));

    for (let i = 0; i <= currentStep && i < replay.events.length; i++) {
        const ev = replay.events[i];
        if (ev.type === 'enter') {
            const pFound = replay.playerTeam.find(c => c.instanceId === ev.instanceId);
            if (pFound) { pActive = {...pFound, hp: pTeamValues.get(pFound.instanceId)! }; }
            
            const eFound = replay.enemyTeam.find(c => c.instanceId === ev.instanceId);
            if (eFound) { eActive = {...eFound, hp: eTeamValues.get(eFound.instanceId)! }; }
        }
        else if (ev.type === 'attack' || ev.type === 'skill') {
            const isTargetEnemy = replay.enemyTeam.some(c => c.instanceId === ev.targetId);
            if (isTargetEnemy) {
                eTeamValues.set(ev.targetId, Math.max(0, eTeamValues.get(ev.targetId)! - ev.damage));
                if (eActive?.instanceId === ev.targetId) eActive.hp = eTeamValues.get(ev.targetId)!;
            } else {
                pTeamValues.set(ev.targetId, Math.max(0, pTeamValues.get(ev.targetId)! - ev.damage));
                if (pActive?.instanceId === ev.targetId) pActive.hp = pTeamValues.get(ev.targetId)!;
            }
        }
        else if (ev.type === 'death') {
            if (pActive?.instanceId === ev.instanceId) pActive = null;
            if (eActive?.instanceId === ev.instanceId) eActive = null;
        }
    }

    setActivePlayer(pActive);
    setActiveEnemy(eActive);

    if (logEndRef.current) {
        logEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [currentStep, replay]);

  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (isPlaying && replay && currentStep < replay.events.length - 1) {
      timer = setTimeout(() => {
        const nextEv = replay.events[currentStep + 1];
        if (nextEv.type === 'attack') {
            const isTargetEnemy = replay.enemyTeam.some(c => c.instanceId === nextEv.targetId);
            setCombatText(prev => [...prev, {
                id: Date.now() + Math.random().toString(),
                text: `-${nextEv.damage}`,
                type: 'damage',
                isEnemy: isTargetEnemy
            }]);
        }
        setCurrentStep(prev => prev + 1);
      }, 1000); // 1 sec per event
    } else if (currentStep >= (replay?.events.length || 0) - 1) {
      setIsPlaying(false);
    }
    return () => clearTimeout(timer);
  }, [isPlaying, currentStep, replay]);

  if (!replay) return <div>Replay not found</div>;

  return (
    <div className="flex flex-col h-full bg-[#E6D5B8] relative">
      <header className="bg-[#4A3B28] text-[#DCCBB5] p-3 flex justify-between items-center shadow-md z-10 shrink-0 relative">
        <button onClick={onBack} className="p-2 hover:bg-white/10 rounded-full transition-colors"><ChevronLeft /></button>
        <div className="font-bold">战斗回放</div>
        <div></div>
      </header>

      {/* Battle Canvas */}
      <div className="relative flex-1 bg-[url('https://images.unsplash.com/photo-1599839575945-a9e5af0c3fa5?q=80&w=600&auto=format&fit=crop')] bg-cover bg-center overflow-hidden">
        <div className="absolute inset-0 bg-[#4A3B28]/60 p-4 flex flex-col justify-between">
            {/* Enemy Side */}
            <div className="flex justify-end pr-4">
                <AnimatePresence mode="popLayout">
                    {activeEnemy && (
                        <motion.div 
                          key={activeEnemy.instanceId}
                          initial={{ opacity: 0, x: 50 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: 50, filter: 'grayscale(100%)' }}
                          className="relative"
                        >
                            <img src={activeEnemy.portraitUrl} alt={activeEnemy.name} className="w-32 h-32 object-cover rounded-xl border-4 border-rose-500 shadow-xl" />
                            <div className="absolute -bottom-4 left-0 right-0 bg-black/80 text-white p-1 rounded-lg text-center shadow-md">
                                <div className="text-xs font-bold truncate">{activeEnemy.name}</div>
                                <div className="h-2 w-full bg-red-900 rounded-full mt-1 overflow-hidden">
                                    <div className="h-full bg-green-500 transition-all duration-300" style={{ width: `${(Math.max(0, activeEnemy.hp) / activeEnemy.maxHp) * 100}%` }}></div>
                                </div>
                                <div className="text-[10px]">{Math.max(0, activeEnemy.hp)}/{activeEnemy.maxHp}</div>
                            </div>
                            
                            {combatText.filter(ct => ct.isEnemy).map(ct => (
                                <motion.div key={ct.id} initial={{ y: 0, opacity: 1 }} animate={{ y: -50, opacity: 0 }} transition={{ duration: 1 }} className="absolute inset-0 flex items-center justify-center text-4xl font-black text-rose-500 filter drop-shadow-md z-20 pointer-events-none">
                                    {ct.text}
                                </motion.div>
                            ))}
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>

            {/* Vs Text */}
            <div className="text-center font-black text-4xl italic text-white/50 pointer-events-none">VS</div>

            {/* Player Side */}
            <div className="flex justify-start pl-4">
               <AnimatePresence mode="popLayout">
                    {activePlayer && (
                        <motion.div 
                          key={activePlayer.instanceId}
                          initial={{ opacity: 0, x: -50 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: -50, filter: 'grayscale(100%)' }}
                          className="relative"
                        >
                            <img src={activePlayer.portraitUrl} alt={activePlayer.name} className="w-32 h-32 object-cover object-top rounded-xl border-4 border-emerald-500 shadow-xl" />
                            <div className="absolute -bottom-4 left-0 right-0 bg-black/80 text-white p-1 rounded-lg text-center shadow-md">
                                <div className="text-xs font-bold truncate">{activePlayer.name}</div>
                                <div className="h-2 w-full bg-red-900 rounded-full mt-1 overflow-hidden">
                                     <div className="h-full bg-green-500 transition-all duration-300" style={{ width: `${(Math.max(0, activePlayer.hp) / activePlayer.maxHp) * 100}%` }}></div>
                                </div>
                                <div className="text-[10px]">{Math.max(0, activePlayer.hp)}/{activePlayer.maxHp}</div>
                            </div>

                            {combatText.filter(ct => !ct.isEnemy).map(ct => (
                                <motion.div key={ct.id} initial={{ y: 0, opacity: 1 }} animate={{ y: -50, opacity: 0 }} transition={{ duration: 1 }} className="absolute inset-0 flex items-center justify-center text-4xl font-black text-rose-500 filter drop-shadow-md z-20 pointer-events-none">
                                    {ct.text}
                                </motion.div>
                            ))}
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </div>
      </div>

      {/* Log window */}
      <div className="h-48 bg-[#F5F2ED] border-t-4 border-[#8B7E66] flex flex-col p-2 space-y-2 relative shadow-inner overflow-hidden">
        <div className="absolute top-2 right-2 flex gap-2 z-10">
           <button onClick={() => setIsPlaying(!isPlaying)} className="p-2 bg-white rounded-full shadow-md text-[#5A5A40]">
              {isPlaying ? <Pause size={16} /> : <Play size={16} />}
           </button>
           <button onClick={() => setCurrentStep(replay.events.length - 1)} className="p-2 bg-white rounded-full shadow-md text-[#5A5A40]">
              <SkipForward size={16} />
           </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-2 p-2">
           {replay.events.slice(0, currentStep + 1).map((ev, idx) => (
             <div key={idx} className={`text-sm ${ev.type === 'win' ? 'font-bold text-lg text-center py-2' : ''} ${
                 ev.type === 'attack' || ev.type === 'skill' ? 'text-rose-600' : 'text-[#5A5A40]'
             }`}>
                {ev.text}
             </div>
           ))}
           <div ref={logEndRef} />
        </div>
      </div>
    </div>
  );
}
