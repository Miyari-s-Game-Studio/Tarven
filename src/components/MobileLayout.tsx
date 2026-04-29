import { LucideIcon, Moon, Coins } from 'lucide-react';
import React, { ReactNode, useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { useUiStore } from '../store/uiStore';
import { archiveCharacterChats } from '../services/chatArchiveService';
import { generateWorkshopWorkLog } from '../services/aiService';
import { WorldConfigModal } from './WorldConfigModal';

interface MobileLayoutProps {
  children: ReactNode;
  tabs: { id: string; label: string; icon: LucideIcon }[];
  activeTab: string;
  onTabChange: (id: string) => void;
}

export function MobileLayout({ children, tabs, activeTab, onTabChange }: MobileLayoutProps) {
  const { gold, currentDay, advanceDay, characters, chatHistory, clearChatHistory, addChatArchive, addWorkshopLog, worldConfig } = useGameStore();
  const { showConfirm, showAlert } = useUiStore();
  const [isEndingDay, setIsEndingDay] = useState(false);
  const [isWorldConfigOpen, setIsWorldConfigOpen] = useState(false);
  const rentPrice = worldConfig.rentPrice;
  const roomCapacity = worldConfig.roomCapacity;
  const residentCount = Object.values(characters).filter(char => char.isInTavern && !char.activeTask).length;

  const handleEndDay = async () => {
    if (isEndingDay) return;

    if (!(await showConfirm(`确定要结束今天吗？\n酒馆大厅中的角色将每人扣除 ${rentPrice}G 房租（如果付不起会掉好感），并在结算后自动安排可出发角色进行远征。`))) {
      return;
    }

    setIsEndingDay(true);
    try {
      const tavernCharacterIds = Object.values(characters)
        .filter(char => char.isInTavern && (char.state === 'idle' || char.state === 'resting') && !char.activeTask)
        .map(char => char.id);

      await archiveCharacterChats({
        characterIds: tavernCharacterIds,
        characters,
        chatHistory,
        addChatArchive,
        clearChatHistory,
        trigger: 'endOfDay',
      });

      const result = await advanceDay();
      const updatedStore = useGameStore.getState();
      const updatedCharacters = updatedStore.characters;
      const updatedWorkshops = updatedStore.workshops;
      const settledDay = Math.max(1, updatedStore.currentDay - 1);

      for (const workshop of Object.values(updatedWorkshops)) {
        for (const charId of workshop.assignedCharacterIds) {
          const character = updatedCharacters[charId];
          if (!character) continue;
          const content = await generateWorkshopWorkLog({
            characterName: character.name,
            workshopName: workshop.name,
            workshopEnvironment: workshop.environmentDescription,
            workshopWorkDescription: workshop.workDescription,
            day: settledDay,
          });
          addWorkshopLog(workshop.id, {
            id: `worklog_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            workshopId: workshop.id,
            workshopName: workshop.name,
            characterId: charId,
            characterName: character.name,
            day: settledDay,
            content,
            timestamp: Date.now(),
          });
        }
      }

      const updatedRoomCapacity = updatedStore.worldConfig.roomCapacity;
      const updatedResidentCount = Object.values(updatedCharacters).filter(char => char.isInTavern && !char.activeTask).length;
      const arrivingResidents = result.tavernCharacterIds
        .map(id => updatedCharacters[id])
        .filter((char): char is (typeof updatedCharacters)[string] => Boolean(char));
      const residentNames = Object.values(updatedCharacters)
        .filter(char => char.isInTavern)
        .map(char => char.name);
      const summaryLines: string[] = [];
      const departingExplorers = result.departingExplorationIds
        .map(id => updatedCharacters[id])
        .filter((char): char is (typeof updatedCharacters)[string] => Boolean(char));

      if (arrivingResidents.length > 0) {
        summaryLines.push(`明天将新增入住酒馆的角色：\n${arrivingResidents.map(char => `• ${char.name}（随身金币 ${char.gold || 0}G）`).join('\n')}`);
        summaryLines.push(`房间使用情况：${updatedResidentCount} / ${updatedRoomCapacity}`);
      } else if (residentNames.length > 0) {
        summaryLines.push(updatedResidentCount >= updatedRoomCapacity
          ? `明天没有新的角色入住。\n酒馆房间已住满（${updatedResidentCount} / ${updatedRoomCapacity}），现有住客名单：${residentNames.join('、')}`
          : `明天没有新的角色入住。\n现有住客名单保持不变：${residentNames.join('、')}`);
      } else {
        summaryLines.push('明天还没有新的角色入住酒馆。');
      }

      if (departingExplorers.length > 0) {
        summaryLines.push(`今晚自动出发远征：${departingExplorers.map(char => char.name).join('、')}`);
      } else {
        summaryLines.push('今晚没有可出发的远征队。');
      }


      await showAlert(summaryLines.join('\n\n'), '日终结算');
    } finally {
      setIsEndingDay(false);
    }
  };

  return (
    <div className="flex flex-col h-screen max-h-screen bg-[#FDF8F1] text-[#4A3B28] font-sans mx-auto max-w-md overflow-hidden relative shadow-2xl">
      <WorldConfigModal isOpen={isWorldConfigOpen} onClose={() => setIsWorldConfigOpen(false)} />

      {/* Top Navigation Header */}
      <header className="h-16 bg-[#5A5A40] text-white flex items-center justify-between px-4 shadow-md shrink-0 border-b border-[#4A4A35]">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setIsWorldConfigOpen(true)}
            className="w-8 h-8 bg-[#8B7E66] rounded-full flex items-center justify-center border-2 border-white/20 transition-colors hover:bg-[#9B8C72]"
            title="编辑世界观与酒馆设定"
          >
            <span className="text-sm shadow-sm">🍷</span>
          </button>
          <div>
            <h1 className="text-sm font-bold tracking-tight">幻境酒馆 (第{currentDay}天)</h1>
            <div className="flex items-center gap-3 text-[#E6D5B8] text-xs mt-0.5 font-mono">
              <span>租金 {rentPrice}G/天</span>
              <span className="opacity-60">|</span>
              <span>房间 {residentCount}/{roomCapacity}</span>
              <span className="opacity-60">|</span>
              <div className="flex items-center gap-1">
                <Coins size={12} />
                {gold} G
              </div>
            </div>
          </div>
        </div>
        <button
           onClick={handleEndDay}
           disabled={isEndingDay}
           className="bg-[#8B7E66] hover:bg-[#6A5A40] text-white p-1.5 rounded-full transition-colors flex items-center gap-1 text-xs px-3 font-bold disabled:opacity-60 disabled:cursor-not-allowed"
        >
          <Moon size={14} />
          {isEndingDay ? '结算中...' : '结束'}
        </button>
      </header>
      
      {/* Content Area */}
      <main className="flex-1 overflow-hidden relative">
        <div className="absolute inset-0 overflow-y-auto pb-16">
          {children}
        </div>
      </main>

      {/* Bottom Navigation */}
      <nav className="absolute bottom-0 left-0 right-0 h-16 bg-[#F5F2ED] border-t border-[#DCCBB5] flex justify-around items-center px-2 z-50">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => onTabChange(tab.id)}
              className={`flex flex-col items-center justify-center w-16 h-full transition-transform group gap-1 ${
                isActive ? 'text-[#4A3B28]' : 'text-[#8B7E66] hover:text-[#5A5A40]'
              }`}
            >
              <Icon size={24} className={`transition-transform ${isActive ? 'scale-110' : 'group-hover:scale-110'}`} />
              <span className={`text-[11px] font-bold ${isActive ? 'text-[#4A3B28]' : 'text-[#8B7E66]'}`}>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
