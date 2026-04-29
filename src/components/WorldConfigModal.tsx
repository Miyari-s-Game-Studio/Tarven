import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Settings2 } from 'lucide-react';
import { defaultWorldConfig, useGameStore } from '../store/gameStore';

interface WorldConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function WorldConfigModal({ isOpen, onClose }: WorldConfigModalProps) {
  const { worldConfig, updateWorldConfig } = useGameStore();
  const [era, setEra] = useState(worldConfig.era);
  const [tavernDescription, setTavernDescription] = useState(worldConfig.tavernDescription);
  const [rentPrice, setRentPrice] = useState(worldConfig.rentPrice.toString());

  useEffect(() => {
    if (!isOpen) return;
    setEra(worldConfig.era);
    setTavernDescription(worldConfig.tavernDescription);
    setRentPrice(worldConfig.rentPrice.toString());
  }, [isOpen, worldConfig]);

  const handleSave = () => {
    const parsedRent = Number(rentPrice);

    updateWorldConfig({
      era: era.trim() || defaultWorldConfig.era,
      tavernDescription: tavernDescription.trim() || defaultWorldConfig.tavernDescription,
      rentPrice: Number.isFinite(parsedRent) ? Math.max(0, Math.round(parsedRent)) : defaultWorldConfig.rentPrice,
    });
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-120 flex items-center justify-center p-4">
          <motion.button
            type="button"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
          />

          <motion.div
            initial={{ scale: 0.96, opacity: 0, y: 12 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0, y: 12 }}
            className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-[#8B7E66]/30 bg-[#FDF8F1] shadow-2xl"
          >
            <div className="flex items-center gap-2 border-b border-[#4A4A35] bg-[#5A5A40] px-4 py-3 text-white">
              <Settings2 size={18} />
              <div>
                <h2 className="text-sm font-bold">世界观与酒馆设定</h2>
                <p className="mt-0.5 text-[11px] text-[#E6D5B8]">这些内容会进入酒馆聊天 AI 的全局背景。</p>
              </div>
            </div>

            <div className="space-y-4 p-4 text-[#4A3B28]">
              <label className="block space-y-1.5">
                <span className="text-sm font-bold">世界时代设定</span>
                <textarea
                  value={era}
                  onChange={(e) => setEra(e.target.value)}
                  rows={4}
                  placeholder="例如：帝国衰落后的群雄割据时代，冒险者与遗迹猎人活跃于大陆各地。"
                  className="w-full rounded-xl border border-[#DCCBB5] bg-white px-3 py-2 text-sm leading-relaxed outline-none transition-colors focus:border-[#5A5A40]"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-sm font-bold">酒馆设定</span>
                <textarea
                  value={tavernDescription}
                  onChange={(e) => setTavernDescription(e.target.value)}
                  rows={4}
                  placeholder="例如：酒馆兼营住宿、疗养、情报交换与战利品收购，常有探索归来的旅人短住。"
                  className="w-full rounded-xl border border-[#DCCBB5] bg-white px-3 py-2 text-sm leading-relaxed outline-none transition-colors focus:border-[#5A5A40]"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-sm font-bold">每日房租价格</span>
                <div className="flex items-center gap-2 rounded-xl border border-[#DCCBB5] bg-white px-3 py-2 focus-within:border-[#5A5A40]">
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={rentPrice}
                    onChange={(e) => setRentPrice(e.target.value)}
                    className="w-full bg-transparent text-sm outline-none"
                  />
                  <span className="text-sm font-bold text-[#8B7E66]">G / 天</span>
                </div>
              </label>

              <div className="rounded-xl border border-[#DCCBB5] bg-[#E6D5B8]/30 px-3 py-3 text-sm text-[#5A5A40]">
                <div className="font-bold">当前酒馆房间上限：{worldConfig.roomCapacity}</div>
                <p className="mt-1 text-xs text-[#8B7E66]">房间上限需要在酒馆大厅中使用金币扩建，保存世界设定不会直接修改容量。</p>
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-[#8B7E66]/10 bg-[#E6D5B8]/30 p-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded px-4 py-2 text-sm font-bold text-[#5A5A40] transition-colors hover:bg-[#8B7E66]/10"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="rounded bg-[#8B7E66] px-4 py-2 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#6A5A40]"
              >
                保存
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}


