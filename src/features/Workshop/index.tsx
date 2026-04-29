import React, { useMemo, useState } from 'react';
import { calcWorkshopCreationCost, calcWorkshopDailyIncome, useGameStore } from '../../store/gameStore';
import { useUiStore } from '../../store/uiStore';
import { TavernWorkshop } from '../../game/types';
import { generateWorkshopInspection } from '../../services/aiService';

type WorkshopFormState = {
  name: string;
  environmentDescription: string;
  workDescription: string;
  maxWorkers: string;
  dailyWage: string;
  extraInvestment: string;
};

const defaultWorkshopForm: WorkshopFormState = {
  name: '',
  environmentDescription: '',
  workDescription: '',
  maxWorkers: '',
  dailyWage: '',
  extraInvestment: '',
};

const parsePositiveInt = (value: string, fallback: number) => {
  const parsed = Math.round(Number(value));
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return parsed;
};

const parseNonNegativeInt = (value: string, fallback: number) => {
  const parsed = Math.round(Number(value));
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return parsed;
};

export function Workshop() {
  const {
    workshops,
    characters,
    worldConfig,
    createWorkshop,
    updateWorkshop,
    deleteWorkshop,
    unassignCharacterFromWorkshop,
    workshopLogs,
    addWorkshopInspection,
  } = useGameStore();
  const { showAlert, showConfirm } = useUiStore();

  const [activeTab, setActiveTab] = useState<'list' | 'editor'>('list');
  const [editingWorkshopId, setEditingWorkshopId] = useState<string | null>(null);
  const [form, setForm] = useState<WorkshopFormState>(defaultWorkshopForm);

  const workshopList = Object.values(workshops || {});
  const [inspectingWorkshopId, setInspectingWorkshopId] = useState<string | null>(null);

  const normalizedForm = useMemo(() => {
    return {
      name: form.name.trim(),
      environmentDescription: form.environmentDescription.trim(),
      workDescription: form.workDescription.trim(),
      maxWorkers: parsePositiveInt(form.maxWorkers, 2),
      dailyWage: parsePositiveInt(form.dailyWage, 10),
      extraInvestment: parseNonNegativeInt(form.extraInvestment, 0),
    };
  }, [form]);

  const workshopPreview: TavernWorkshop = useMemo(() => ({
    id: 'preview',
    name: normalizedForm.name || '新工作间',
    environmentDescription: normalizedForm.environmentDescription,
    workDescription: normalizedForm.workDescription,
    maxWorkers: normalizedForm.maxWorkers,
    dailyWage: normalizedForm.dailyWage,
    extraInvestment: normalizedForm.extraInvestment,
    assignedCharacterIds: new Array(normalizedForm.maxWorkers).fill('preview-worker'),
    createdDay: 1,
  }), [normalizedForm]);

  const creationCostPreview = calcWorkshopCreationCost(workshopPreview, worldConfig);
  const incomePreview = calcWorkshopDailyIncome(workshopPreview, worldConfig);

  const resetForm = () => {
    setEditingWorkshopId(null);
    setForm(defaultWorkshopForm);
  };

  const startEdit = (workshop: TavernWorkshop) => {
    setEditingWorkshopId(workshop.id);
    setForm({
      name: workshop.name,
      environmentDescription: workshop.environmentDescription,
      workDescription: workshop.workDescription,
      maxWorkers: String(workshop.maxWorkers),
      dailyWage: String(workshop.dailyWage),
      extraInvestment: String(workshop.extraInvestment),
    });
    setActiveTab('editor');
  };

  const handleSubmit = async () => {
    if (!normalizedForm.name) {
      await showAlert('请先填写工作间名称。', '缺少信息');
      return;
    }

    if (editingWorkshopId) {
      updateWorkshop(editingWorkshopId, normalizedForm);
      await showAlert('工作间信息已更新。', '修改完成');
      resetForm();
      setActiveTab('list');
      return;
    }

    const confirmed = await showConfirm(
      `创建「${normalizedForm.name}」预计花费 ${creationCostPreview}G。\n预计满员日收入约 ${incomePreview}G。是否继续？`,
      '创建工作间'
    );
    if (!confirmed) return;

    const result = createWorkshop(normalizedForm);
    if (!result.success) {
      await showAlert(result.message, '创建失败');
      return;
    }

    await showAlert(result.message, '创建成功');
    resetForm();
    setActiveTab('list');
  };

  const handleDelete = async (workshop: TavernWorkshop) => {
    const confirmed = await showConfirm(`确认拆除工作间「${workshop.name}」吗？在岗角色会被撤下岗位。`, '拆除工作间');
    if (!confirmed) return;
    deleteWorkshop(workshop.id);
  };

  const handleUnassign = async (workshop: TavernWorkshop, charId: string) => {
    const result = unassignCharacterFromWorkshop(charId, workshop.id);
    if (!result.success) await showAlert(result.message, '撤下失败');
  };

  const handleInspectWorkshop = async (workshop: TavernWorkshop) => {
    if (inspectingWorkshopId) return;
    setInspectingWorkshopId(workshop.id);
    try {
      const assignedNames = workshop.assignedCharacterIds
        .map(id => characters[id]?.name)
        .filter((name): name is string => Boolean(name));
      const recentLogs = (workshopLogs?.[workshop.id] || []).slice(-3).map(entry => entry.content);
      const content = await generateWorkshopInspection({
        workshopName: workshop.name,
        workshopEnvironment: workshop.environmentDescription,
        workshopWorkDescription: workshop.workDescription,
        workers: assignedNames,
        recentLogs,
        day: useGameStore.getState().currentDay,
      });

      addWorkshopInspection(workshop.id, {
        id: `inspect_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        workshopId: workshop.id,
        workshopName: workshop.name,
        day: useGameStore.getState().currentDay,
        content,
        timestamp: Date.now(),
      });

      await showAlert(content, `检视：${workshop.name}`);
    } finally {
      setInspectingWorkshopId(null);
    }
  };

  return (
    <div className="p-4 h-full relative space-y-4">
      <header className="flex justify-between items-center">
        <div>
          <h1 className="text-xl font-bold text-[#4A3B28]">工作间管理</h1>
          <p className="text-xs text-[#8B7E66] mt-1">查看在岗情况，并创建或调整工作间配置。</p>
        </div>
      </header>

      <section className="inline-flex rounded-xl border border-[#DCCBB5] bg-white/60 p-1 shadow-sm">
        <button
          type="button"
          onClick={() => setActiveTab('list')}
          className={`px-4 py-2 rounded-lg text-sm font-bold transition-colors ${activeTab === 'list' ? 'bg-[#5A5A40] text-white' : 'text-[#6D5D45] hover:bg-white/70'}`}
        >
          查看工作间
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('editor')}
          className={`px-4 py-2 rounded-lg text-sm font-bold transition-colors ${activeTab === 'editor' ? 'bg-[#5A5A40] text-white' : 'text-[#6D5D45] hover:bg-white/70'}`}
        >
          {editingWorkshopId ? '编辑工作间' : '创建工作间'}
        </button>
      </section>

      {activeTab === 'list' && (
        <section className="rounded-2xl border border-[#DCCBB5] bg-white/60 p-4 space-y-3 shadow-sm">
          {workshopList.length === 0 ? (
            <p className="text-sm text-[#8B7E66]">还没有工作间，切到“创建工作间”先建一个吧。</p>
          ) : workshopList.map((workshop) => {
            const currentWorkers = workshop.assignedCharacterIds.length;
            const estimatedIncome = calcWorkshopDailyIncome(workshop, worldConfig);
            const assignedNames = workshop.assignedCharacterIds.map(id => characters[id]?.name || id);

            return (
              <div key={workshop.id} className="rounded-xl border border-[#DCCBB5] bg-white/70 p-3 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-[#4A3B28]">{workshop.name}</p>
                    <p className="text-xs text-[#8B7E66]">在岗 {currentWorkers}/{workshop.maxWorkers}，日工资 {workshop.dailyWage}G，日收入估算 {estimatedIncome}G</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleInspectWorkshop(workshop)}
                      disabled={inspectingWorkshopId === workshop.id}
                      className="text-xs px-2 py-1 rounded border border-[#DCCBB5] text-[#6D5D45] hover:bg-white disabled:opacity-60"
                    >
                      {inspectingWorkshopId === workshop.id ? '检视中...' : '玩家检视'}
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(workshop)}
                      className="text-xs px-2 py-1 rounded border border-[#DCCBB5] text-[#6D5D45] hover:bg-white"
                    >
                      编辑
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(workshop)}
                      className="text-xs px-2 py-1 rounded border border-red-300 text-red-600 hover:bg-red-50"
                    >
                      删除
                    </button>
                  </div>
                </div>

                <p className="text-xs text-[#5A5A40]">环境：{workshop.environmentDescription || '未设置'}</p>
                <p className="text-xs text-[#5A5A40]">工作：{workshop.workDescription || '未设置'}</p>
                <p className="text-xs text-[#5A5A40]">人员情况：{assignedNames.length > 0 ? assignedNames.join('、') : '暂无在岗成员'}</p>
                {workshop.assignedCharacterIds.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {workshop.assignedCharacterIds.map((charId) => (
                      <button
                        key={`${workshop.id}_${charId}`}
                        type="button"
                        onClick={() => handleUnassign(workshop, charId)}
                        className="text-[11px] px-2 py-1 rounded-full border bg-[#5A5A40] text-white border-[#5A5A40]"
                      >
                        撤下 {characters[charId]?.name || charId}
                      </button>
                    ))}
                  </div>
                )}

                <div className="rounded-xl border border-[#DCCBB5] bg-white/60 p-2 space-y-1">
                  <p className="text-[11px] text-[#8B7E66] font-bold">最近工作记录</p>
                  {(workshopLogs?.[workshop.id] || []).slice(-3).reverse().map((entry) => (
                    <p key={entry.id} className="text-[11px] text-[#5A5A40] leading-relaxed">第{entry.day}天 · {entry.characterName}：{entry.content}</p>
                  ))}
                  {(workshopLogs?.[workshop.id] || []).length === 0 && (
                    <p className="text-[11px] text-[#8B7E66]">暂无记录，完成一次日终结算后会自动生成。</p>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {activeTab === 'editor' && (
        <section className="rounded-2xl border border-[#DCCBB5] bg-white/60 p-4 space-y-4 shadow-sm">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="text-xs font-bold text-[#5A5A40] space-y-1 md:col-span-2">
              <span>工作间名称</span>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm(prev => ({ ...prev, name: e.target.value }))}
                placeholder="例如：调酒台"
                className="w-full bg-white border border-[#DCCBB5] rounded-xl px-3 py-2 text-sm"
              />
            </label>

            <label className="text-xs font-bold text-[#5A5A40] space-y-1">
              <span>最大工作人数</span>
              <input
                type="number"
                min={1}
                value={form.maxWorkers}
                onChange={(e) => setForm(prev => ({ ...prev, maxWorkers: e.target.value }))}
                placeholder="默认 2"
                className="w-full bg-white border border-[#DCCBB5] rounded-xl px-3 py-2 text-sm"
              />
            </label>

            <label className="text-xs font-bold text-[#5A5A40] space-y-1">
              <span>每日工资（G）</span>
              <input
                type="number"
                min={1}
                value={form.dailyWage}
                onChange={(e) => setForm(prev => ({ ...prev, dailyWage: e.target.value }))}
                placeholder="默认 10"
                className="w-full bg-white border border-[#DCCBB5] rounded-xl px-3 py-2 text-sm"
              />
            </label>

            <label className="text-xs font-bold text-[#5A5A40] space-y-1 md:col-span-2">
              <span>额外投入（G）</span>
              <input
                type="number"
                min={0}
                value={form.extraInvestment}
                onChange={(e) => setForm(prev => ({ ...prev, extraInvestment: e.target.value }))}
                placeholder="默认 0"
                className="w-full bg-white border border-[#DCCBB5] rounded-xl px-3 py-2 text-sm"
              />
            </label>

            <label className="text-xs font-bold text-[#5A5A40] space-y-1 md:col-span-2">
              <span>环境描述</span>
              <textarea
                value={form.environmentDescription}
                onChange={(e) => setForm(prev => ({ ...prev, environmentDescription: e.target.value }))}
                placeholder="描述这个工作间的氛围、设施和环境"
                className="w-full bg-white border border-[#DCCBB5] rounded-xl px-3 py-2 text-sm min-h-20"
              />
            </label>

            <label className="text-xs font-bold text-[#5A5A40] space-y-1 md:col-span-2">
              <span>工作内容描述</span>
              <textarea
                value={form.workDescription}
                onChange={(e) => setForm(prev => ({ ...prev, workDescription: e.target.value }))}
                placeholder="描述角色在这里负责的工作内容"
                className="w-full bg-white border border-[#DCCBB5] rounded-xl px-3 py-2 text-sm min-h-20"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-3 items-center text-xs font-bold text-[#5A5A40]">
            <span className="bg-[#F5E7B8] border border-[#E4D39A] px-3 py-1 rounded-full">
              {editingWorkshopId ? '修改后' : '创建'}费用预估：{creationCostPreview}G
            </span>
            <span className="bg-[#E6F1DA] border border-[#C7E0B0] px-3 py-1 rounded-full">满员日收入预估：{incomePreview}G</span>
            <button
              type="button"
              onClick={handleSubmit}
              className="px-4 py-1.5 rounded-full bg-[#5A5A40] text-white hover:bg-[#4A4A35]"
            >
              {editingWorkshopId ? '保存修改' : '创建工作间'}
            </button>
            {editingWorkshopId && (
              <button
                type="button"
                onClick={resetForm}
                className="px-4 py-1.5 rounded-full border border-[#DCCBB5] text-[#6D5D45] hover:bg-white"
              >
                取消编辑
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

