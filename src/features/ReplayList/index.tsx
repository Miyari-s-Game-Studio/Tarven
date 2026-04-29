import React from 'react';
import { useGameStore } from '../../store/gameStore';
import { BookOpen } from 'lucide-react';

export function ReplayList({ onOpenReplay, characterId }: { onOpenReplay: (id: string) => void, characterId?: string }) {
  const { explorationHistory, characters } = useGameStore();
  let historyArray = [...(explorationHistory || [])];
  if (characterId) {
     historyArray = historyArray.filter(exp => exp.team.includes(characterId));
  }
  historyArray.sort((a, b) => b.timestamp - a.timestamp);

  return (
    <div className={`p-4 h-full relative flex flex-col space-y-4 bg-[#F5F2ED] ${characterId ? 'h-auto max-h-[60vh] rounded-2xl border-2 border-[#8B7E66] shadow-xl' : ''}`}>
      {!characterId && (
        <header className="mb-2">
          <h1 className="text-xl font-bold text-[#4A3B28] flex items-center gap-2"><BookOpen /> 日记</h1>
          <p className="text-sm text-[#8B7E66]">回顾过往的远征记录</p>
        </header>
      )}

      <div className="flex-1 overflow-y-auto space-y-3 pb-20">
        {historyArray.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 text-[#8B7E66] bg-white/40 rounded-2xl border border-[#DCCBB5]">
             <BookOpen size={32} className="mb-2 opacity-50" />
             <p className="text-sm">尚未有任何远征记录...</p>
          </div>
        ) : (
          historyArray.map(exp => (
            <div 
              key={exp.id}
              className="bg-white/60 p-4 rounded-xl border border-[#DCCBB5] cursor-default shadow-sm text-sm"
            >
               <div className="flex justify-between items-center mb-3">
                 <div className="flex -space-x-2">
                   {exp.team.map(id => characters[id] ? (
                      <img key={id} src={characters[id].portraitUrl} className="w-8 h-8 rounded-full border-2 border-white object-cover object-top bg-[#E6D5B8]" />
                   ) : null)}
                 </div>
                 <div className="text-xs text-[#8B7E66]">
                    {new Date(exp.timestamp).toLocaleString()}
                 </div>
                 <div className={`font-bold ml-2 ${exp.success ? 'text-emerald-500' : 'text-rose-500'}`}>
                   {exp.success ? '探索成功' : '全军覆没'}
                 </div>
               </div>
               
               <div className="bg-[#FDF8F1] p-3 rounded-lg border border-[#DCCBB5] h-32 overflow-y-auto text-xs space-y-1">
                 {exp.log.map((line, idx) => {
                    const replayMatch = line.match(/记录：\[([^\]]+)\]/);
                    if (replayMatch) {
                      const id = replayMatch[1];
                      return (
                        <div key={idx} className="text-[#8B7E66] flex gap-2">
                          <span className="opacity-50">[{idx}]</span>
                          <span>
                            {line.split(`记录：[${id}]`)[0]}
                            <button onClick={() => onOpenReplay(id)} className="text-blue-500 underline hover:text-blue-700">记录：[{id}]</button>
                            {line.split(`记录：[${id}]`)[1]}
                          </span>
                        </div>
                      )
                    }
                    return (
                      <div key={idx} className="text-[#8B7E66] flex gap-2">
                        <span className="opacity-50">[{idx}]</span>
                        <span>{line}</span>
                      </div>
                    )
                 })}
               </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
