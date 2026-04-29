import React, { useState } from 'react';
import { useGameStore } from '../../store/gameStore';
import { Navigation, AlertTriangle } from 'lucide-react';
import { motion } from 'motion/react';

import { archiveCharacterChats } from '../../services/chatArchiveService';

export function Explore(_props: { onOpenReplay: (id: string) => void }) {
  const { characters, activeExploration, startExploration, chatHistory, clearChatHistory, addChatArchive } = useGameStore();
  const [selectedChars, setSelectedChars] = useState<string[]>([]);
  const [isStarting, setIsStarting] = useState(false);

  const idleChars = Object.values(characters).filter(c => c.isInTavern && c.state === 'idle' && c.hp > 0);

  const toggleSelect = (id: string) => {
    if (isStarting) return;
    setSelectedChars(prev => 
      prev.includes(id) ? prev.filter(cId => cId !== id) : [...prev, id].slice(0, 3)
    );
  };

  const handleStart = async () => {
    if (selectedChars.length > 0) {
      setIsStarting(true);
      await archiveCharacterChats({
        characterIds: selectedChars,
        characters,
        chatHistory,
        addChatArchive,
        clearChatHistory,
        trigger: 'explorationDeparture',
      });
      startExploration(selectedChars);
      setSelectedChars([]);
      setIsStarting(false);
    }
  };

  if (activeExploration) {
    return (
      <div className="p-4 h-full flex flex-col space-y-4 bg-[#F5F2ED]">
         <header className="mb-2">
            <h2 className="text-xs uppercase tracking-widest text-[#8B7E66] font-bold mb-3 flex items-center justify-between">
              <span>正在探索：未知领域</span>
              <span className="text-[#5A5A40]">剩余: {activeExploration.daysRequired - activeExploration.daysPassed}天</span>
            </h2>
            
            {/* Progress bar */}
            <div className="w-full bg-[#DCCBB5] h-3 rounded-full overflow-hidden shadow-inner">
                <div 
                    className="bg-[#5A5A40] h-full transition-all duration-500 relative overflow-hidden" 
                    style={{ width: `${(activeExploration.daysPassed / activeExploration.daysRequired) * 100}%` }}
                >
                    <div className="absolute inset-0 bg-white/20 w-full h-full animate-pulse"></div>
                </div>
            </div>
         </header>

         {/* Team Status in Exploration */}
         <div className="flex gap-2 justify-center">
            {activeExploration.team.map(id => {
                const char = characters[id];
                if (!char) return null;
                const hpPercent = (char.hp / char.maxHp) * 100;
                return (
                    <div key={id} className={`w-20 bg-white shadow-sm rounded-xl p-2 border ${char.hp <= 0 ? 'border-red-500/50 bg-red-50 opacity-60' : 'border-[#DCCBB5]'} flex flex-col items-center gap-1`}>
                        <div className="w-12 h-12 rounded-full overflow-hidden bg-[#E6D5B8] border border-[#DCCBB5] relative">
                            <img src={char.portraitUrl} alt={char.name} className="w-full h-full object-cover object-top mix-blend-multiply" />
                        </div>
                        <div className="w-full bg-[#E6D5B8] h-1.5 rounded-full mt-1 overflow-hidden">
                            <div className={`h-full transition-all ${hpPercent > 20 ? 'bg-[#5A5A40]' : 'bg-red-500'}`} style={{ width: `${hpPercent}%` }} />
                        </div>
                    </div>
                );
            })}
         </div>

         {/* Exploration Notice */}
         <div className="flex-1 bg-white/60 border border-[#DCCBB5] rounded-xl p-4 flex flex-col items-center justify-center space-y-4 relative shadow-inner text-center">
             <Navigation size={48} className="text-[#8B7E66]/50 animate-bounce" />
             <p className="text-[#5A5A40] font-bold text-sm">少女们正在未知领域探索中...</p>
             <p className="text-[#8B7E66] text-xs">结束一天来推进探索进度。</p>
         </div>
      </div>
    );
  }

  return (
    <div className="p-4 h-full relative space-y-6">
      <header className="mb-4">
        <h1 className="text-xl font-bold text-[#4A3B28]">冒险向导</h1>
        <p className="text-sm text-[#8B7E66]">选择最多3名美少女组成小队</p>
      </header>

      {idleChars.length === 0 ? (
          <div className="bg-white/50 border border-[#DCCBB5] p-6 rounded-2xl text-center flex flex-col items-center gap-2">
              <AlertTriangle className="text-[#8B7E66]" />
              <p className="text-[#8B7E66] text-sm">当前没有在酒馆待命的角色。<br/>先去图鉴补充角色，或结束一天等待新的住客入住吧。</p>
          </div>
      ) : (
          <div className="grid grid-cols-3 gap-3">
            {idleChars.map(char => (
              <div 
                key={char.id}
                onClick={() => toggleSelect(char.id)}
                className={`relative rounded-xl overflow-hidden border-2 transition-all cursor-pointer ${
                  selectedChars.includes(char.id) ? 'border-[#5A5A40] scale-95 shadow-inner' : 'border-[#DCCBB5] bg-white/40 hover:bg-white/60 shadow-sm'
                }`}
              >
                <div className="aspect-square bg-[#E6D5B8]">
                    <img src={char.portraitUrl} alt={char.name} className={`w-full h-full object-cover object-top mix-blend-multiply transition-opacity ${selectedChars.includes(char.id) ? 'opacity-100' : 'opacity-70 hover:opacity-90'}`} />
                </div>
                <div className="p-1 text-center bg-[#FDF8F1]/90 absolute bottom-0 w-full text-xs truncate font-bold text-[#5A5A40]">
                  {char.name}
                </div>
                {selectedChars.includes(char.id) && (
                    <div className="absolute top-1 right-1 bg-[#5A5A40] text-white w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold shadow-md">
                        {selectedChars.indexOf(char.id) + 1}
                    </div>
                )}
              </div>
            ))}
          </div>
      )}

      {selectedChars.length > 0 && (
         <motion.button
           initial={{ opacity: 0, y: 20 }}
           animate={{ opacity: 1, y: 0 }}
           onClick={handleStart}
           disabled={isStarting}
           className={`w-full text-white font-bold py-4 rounded-xl flex items-center justify-center gap-2 shadow-lg mt-6 ${isStarting ? 'bg-[#8B7E66] cursor-not-allowed text-white/70' : 'bg-[#5A5A40] hover:bg-[#4A4A35]'}`}
         >
            <Navigation size={18} />
            {isStarting ? '(对话归档中)' : `开始探索 (${selectedChars.length}/3)`}
         </motion.button>
      )}
    </div>
  );
}
