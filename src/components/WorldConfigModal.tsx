import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Download, Save, Settings2, Upload } from 'lucide-react';
import { defaultWorldConfig, useGameStore } from '../store/gameStore';
import { useUiStore } from '../store/uiStore';

interface WorldConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type SettingsTab = 'world' | 'save';

export function WorldConfigModal({ isOpen, onClose }: WorldConfigModalProps) {
  const {
    worldConfig,
    updateWorldConfig,
    activeSaveSlotId,
    saveSlots,
    createSaveSlot,
    switchSaveSlot,
    renameSaveSlot,
    deleteSaveSlot,
    duplicateSaveSlot,
    exportCurrentLibrary,
    importLibraryToCurrentSave,
  } = useGameStore();
  const { showAlert, showConfirm } = useUiStore();
  const [era, setEra] = useState(worldConfig.era);
  const [tavernDescription, setTavernDescription] = useState(worldConfig.tavernDescription);
  const [rentPrice, setRentPrice] = useState(worldConfig.rentPrice.toString());
  const [newSlotName, setNewSlotName] = useState('');
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [editingSlotName, setEditingSlotName] = useState('');
  const [importText, setImportText] = useState('');
  const [activeTab, setActiveTab] = useState<SettingsTab>('world');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const slotList = useMemo(
    () => Object.values(saveSlots).sort((a, b) => b.updatedAt - a.updatedAt),
    [saveSlots]
  );

  useEffect(() => {
    if (!isOpen) return;
    setEra(worldConfig.era);
    setTavernDescription(worldConfig.tavernDescription);
    setRentPrice(worldConfig.rentPrice.toString());
    setEditingSlotId(null);
    setEditingSlotName('');
    setImportText('');
    setActiveTab('world');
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

  const handleCreateSlot = async () => {
    createSaveSlot(newSlotName);
    setNewSlotName('');
    await showAlert('已创建并切换到新存档。', '存档');
  };

  const handleExportLibrary = () => {
    const text = exportCurrentLibrary();
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `library_${activeSaveSlotId}_${Date.now()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleImportLibraryText = async () => {
    const result = importLibraryToCurrentSave(importText);
    await showAlert(result.message, result.success ? '导入成功' : '导入失败');
    if (result.success) {
      setImportText('');
    }
  };

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setImportText(text);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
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
                <h2 className="text-sm font-bold">设置</h2>
                <p className="mt-0.5 text-[11px] text-[#E6D5B8]">这些内容会进入酒馆聊天 AI 的全局背景。</p>
              </div>
            </div>

            <div className="space-y-4 p-4 text-[#4A3B28]">
              <div className="flex rounded-xl border border-[#DCCBB5] bg-[#E6D5B8]/30 p-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('world')}
                  className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
                    activeTab === 'world' ? 'bg-white text-[#4A3B28] shadow-sm' : 'text-[#8B7E66] hover:text-[#5A5A40]'
                  }`}
                >
                  设定
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('save')}
                  className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
                    activeTab === 'save' ? 'bg-white text-[#4A3B28] shadow-sm' : 'text-[#8B7E66] hover:text-[#5A5A40]'
                  }`}
                >
                  存档与图鉴
                </button>
              </div>

              {activeTab === 'world' && (
                <>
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
                </>
              )}

              {activeTab === 'save' && (
                <>
                  <section className="space-y-2 rounded-xl border border-[#DCCBB5] bg-white/70 p-3">
                <div className="flex items-center gap-2 text-sm font-bold text-[#4A3B28]">
                  <Save size={15} />
                  存档管理
                </div>

                <div className="flex gap-2">
                  <input
                    value={newSlotName}
                    onChange={(e) => setNewSlotName(e.target.value)}
                    placeholder="新存档名称（可选）"
                    className="w-full rounded-lg border border-[#DCCBB5] bg-white px-3 py-2 text-sm outline-none focus:border-[#5A5A40]"
                  />
                  <button
                    type="button"
                    onClick={handleCreateSlot}
                    className="rounded-lg bg-[#8B7E66] px-3 py-2 text-xs font-bold text-white hover:bg-[#6A5A40]"
                  >
                    新建
                  </button>
                </div>

                <div className="max-h-40 space-y-2 overflow-y-auto pr-1">
                  {slotList.map((slot) => {
                    const isActive = slot.id === activeSaveSlotId;
                    return (
                      <div key={slot.id} className="rounded-lg border border-[#DCCBB5] bg-[#FDF8F1] p-2">
                        <div className="flex items-center justify-between gap-2">
                          {editingSlotId === slot.id ? (
                            <input
                              value={editingSlotName}
                              onChange={(e) => setEditingSlotName(e.target.value)}
                              className="w-full rounded border border-[#DCCBB5] bg-white px-2 py-1 text-xs outline-none focus:border-[#5A5A40]"
                            />
                          ) : (
                            <div className="text-xs font-bold text-[#4A3B28]">
                              {slot.name} {isActive ? '（当前）' : ''}
                            </div>
                          )}
                          <div className="flex items-center gap-1">
                            {!isActive && (
                              <button
                                type="button"
                                onClick={() => switchSaveSlot(slot.id)}
                                className="rounded bg-[#E6D5B8] px-2 py-1 text-[10px] font-bold text-[#5A5A40] hover:bg-[#DCCBB5]"
                              >
                                切换
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSlotId(slot.id);
                                setEditingSlotName(slot.name);
                              }}
                              className="rounded bg-[#E6D5B8] px-2 py-1 text-[10px] font-bold text-[#5A5A40] hover:bg-[#DCCBB5]"
                            >
                              重命名
                            </button>
                            <button
                              type="button"
                              onClick={() => duplicateSaveSlot(slot.id)}
                              className="rounded bg-[#E6D5B8] px-2 py-1 text-[10px] font-bold text-[#5A5A40] hover:bg-[#DCCBB5]"
                            >
                              复制
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!(await showConfirm('确认删除该存档吗？至少保留一个存档。', '删除存档'))) return;
                                const deleted = deleteSaveSlot(slot.id);
                                if (!deleted) {
                                  await showAlert('删除失败：请至少保留一个存档。', '删除失败');
                                }
                              }}
                              className="rounded bg-rose-100 px-2 py-1 text-[10px] font-bold text-rose-700 hover:bg-rose-200"
                            >
                              删除
                            </button>
                          </div>
                        </div>
                        {editingSlotId === slot.id && (
                          <div className="mt-2 flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSlotId(null);
                                setEditingSlotName('');
                              }}
                              className="rounded px-2 py-1 text-[10px] font-bold text-[#8B7E66] hover:bg-[#DCCBB5]/40"
                            >
                              取消
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const renamed = renameSaveSlot(slot.id, editingSlotName);
                                if (!renamed) {
                                  await showAlert('重命名失败：名称不能为空。', '重命名失败');
                                  return;
                                }
                                setEditingSlotId(null);
                                setEditingSlotName('');
                              }}
                              className="rounded bg-[#8B7E66] px-2 py-1 text-[10px] font-bold text-white hover:bg-[#6A5A40]"
                            >
                              保存名称
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                  </section>

                  <section className="space-y-2 rounded-xl border border-[#DCCBB5] bg-white/70 p-3">
                <div className="text-sm font-bold text-[#4A3B28]">图鉴导入 / 导出（当前存档）</div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleExportLibrary}
                    className="inline-flex items-center gap-1 rounded bg-[#8B7E66] px-3 py-2 text-xs font-bold text-white hover:bg-[#6A5A40]"
                  >
                    <Download size={14} /> 导出图鉴
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded bg-[#E6D5B8] px-3 py-2 text-xs font-bold text-[#5A5A40] hover:bg-[#DCCBB5]"
                  >
                    <Upload size={14} /> 读取文件
                  </button>
                  <input ref={fileInputRef} type="file" accept="application/json" className="hidden" onChange={handleImportFile} />
                </div>
                <textarea
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  rows={5}
                  placeholder="粘贴图鉴 JSON，或点击“读取文件”后再导入"
                  className="w-full rounded-lg border border-[#DCCBB5] bg-white px-3 py-2 text-xs font-mono outline-none focus:border-[#5A5A40]"
                />
                <button
                  type="button"
                  onClick={handleImportLibraryText}
                  disabled={!importText.trim()}
                  className="rounded bg-[#5A5A40] px-3 py-2 text-xs font-bold text-white hover:bg-[#4A4A35] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  导入到当前存档
                </button>
                  </section>
                </>
              )}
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
                onClick={activeTab === 'world' ? handleSave : onClose}
                className="rounded bg-[#8B7E66] px-4 py-2 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#6A5A40]"
              >
                {activeTab === 'world' ? '保存' : '关闭'}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}


