import React, { useState } from 'react';
import { MobileLayout } from './components/MobileLayout';
import { Tavern } from './features/Tavern';
import { Explore } from './features/Explore';
import { Library } from './features/Library';
import { History as HistoryTab } from './features/History';
import { ReplayList } from './features/ReplayList';
import { ReplayViewer } from './features/ReplayViewer';
import { GlobalModal } from './components/GlobalModal';
import { Home, Compass, Book, Clock, Video, BookOpen } from 'lucide-react';
// GameLoop removed

export default function App() {
  const [activeTab, setActiveTab] = useState('tavern');
  const [activeReplayId, setActiveReplayId] = useState<string | null>(null);

  const tabs = [
    { id: 'tavern', label: '大厅', icon: Home },
    { id: 'explore', label: '远征', icon: Compass },
    { id: 'library', label: '图鉴', icon: Book },
    { id: 'history', label: '物语', icon: Clock },
  ];

  if (activeReplayId) {
    return (
      <div className="flex justify-center items-center h-screen bg-[#2A2A2A] text-gray-900 font-sans">
        <div className="w-full h-full max-w-md bg-[#F5F2ED] shadow-2xl relative flex flex-col overflow-hidden">
          <ReplayViewer replayId={activeReplayId} onBack={() => setActiveReplayId(null)} />
        </div>
      </div>
    );
  }

  return (
    <>
      <GlobalModal />
      <MobileLayout tabs={tabs} activeTab={activeTab} onTabChange={setActiveTab}>
        {activeTab === 'tavern' && <Tavern onOpenReplay={setActiveReplayId} />}
        {activeTab === 'explore' && <Explore onOpenReplay={setActiveReplayId} />}
        {activeTab === 'library' && <Library />}
        {activeTab === 'history' && <HistoryTab />}
      </MobileLayout>
    </>
  );
}
