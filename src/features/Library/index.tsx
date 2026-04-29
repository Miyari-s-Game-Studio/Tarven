import React, { useRef, useState } from 'react';
import { defaultCharacterAppearance, useGameStore } from '../../store/gameStore';
import { useUiStore } from '../../store/uiStore';
import { 
  generateCharacterFromImage, generateMonsterFromImage, generateStatusFromImage, 
  generateCharacterFromText, generateMonsterFromText, generateStatusFromText,
  generateItemFromText,
  generateImageForEntity,
  generateCharacterPortraitSet,
  fileToBase64,
  generateUniqueCharacterSeed,
} from '../../services/aiService';
import { Upload, User, Ghost, Zap, Type as TypeIcon, Backpack, Edit2, Trash2, X, Settings, Sparkles } from 'lucide-react';
import { Character, Monster, StatusEffect, Item } from '../../game/types';

type LibraryTab = 'character' | 'monster' | 'status' | 'item';
type CreateMode = 'image' | 'text';

export function Library() {
  const { characters, monsters, statuses, items, worldConfig, addCharacter, updateCharacter, deleteCharacter, addMonster, updateMonster, deleteMonster, addStatus, updateStatus, deleteStatus, addItem, updateItem, deleteItem } = useGameStore();
  const { showAlert, showConfirm } = useUiStore();
  const [activeTab, setActiveTab] = useState<LibraryTab>('character');
  const [createMode, setCreateMode] = useState<CreateMode>('image');
  const [editingEntity, setEditingEntity] = useState<{ type: LibraryTab, id: string, data: string } | null>(null);
  const [modifyingMonsterId, setModifyingMonsterId] = useState<string | null>(null);
  
  const [inputTextName, setInputTextName] = useState('');
  const [inputTextDesc, setInputTextDesc] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const createCharacterFromSeed = async (name: string, description: string) => {
    const generatedData = await generateCharacterFromText(name, description, worldConfig);
    const portraitName = generatedData.name || name;
    const portraitDescription = generatedData.description || description;
    const portraitSet = await generateCharacterPortraitSet(portraitName, portraitDescription, generatedData.appearance);
    const fallbackPortraitUrl = `https://api.dicebear.com/7.x/adventurer/svg?seed=${encodeURIComponent(name + description)}`;
    const normalizedPortraitSet = {
      outerwear: portraitSet?.outerwear || fallbackPortraitUrl,
      underwear: portraitSet?.underwear || portraitSet?.outerwear || fallbackPortraitUrl,
    };

    const newChar: Character = {
      id: `char_${Date.now()}`,
      name: portraitName,
      description: portraitDescription,
      portraitUrl: normalizedPortraitSet.outerwear,
      portraitSet: normalizedPortraitSet,
      portraitMode: 'outerwear',
      appearance: generatedData.appearance || defaultCharacterAppearance,
      isInTavern: false,
      hasVisitedTavern: false,
      maxHp: generatedData.maxHp || 100,
      hp: generatedData.hp || generatedData.maxHp || 100,
      attack: generatedData.attack || 10,
      defense: generatedData.defense || 10,
      speed: generatedData.speed || 10,
      affection: 10,
      skills: [],
      statuses: [],
      inventory: {},
      gold: 0,
      state: 'idle'
    };

    addCharacter(newChar);
    return portraitName;
  };

  const handleTextGenerate = async () => {
    if (!inputTextName.trim() || !inputTextDesc.trim()) {
      showAlert("请输入名称和描述");
      return;
    }

    setIsGenerating(true);
    try {
      if (activeTab === 'character') {
        await createCharacterFromSeed(inputTextName.trim(), inputTextDesc.trim());
      } else if (activeTab === 'monster') {
        const [generatedData, imgData] = await Promise.all([
          generateMonsterFromText(inputTextName, inputTextDesc, worldConfig),
          generateImageForEntity(inputTextName, inputTextDesc, 'monster')
        ]);
        const newMonster: Monster = {
            id: `monster_${Date.now()}`,
            name: generatedData.name || inputTextName,
            description: generatedData.description || inputTextDesc,
            imageUrl: imgData || `https://api.dicebear.com/7.x/shapes/svg?seed=${encodeURIComponent(inputTextName + inputTextDesc)}`,
            maxHp: generatedData.maxHp || 50,
            hp: generatedData.hp || 50,
            attack: generatedData.attack || 10,
            defense: generatedData.defense || 5,
            speed: generatedData.speed || 10,
            statusesToApply: [],
        };
        addMonster(newMonster);
      } else if (activeTab === 'status') {
        const [generatedData, imgData] = await Promise.all([
          generateStatusFromText(inputTextName, inputTextDesc, worldConfig),
          generateImageForEntity(inputTextName, inputTextDesc, 'status')
        ]);
        const newStatus: StatusEffect = {
            id: `status_${Date.now()}`,
            name: generatedData.name || inputTextName,
            description: generatedData.description || inputTextDesc,
            iconUrl: imgData || `https://api.dicebear.com/7.x/icons/svg?seed=${encodeURIComponent(inputTextName + inputTextDesc)}`,
            type: generatedData.type || 'debuff',
            advRemovalText: generatedData.advRemovalText || '',
        };
        addStatus(newStatus);
      } else if (activeTab === 'item') {
        const [generatedData, imgData] = await Promise.all([
          generateItemFromText(inputTextName, inputTextDesc, worldConfig),
          generateImageForEntity(inputTextName, inputTextDesc, 'item')
        ]);
        const newItem: Item = {
            id: `item_${Date.now()}`,
            name: generatedData.name || inputTextName,
            description: generatedData.description || inputTextDesc,
            imageUrl: imgData || `https://api.dicebear.com/7.x/icons/svg?seed=${encodeURIComponent(inputTextName + inputTextDesc)}`,
            type: generatedData.type || 'equipment',
            rarity: generatedData.rarity || 'common',
            statModifiers: generatedData.statModifiers
        };
        addItem(newItem);
      }

      setInputTextName('');
      setInputTextDesc('');
    } catch (e) {
      console.error(e);
      showAlert('生成失败，请检查API KEY或网络');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleAutoCharacterGenerate = async () => {
    if (activeTab !== 'character' || isGenerating) return;

    setIsGenerating(true);
    try {
      const existingCharacterSummaries = Object.values(characters).map(({ name, description }) => ({ name, description }));
      const seed = await generateUniqueCharacterSeed(existingCharacterSummaries, worldConfig);
      const generatedName = await createCharacterFromSeed(seed.name, seed.description);
      await showAlert(`已为图鉴补充新角色【${generatedName}】。`, '角色已补充');
    } catch (e) {
      console.error(e);
      showAlert('生成失败，请检查API KEY或网络');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsGenerating(true);
    try {
      const base64 = await fileToBase64(file);
      const mimeType = file.type;
      const dataUrl = `data:${mimeType};base64,${base64}`;

      if (activeTab === 'character') {
        const generatedData = await generateCharacterFromImage(base64, mimeType, worldConfig);
        const fallbackPortraitSet = {
          outerwear: dataUrl,
          underwear: dataUrl,
        };
        const generatedPortraitSet = generatedData.portraitSet;
        const normalizedPortraitSet = {
          outerwear: generatedPortraitSet?.outerwear || fallbackPortraitSet.outerwear,
          underwear: generatedPortraitSet?.underwear || generatedPortraitSet?.outerwear || fallbackPortraitSet.underwear,
        };
        const newChar: Character = {
          id: `char_${Date.now()}`,
          name: generatedData.name || '未知少女',
          description: generatedData.description || '神秘的来客',
          portraitUrl: normalizedPortraitSet.outerwear,
          portraitSet: normalizedPortraitSet,
          portraitMode: generatedData.portraitMode === 'underwear' ? 'underwear' : 'outerwear',
          appearance: generatedData.appearance || defaultCharacterAppearance,
          isInTavern: false,
          hasVisitedTavern: false,
          maxHp: generatedData.maxHp || 100,
          hp: generatedData.hp || 100,
          attack: generatedData.attack || 10,
          defense: generatedData.defense || 10,
          speed: generatedData.speed || 10,
          affection: 10,
          skills: [],
          statuses: [],
          inventory: {},
          gold: 0,
          state: 'idle'
        };
        addCharacter(newChar);
      } else if (activeTab === 'monster') {
        const generatedData = await generateMonsterFromImage(base64, mimeType, worldConfig);
        const newMonster: Monster = {
            id: `monster_${Date.now()}`,
            name: generatedData.name || '神秘怪物',
            description: generatedData.description || '未知的威胁',
            imageUrl: dataUrl,
            maxHp: generatedData.maxHp || 50,
            hp: generatedData.hp || 50,
            attack: generatedData.attack || 10,
            defense: generatedData.defense || 5,
            speed: generatedData.speed || 10,
            statusesToApply: [],
        };
        addMonster(newMonster);
      } else if (activeTab === 'status') {
        const generatedData = await generateStatusFromImage(base64, mimeType, worldConfig);
        const newStatus: StatusEffect = {
            id: `status_${Date.now()}`,
            name: generatedData.name || '未知状态',
            description: generatedData.description || '无效果',
            iconUrl: dataUrl,
            type: generatedData.type || 'debuff',
            advRemovalText: generatedData.advRemovalText || '',
        };
        addStatus(newStatus);
      }

    } catch (e) {
      console.error(e);
      showAlert('生成失败，请检查API KEY或网络');
    } finally {
      setIsGenerating(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveEdit = () => {
    if (!editingEntity) return;
    try {
      const parsed = JSON.parse(editingEntity.data);
      if (editingEntity.type === 'character') updateCharacter(editingEntity.id, parsed);
      if (editingEntity.type === 'monster') updateMonster(editingEntity.id, parsed);
      if (editingEntity.type === 'status') updateStatus(editingEntity.id, parsed);
      if (editingEntity.type === 'item') updateItem(editingEntity.id, parsed);
      setEditingEntity(null);
    } catch (e) {
      showAlert("JSON格式错误，请检查");
    }
  };

  const tabs = [
    { id: 'character', label: '角色', icon: User },
    { id: 'monster', label: '怪物', icon: Ghost },
    { id: 'status', label: '状态', icon: Zap },
    { id: 'item', label: '物品', icon: Backpack },
  ] as const;

  return (
    <div className="p-4 h-full relative flex flex-col space-y-4">
      <header>
        <h1 className="text-xl font-bold text-[#4A3B28]">万象图鉴</h1>
        <p className="text-sm text-[#8B7E66]">上传图片让AI为你生成游戏内容</p>
      </header>

      {/* Tabs */}
      <div className="flex bg-[#E6D5B8]/50 rounded-lg p-1 gap-1 border border-[#DCCBB5]">
        {tabs.map(tab => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
                <button 
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as LibraryTab)}
                  className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-md text-sm font-bold transition-all ${isActive ? 'bg-white text-[#5A5A40] shadow-sm' : 'text-[#8B7E66] hover:text-[#5A5A40]'}`}
                >
                    <Icon size={16} />
                    {tab.label}
                </button>
            )
        })}
      </div>

      {/* Creation Mode Toggle */}
      <div className="flex flex-wrap justify-center bg-white/40 p-1 rounded-full border border-[#DCCBB5] w-fit mx-auto self-center gap-1">
        <button 
          onClick={() => setCreateMode('image')}
          className={`px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1 transition-colors ${createMode === 'image' ? 'bg-[#5A5A40] text-white shadow-sm' : 'text-[#8B7E66] hover:text-[#5A5A40]'}`}
        >
          <Upload size={14} /> 图片上传
        </button>
        <button 
          onClick={() => setCreateMode('text')}
          className={`px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1 transition-colors ${createMode === 'text' ? 'bg-[#5A5A40] text-white shadow-sm' : 'text-[#8B7E66] hover:text-[#5A5A40]'}`}
        >
          <TypeIcon size={14} /> 文本输入
        </button>
        {activeTab === 'character' && (
          <button
            onClick={handleAutoCharacterGenerate}
            disabled={isGenerating}
            className="px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1 transition-colors bg-[#8B7E66] text-white shadow-sm hover:bg-[#756850] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Sparkles size={14} /> AI补充角色
          </button>
        )}
      </div>

      {/* Creation Area */}
      {createMode === 'image' ? (
      <div 
        onClick={() => !isGenerating && fileInputRef.current?.click()}
        className={`border-2 border-dashed border-[#8B7E66] rounded-2xl p-6 flex flex-col items-center justify-center gap-2 bg-white/40 transition-colors ${
          !isGenerating ? 'cursor-pointer hover:bg-white/60 hover:border-[#5A5A40]' : 'opacity-50'
        }`}
      >
        <div className={`p-3 rounded-full text-white ${isGenerating ? 'bg-[#8B7E66] animate-bounce shadow-md' : 'bg-[#DCCBB5]'}`}>
          <Upload size={24} />
        </div>
        <div className="text-center">
            <p className="text-[#5A5A40] font-bold">
                {isGenerating ? 'AI 解析中...' : `点击上传图片生成${tabs.find(t => t.id === activeTab)?.label}`}
            </p>
            <p className="text-[#8B7E66] text-xs mt-1 font-medium">支持 PNG, JPG</p>
        </div>
        <input 
          type="file" 
          accept="image/*" 
          className="hidden" 
          ref={fileInputRef}
          onChange={handleFileUpload} 
        />
      </div>
      ) : (
      <div className="border border-[#DCCBB5] rounded-2xl p-4 flex flex-col gap-3 bg-white/40">
        <input 
          type="text" 
          placeholder="名称 (例: 史莱姆)" 
          value={inputTextName}
          onChange={e => setInputTextName(e.target.value)}
          disabled={isGenerating}
          className="bg-white px-3 py-2 rounded-lg border border-[#DCCBB5] focus:outline-none focus:border-[#8B7E66] text-sm text-[#4A3B28] placeholder-[#8B7E66]/50"
        />
        <textarea 
          placeholder="描述特征 (例: 全身由绿色粘液构成的低级怪物，动作迟缓)" 
          value={inputTextDesc}
          onChange={e => setInputTextDesc(e.target.value)}
          disabled={isGenerating}
          rows={3}
          className="bg-white px-3 py-2 rounded-lg border border-[#DCCBB5] focus:outline-none focus:border-[#8B7E66] text-sm text-[#4A3B28] placeholder-[#8B7E66]/50 resize-none"
        />
        {activeTab === 'character' && (
          <p className="text-[11px] text-[#8B7E66] leading-relaxed">
            想让 AI 自动补充新角色时，可点击上方的「AI补充角色」。系统会先把现有图鉴角色的名称和描述发给 AI，再生成不重复的新角色。
          </p>
        )}
        <button 
          onClick={handleTextGenerate}
          disabled={isGenerating || !inputTextName.trim() || !inputTextDesc.trim()}
          className="bg-[#5A5A40] text-white py-2 rounded-lg font-bold disabled:opacity-50 hover:bg-[#4A4A35] transition-colors"
        >
          {isGenerating ? 'AI 设定生成中...' : '使用文本生成'}
        </button>
      </div>
      )}

      {/* List Area */}
      <div className="flex-1 overflow-y-auto space-y-3 pb-4">
        {activeTab === 'character' && (
            Object.values(characters).length === 0 ? <EmptyState text="没有角色" /> :
            Object.values(characters).map(char => (
                <div key={char.id} className="bg-white/60 rounded-xl p-3 flex gap-4 border border-[#DCCBB5] shadow-sm">
                  <div className="w-16 h-16 rounded-lg overflow-hidden bg-[#E6D5B8] border border-[#DCCBB5] flex-shrink-0">
                    <img src={char.portraitUrl} alt={char.name} className="w-full h-full object-cover object-top mix-blend-multiply" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-start">
                      <h3 className="font-bold text-[#5A5A40] truncate">{char.name}</h3>
                      <div className="flex gap-1">
                        <button onClick={() => setEditingEntity({type: 'character', id: char.id, data: JSON.stringify(char, null, 2)})} className="p-1 text-blue-600 hover:bg-blue-50 rounded"><Edit2 size={14}/></button>
                        <button onClick={async () => { if(await showConfirm('确认删除?')) deleteCharacter(char.id); }} className="p-1 text-red-600 hover:bg-red-50 rounded"><Trash2 size={14}/></button>
                      </div>
                    </div>
                    <p className="text-xs text-[#8B7E66] line-clamp-2 mt-1">{char.description}</p>
                    <p className="text-[10px] text-[#8B7E66] mt-1 line-clamp-1">
                      外观：{char.appearance.appearance}
                    </p>
                    <p className="text-[10px] text-[#8B7E66] mt-1 line-clamp-1">
                      服饰：{char.appearance.outerwear}
                    </p>
                    <div className="flex flex-wrap gap-2 mt-2">
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold tracking-wider ${char.isInTavern ? 'bg-emerald-100 text-emerald-700' : 'bg-[#E6D5B8] text-[#5A5A40]'}`}>
                        {char.isInTavern ? '当前在酒馆' : '当前不在酒馆'}
                      </span>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold tracking-wider ${char.hasVisitedTavern ? 'bg-sky-100 text-sky-700' : 'bg-amber-100 text-amber-700'}`}>
                        {char.hasVisitedTavern ? '已入住过' : '尚未入住'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-x-2 gap-y-1 mt-1 text-[10px] uppercase font-bold tracking-wider text-[#8B7E66]">
                      <span>HP {char.hp}/{char.maxHp}</span>
                      <span>ATK {char.attack}</span>
                      <span>DEF {char.defense}</span>
                      <span>SPD {char.speed}</span>
                    </div>
                  </div>
                </div>
            ))
        )}

        {activeTab === 'monster' && (
            Object.values(monsters).length === 0 ? <EmptyState text="没有怪物" /> :
            Object.values(monsters).map(monster => (
                <div key={monster.id} className="bg-white/60 rounded-xl p-3 flex gap-4 border border-rose-200 shadow-sm">
                  <div className="w-16 h-16 rounded-lg overflow-hidden bg-rose-50 border border-rose-200 flex-shrink-0">
                    <img src={monster.imageUrl} alt={monster.name} className="w-full h-full object-cover mix-blend-multiply" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-start">
                      <h3 className="font-bold text-rose-700 truncate">{monster.name}</h3>
                      <div className="flex gap-1">
                        <button onClick={() => setModifyingMonsterId(monster.id)} className="p-1 text-emerald-600 hover:bg-emerald-50 rounded" title="改造（附加状态）"><Settings size={14}/></button>
                        <button onClick={() => setEditingEntity({type: 'monster', id: monster.id, data: JSON.stringify(monster, null, 2)})} className="p-1 text-blue-600 hover:bg-blue-50 rounded"><Edit2 size={14}/></button>
                        <button onClick={async () => { if(await showConfirm('确认删除?')) deleteMonster(monster.id); }} className="p-1 text-red-600 hover:bg-red-50 rounded"><Trash2 size={14}/></button>
                      </div>
                    </div>
                    <p className="text-xs text-[#8B7E66] line-clamp-1 mt-1">{monster.description}</p>
                    <div className="flex flex-wrap items-center mt-2 gap-2">
                       <div className="flex gap-3 text-[10px] uppercase font-bold text-rose-500/80 tracking-wider">
                         <span>HP {monster.maxHp}</span>
                         <span>ATK {monster.attack}</span>
                       </div>
                       {monster.statusesToApply && monster.statusesToApply.length > 0 && (
                          <div className="flex gap-1">
                             {monster.statusesToApply.map(stId => {
                               const st = statuses[stId];
                               if (!st) return null;
                               return (
                                 <span key={stId} className="text-[10px] bg-purple-100 text-purple-700 px-1 rounded flex items-center gap-1" title={st.name}>
                                    <img src={st.iconUrl} className="w-3 h-3 mix-blend-multiply" />
                                    {st.name}
                                 </span>
                               )
                             })}
                          </div>
                       )}
                    </div>
                  </div>
                </div>
            ))
        )}

        {activeTab === 'status' && (
            Object.values(statuses).length === 0 ? <EmptyState text="没有状态效应" /> :
            Object.values(statuses).map(status => (
                <div key={status.id} className="bg-white/60 rounded-xl p-3 flex gap-3 border border-[#DCCBB5] shadow-sm">
                  <div className="w-12 h-12 rounded-lg overflow-hidden bg-[#FDF8F1] flex-shrink-0 border border-[#DCCBB5] p-1 flex items-center justify-center">
                    <img src={status.iconUrl} alt={status.name} className="w-full h-full object-contain mix-blend-multiply" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-start">
                      <div className="flex items-center gap-2 mb-1">
                          <h3 className={`font-bold truncate text-sm ${status.type === 'buff' ? 'text-emerald-700' : 'text-purple-700'}`}>
                              {status.name}
                          </h3>
                          <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider ${status.type === 'buff' ? 'bg-emerald-100 text-emerald-800' : 'bg-purple-100 text-purple-800'}`}>
                              {status.type === 'buff' ? '增益' : '减益'}
                          </span>
                      </div>
                      <div className="flex gap-1">
                        <button onClick={() => setEditingEntity({type: 'status', id: status.id, data: JSON.stringify(status, null, 2)})} className="p-1 text-blue-600 hover:bg-blue-50 rounded"><Edit2 size={14}/></button>
                        <button onClick={async () => { if(await showConfirm('确认删除?')) deleteStatus(status.id); }} className="p-1 text-red-600 hover:bg-red-50 rounded"><Trash2 size={14}/></button>
                      </div>
                    </div>
                    <p className="text-[11px] text-[#8B7E66] line-clamp-2 leading-tight">{status.description}</p>
                  </div>
                </div>
            ))
        )}
        {activeTab === 'item' && (
            Object.values(items).length === 0 ? <EmptyState text="没有物品" /> :
            Object.values(items).map(item => (
                <div key={item.id} className="bg-white/60 rounded-xl p-3 flex gap-3 border border-[#DCCBB5] shadow-sm">
                  <div className="w-12 h-12 rounded-lg overflow-hidden bg-[#FDF8F1] flex-shrink-0 border border-[#DCCBB5] p-1 flex items-center justify-center">
                    <img src={item.imageUrl} alt={item.name} className="w-full h-full object-contain mix-blend-multiply" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-start">
                      <div className="flex items-center gap-2 mb-1">
                          <h3 className="font-bold truncate text-sm text-[#4A3B28]">
                              {item.name}
                          </h3>
                          <span className="text-[10px] px-1.5 py-0.5 rounded font-bold tracking-wider bg-[#E6D5B8] text-[#5A5A40]">
                              {item.type === 'equipment' ? '装备' : '道具'}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded font-bold tracking-wider bg-[#E6D5B8] text-[#5A5A40]">
                              {item.rarity}
                          </span>
                      </div>
                      <div className="flex gap-1">
                        <button onClick={() => setEditingEntity({type: 'item', id: item.id, data: JSON.stringify(item, null, 2)})} className="p-1 text-blue-600 hover:bg-blue-50 rounded"><Edit2 size={14}/></button>
                        <button onClick={async () => { if(await showConfirm('确认删除?')) deleteItem(item.id); }} className="p-1 text-red-600 hover:bg-red-50 rounded"><Trash2 size={14}/></button>
                      </div>
                    </div>
                    <p className="text-[11px] text-[#8B7E66] line-clamp-2 leading-tight">{item.description}</p>
                    {item.statModifiers && (
                       <div className="flex gap-2 mt-1 text-[10px] uppercase font-bold tracking-wider text-emerald-600">
                         {item.statModifiers.maxHp ? <span>HP+{item.statModifiers.maxHp}</span> : null}
                         {item.statModifiers.attack ? <span>ATK+{item.statModifiers.attack}</span> : null}
                         {item.statModifiers.defense ? <span>DEF+{item.statModifiers.defense}</span> : null}
                         {item.statModifiers.speed ? <span>SPD+{item.statModifiers.speed}</span> : null}
                       </div>
                    )}
                  </div>
                </div>
            ))
        )}
      </div>
      
      {/* Edit Modal */}
      {editingEntity && (
        <div className="fixed inset-0 z-50 bg-black/50 flex py-10 px-4 justify-center items-center">
            <div className="bg-[#FDF8F1] w-full max-w-lg rounded-xl shadow-xl flex flex-col max-h-full">
                <div className="flex justify-between items-center p-4 border-b border-[#DCCBB5]">
                    <h2 className="font-bold text-[#4A3B28]">编辑数据 ({editingEntity.type})</h2>
                    <button onClick={() => setEditingEntity(null)} className="text-[#8B7E66] hover:text-[#4A3B28]"><X size={20}/></button>
                </div>
                <div className="p-4 flex-1 overflow-auto">
                    <textarea 
                      className="w-full h-full min-h-[300px] text-xs font-mono p-2 border border-[#DCCBB5] rounded bg-white text-[#4A3B28] focus:outline-none focus:border-[#8B7E66]"
                      value={editingEntity.data}
                      onChange={e => setEditingEntity({...editingEntity, data: e.target.value})}
                    />
                </div>
                <div className="p-4 border-t border-[#DCCBB5] flex justify-end gap-2">
                    <button onClick={() => setEditingEntity(null)} className="px-4 py-2 rounded text-sm font-bold text-[#8B7E66] hover:bg-black/5">取消</button>
                    <button onClick={handleSaveEdit} className="px-4 py-2 rounded text-sm font-bold bg-[#5A5A40] text-white hover:bg-[#4A4A35]">保存</button>
                </div>
            </div>
        </div>
      )}

      {/* Modify Monster Modal */}
      {modifyingMonsterId && monsters[modifyingMonsterId] && (
        <div className="fixed inset-0 z-50 bg-black/50 flex py-10 px-4 justify-center items-center">
            <div className="bg-[#FDF8F1] w-full max-w-sm rounded-xl shadow-xl flex flex-col max-h-full">
                <div className="flex justify-between items-center p-4 border-b border-[#DCCBB5]">
                    <h2 className="font-bold text-[#4A3B28]">改造怪物</h2>
                    <button onClick={() => setModifyingMonsterId(null)} className="text-[#8B7E66] hover:text-[#4A3B28]"><X size={20}/></button>
                </div>
                <div className="p-4 flex-1 overflow-auto space-y-2">
                    <p className="text-xs text-[#8B7E66] mb-4">勾选怪物攻击时可能附带的异常状态：</p>
                    {Object.values(statuses).length === 0 ? (
                        <p className="text-center text-sm text-[#8B7E66] italic py-8">图鉴中暂无异常状态，请先去添加状态。</p>
                    ) : (
                        Object.values(statuses).map(status => {
                          const isAttached = monsters[modifyingMonsterId].statusesToApply?.includes(status.id) || false;
                          return (
                            <label key={status.id} className="flex items-center gap-3 p-2 bg-white/60 rounded-lg hover:bg-white cursor-pointer border border-[#DCCBB5] transition-colors">
                              <input 
                                type="checkbox"
                                className="w-4 h-4 text-[#5A5A40] rounded border-[#DCCBB5]"
                                checked={isAttached}
                                onChange={(e) => {
                                  const current = monsters[modifyingMonsterId].statusesToApply || [];
                                  let updated: string[];
                                  if (e.target.checked) {
                                      updated = [...current, status.id];
                                  } else {
                                      updated = current.filter(id => id !== status.id);
                                  }
                                  updateMonster(modifyingMonsterId, { statusesToApply: updated });
                                }}
                              />
                              <div className="flex items-center gap-2 flex-1">
                                <img src={status.iconUrl} alt="" className="w-6 h-6 mix-blend-multiply" />
                                <div>
                                    <h4 className="text-sm font-bold text-[#4A3B28]">{status.name}</h4>
                                    <p className="text-[10px] text-[#8B7E66] line-clamp-1">{status.description}</p>
                                </div>
                              </div>
                            </label>
                          )
                        })
                    )}
                </div>
                <div className="p-4 border-t border-[#DCCBB5] flex justify-end">
                    <button onClick={() => setModifyingMonsterId(null)} className="px-4 py-2 rounded text-sm font-bold bg-[#5A5A40] text-white hover:bg-[#4A4A35]">完成</button>
                </div>
            </div>
        </div>
      )}
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
    return (
        <div className="text-center p-6 text-[#8B7E66] text-sm bg-white/40 rounded-xl border border-[#DCCBB5]">
          目前{text}，请上传图片生成。
        </div>
    )
}
