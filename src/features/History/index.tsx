import React, { useState } from 'react';
import { useGameStore } from '../../store/gameStore';
import { MessageSquare, Trash2, ChevronRight, User } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

export function History() {
  const { characters, chatArchives } = useGameStore();
  const [selectedCharId, setSelectedCharId] = useState<string | null>(null);

  const archiveEntries = Object.entries(chatArchives || {}).filter(([_, archives]) => archives.length > 0);

  return (
    <div className="p-4 h-full relative flex flex-col space-y-4">
      <header className="mb-2">
        <h1 className="text-xl font-bold text-[#4A3B28]">物语图库</h1>
        <p className="text-sm text-[#8B7E66]">你与酒馆少女们的旅行记忆</p>
      </header>

      {selectedCharId ? (
          <div className="flex-1 flex flex-col items-center justify-start bg-white/40 rounded-2xl border border-[#DCCBB5] overflow-hidden shadow-sm relative filter drop-shadow-sm">
            {/* Header for detail view */}
            <div className="w-full bg-[#F5F2ED] border-b border-[#DCCBB5] p-3 flex justify-between items-center shadow-sm z-10 shrink-0">
                <button 
                  onClick={() => setSelectedCharId(null)}
                  className="px-3 py-1 bg-white border border-[#DCCBB5] rounded-full text-[#5A5A40] text-sm font-bold shadow-sm"
                >
                  返回
                </button>
                <div className="font-bold text-[#5A5A40] text-center flex-1">
                    {characters[selectedCharId]?.name || '未知角色'}的记忆
                </div>
                <div className="w-12"></div>
            </div>
            
            {/* Messages body */}
            <div className="flex-1 w-full overflow-y-auto p-4 space-y-4 filter drop-shadow-none">
                {chatArchives?.[selectedCharId]?.map((archive, idx) => (
                    <div key={idx} className="bg-white border border-[#DCCBB5] rounded-2xl p-4 shadow-sm relative">
                        <div className="absolute top-0 right-0 bg-[#E6D5B8] text-[#5A5A40] text-[10px] px-2 py-1 object-cover rounded-bl-xl rounded-tr-xl font-bold font-mono">
                           {new Date(archive.timestamp).toLocaleDateString()}
                        </div>
                         <h3 className="text-[#4A3B28] font-bold mb-2 pr-12 text-sm">{archive.title}</h3>
                         <p className="text-[#8B7E66] text-xs leading-relaxed whitespace-pre-wrap">{archive.content}</p>
                    </div>
                ))}
            </div>
          </div>
      ) : (
          <div className="flex-1 overflow-y-auto space-y-3">
            {archiveEntries.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-64 text-[#8B7E66] bg-white/40 rounded-2xl border border-[#DCCBB5]">
                  <MessageSquare size={32} className="mb-2 opacity-50" />
                  <p className="text-sm">暂时没有任何相遇的记忆...</p>
                </div>
            ) : (
              archiveEntries.map(([charId, archives]) => {
                const char = characters[charId];
                if (!char) return null;
                const latestArchive = archives[archives.length - 1];
                
                return (
                  <motion.div 
                    whileTap={{ scale: 0.98 }}
                    key={charId}
                    onClick={() => setSelectedCharId(charId)}
                    className="bg-white/60 p-4 rounded-xl border border-[#DCCBB5] flex items-center gap-4 cursor-pointer hover:bg-white/80 transition-colors shadow-sm"
                  >
                    <div className="w-14 h-14 bg-[#E6D5B8] rounded-full overflow-hidden border border-[#DCCBB5] flex-shrink-0">
                        <img src={char.portraitUrl} alt={char.name} className="w-full h-full object-cover object-top mix-blend-multiply" />
                    </div>
                    <div className="flex-1 min-w-0">
                        <div className="flex justify-between items-end mb-1">
                            <h3 className="font-bold text-[#4A3B28]">{char.name} <span className="text-xs text-[#8B7E66] font-normal">({archives.length} 条记忆)</span></h3>
                        </div>
                        <p className="text-xs text-[#5A5A40] truncate font-bold">{latestArchive.title}</p>
                        <p className="text-xs text-[#8B7E66] truncate mt-1">{latestArchive.content}</p>
                    </div>
                    <div className="text-[#8B7E66]">
                      <ChevronRight size={18} />
                    </div>
                  </motion.div>
                );
              })
            )}
          </div>
      )}
    </div>
  );
}
