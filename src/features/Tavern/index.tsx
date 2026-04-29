import React, { useState, useRef, useEffect } from 'react';
import { getTavernCapacityUpgradeCost, useGameStore } from '../../store/gameStore';
import { useUiStore } from '../../store/uiStore';
import { motion, AnimatePresence } from 'motion/react';
import { chatWithCharacter } from '../../services/aiService';
import { ChatSellRequest, ChatWorkshopAssignmentRequest } from '../../services/chatTypes';
import { Heart, Send, X, Info, MessageCircle, BookOpen, Trash2, Square } from 'lucide-react';
import { ReplayList } from '../ReplayList';
import { Character, CharacterPortraitMode, ChatMessage, CharacterTask, TavernWorkshop } from '../../game/types';

export function Tavern({ onOpenReplay }: { onOpenReplay?: (id: string) => void }) {
  const {
    characters,
    statuses,
    items,
    workshops,
    gold,
    tavernLevel,
    worldConfig,
    updateCharacter,
    upgradeTavernCapacity,
    sellCharacterItemToPlayer,
    approveCharacterWorkshopAssignment,
    chatHistory,
    addChatMessage,
    deleteChatMessage,
  } = useGameStore();
  const { showAlert, showConfirm, showSellRequest, showWorkshopAssignmentRequest } = useUiStore();
  const [selectedCharId, setSelectedCharId] = useState<string | null>(null);
  const [modalTab, setModalTab] = useState<'chat' | 'diary'>('chat');
  const [inputText, setInputText] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [streamingText, setStreamingText] = useState<string>('');
  const [showStatusInfo, setShowStatusInfo] = useState<{name: string, desc: string} | null>(null);
  const [activeDeleteMessageKey, setActiveDeleteMessageKey] = useState<string | null>(null);
  const hasTriggeredGreetingFor = useRef<Record<string, boolean>>({});
  const activeAbortControllerRef = useRef<AbortController | null>(null);
  const rentPrice = worldConfig.rentPrice;
  const roomCapacity = worldConfig.roomCapacity;
  const occupiedRooms = Object.values(characters).filter(c => c.isInTavern && !c.activeTask).length;
  const expansionCost = getTavernCapacityUpgradeCost(tavernLevel);

  const chatEndRef = useRef<HTMLDivElement>(null);

  const tavernCharacters = Object.values(characters).filter(c => c.isInTavern);
  const workshopList = Object.values(workshops || {});

  const getTaskLabel = (task?: CharacterTask | null): string | null => {
    if (!task) return null;
    if (task.type === 'exploration') return '远征中';
    if (task.type === 'shopping') return '外出采购';
    if (task.type === 'partTimeJob') return '外出打工';
    if (task.type === 'tavernJob') return '酒馆工作中';
    return '外出中';
  };

  const isChatAbortError = (error: unknown): boolean => (error as Error)?.message === 'CHAT_ABORTED';

  const getMessageUiKey = (message: ChatMessage, idx: number): string => `${message.role}-${message.timestamp}-${idx}`;

  const resolvePortraitUrlByMode = (character: Character, mode: CharacterPortraitMode): string => {
    const set = character.portraitSet;
    if (!set) return character.portraitUrl;
    return mode === 'underwear'
      ? (set.underwear || set.outerwear || character.portraitUrl)
      : (set.outerwear || set.underwear || character.portraitUrl);
  };

  const getDisplayedPortraitUrl = (character: Character): string => {
    const mode: CharacterPortraitMode = character.portraitMode === 'underwear' ? 'underwear' : 'outerwear';
    return resolvePortraitUrlByMode(character, mode);
  };

  const switchPortraitMode = (characterId: string, mode: CharacterPortraitMode) => {
    const character = characters[characterId];
    if (!character) return;
    updateCharacter(characterId, {
      portraitMode: mode,
      portraitUrl: resolvePortraitUrlByMode(character, mode),
    });
  };

  useEffect(() => {
    if (chatEndRef.current) {
        chatEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [selectedCharId, chatHistory, isLoading, streamingText]);

  useEffect(() => {
    if (selectedCharId) {
      const history = chatHistory[selectedCharId] || [];
      const selectedChar = characters[selectedCharId];
      if (!selectedChar || selectedChar.activeTask) return;
      if (history.length === 0 && !hasTriggeredGreetingFor.current[selectedCharId] && !isLoading) {
         hasTriggeredGreetingFor.current[selectedCharId] = true;
         triggerGreeting(selectedCharId);
      }
    }
  }, [selectedCharId, chatHistory, isLoading]);

  useEffect(() => {
    if (!selectedCharId) return;

    const selectedChar = characters[selectedCharId];
    if (!selectedChar || !selectedChar.isInTavern) {
      setSelectedCharId(null);
      setShowStatusInfo(null);
    }
  }, [selectedCharId, characters]);

  const buildBaseContext = (character: Character) => {
    const state = useGameStore.getState();

    return `【核心设定】
你扮演住在玩家开设的酒馆里的角色，玩家（我）是酒馆老板。作为老板，我可以为你提供“清除异常状态”的服务，也可以收购你背包中的物品，或者单纯与你闲聊。你需要每天支付房租给我，如果房租不足，我有权利把你赶走。请在对话中时刻保持这个身份认知。
【世界时代设定】
${worldConfig.era}
【酒馆设定】
${worldConfig.tavernDescription}
【当前经营信息】
 今天是经营酒馆的第 ${state.currentDay} 天。
当前每日房租价格：${rentPrice}G。
 你当前持有金币：${character.gold || 0}G。
 老板当前持有金币：${state.gold}G。`;
  };

  const getInterestedWorkshop = (character: Character): TavernWorkshop | null => {
    const interestSource = `${character.description} ${character.appearance.appearance}`.toLowerCase();
    return workshopList.find((workshop) => {
      const vacancies = workshop.maxWorkers - workshop.assignedCharacterIds.length;
      if (vacancies <= 0) return false;
      const keywords = `${workshop.name} ${workshop.environmentDescription} ${workshop.workDescription}`.toLowerCase().split(/[\s,，。；;!！?？]+/).filter(Boolean);
      return keywords.some((keyword) => keyword.length > 1 && interestSource.includes(keyword));
    }) || null;
  };

  const buildWorkshopPrompt = (character: Character): string => {
    const noMoney = (character.gold || 0) < rentPrice;
    const interested = getInterestedWorkshop(character);
    const openJobs = workshopList
      .filter(workshop => workshop.assignedCharacterIds.length < workshop.maxWorkers)
      .map(workshop => `- ${workshop.name}：${workshop.workDescription || '暂无描述'}（环境：${workshop.environmentDescription || '暂无描述'}，日薪 ${workshop.dailyWage}G，空缺 ${workshop.maxWorkers - workshop.assignedCharacterIds.length}）`)
      .join('\n');

    if (!openJobs) {
      let noOpeningPrompt = '\n【工作岗位】当前酒馆还没有空缺岗位。';
      if (noMoney || interested) {
        noOpeningPrompt += '你仍然想争取一份工作，请主动向老板表达你的工作意愿。';
      }
      return noOpeningPrompt;
    }

    let prompt = `\n【工作岗位】\n当前可申请岗位：\n${openJobs}`;
    if (noMoney) {
      prompt += '\n你的金币不足以支付当日房租，请主动向老板表达想找一份工作。';
    } else if (interested) {
      prompt += `\n你对「${interested.name}」有兴趣，请在交流中主动向老板提出想尝试这份工作。`;
    }
    return prompt;
  };

  const buildGreetingContext = (character: Character) => {
    const statusNames = character.statuses.map(sId => statuses[sId]?.name || sId).join(', ');
    const itemCount = Object.values(character.inventory || {}).reduce((a, b) => a + b, 0);
    let context = `${buildBaseContext(character)}${buildWorkshopPrompt(character)}\n【当前情境】\n你察觉到玩家（老板）走近了你。这是你们此时的第一次对话，你需要主动开口跟老板打招呼。`;

    if (statusNames) {
      context += `\n你当前身上有这些状态：${statusNames}。请优先以这些状态给你带来的感受作为开场白的内容（例如受了伤就在抱怨，或者祈求老板为你提供清除异常状态的服务）。`;
    } else if (itemCount > 6) {
      context += `\n你当前背包里的物品总数量超过了6件，已经有些满了。请在打招呼时主动提出和老板进行交易，想办法把战利品卖给老板换点金币，以便交得起未来的房租。`;
    } else {
      context += `\n作为开场白，请随意和老板聊聊你自己的剧情、身世，或者此时在酒馆里正在做些什么，偶尔也可以提到关于房租的烦恼。`;
    }

    return context;
  };

  const buildConversationContext = (character: Character) => {
    const isWiped = character.statuses.includes('status_wiped_out');
    const statusNames = character.statuses.map(sId => statuses[sId]?.name || sId).join(', ');

    return `${buildBaseContext(character)}${buildWorkshopPrompt(character)}\n【当前情境】\n${isWiped
      ? `你在探索中战败受了伤，刚刚回到酒馆，正在休息。老板（我）走过去关心你。因为你身上带有负面效果：" ${statusNames} "，请在对话中体现这些状态对你的影响，并可能寻求老板的治疗。`
      : `在安静的酒馆里，你跟老板（我）聊天。${statusNames ? `你现在身上有这些状态效果：${statusNames}。请在对话中体现这些状态对你的影响。` : ''}`}`;
  };


  const buildSaleDecisionMessage = (
    request: ChatSellRequest,
    accepted: boolean,
    outcomeMessage?: string,
    completed: boolean = accepted,
  ) => {
    const quantityText = request.quantity > 1 ? ` x${request.quantity}` : '';
    if (accepted) {
      if (!completed) {
        return `我本来想同意按 ${request.expectedPrice}G 收购你的「${request.itemName}」${quantityText}，但交易没能完成：${outcomeMessage || '出现了意外。'}`;
      }

      if (outcomeMessage) {
        return `我同意按 ${request.expectedPrice}G 收购你的「${request.itemName}」${quantityText}。${outcomeMessage}`;
      }

      return `我同意按 ${request.expectedPrice}G 收购你的「${request.itemName}」${quantityText}，交易完成了。`;
    }

    return `这笔交易我拒绝了。我不会按 ${request.expectedPrice}G 收购你的「${request.itemName}」${quantityText}。`;
  };

  const buildWorkshopDecisionMessage = (
    request: ChatWorkshopAssignmentRequest,
    accepted: boolean,
    outcomeMessage?: string,
    completed: boolean = accepted,
  ) => {
    if (accepted) {
      if (!completed) {
        return `我本来想同意你去「${request.workshopName}」工作，但安排失败了：${outcomeMessage || '出现了意外。'}`;
      }
      return outcomeMessage || `我同意你进入「${request.workshopName}」工作，今天就开始上岗。`;
    }
    return `你的岗位申请我暂时拒绝了，今天先不安排你去「${request.workshopName}」。`;
  };

  const runAssistantTurn = async (
    charId: string,
    userMessage: string,
    history: ChatMessage[],
    context: string,
    abortSignal?: AbortSignal,
  ) => {
    const currentCharacter = useGameStore.getState().characters[charId];
    if (!currentCharacter) return;

    if (abortSignal?.aborted) {
      throw new Error('CHAT_ABORTED');
    }

    setStreamingText('');

    const result = await chatWithCharacter(currentCharacter, userMessage, history, context, (chunk) => {
      setStreamingText(prev => prev + chunk);
    }, abortSignal);

    if (abortSignal?.aborted) {
      throw new Error('CHAT_ABORTED');
    }

    if (result.reply.trim()) {
      addChatMessage(charId, { role: 'assistant', content: result.reply, timestamp: Date.now() });
    }
    setStreamingText('');

    if (!result.pendingSellRequest && !result.pendingWorkshopAssignmentRequest) {
      return;
    }

    if (result.pendingSellRequest) {
      const pendingRequest = result.pendingSellRequest;
      const accepted = await showSellRequest(pendingRequest, `${pendingRequest.characterName} 的交易请求`);

      let decisionMessage = buildSaleDecisionMessage(pendingRequest, false);
      if (accepted) {
        const saleResult = sellCharacterItemToPlayer({
          characterId: pendingRequest.characterId,
          itemId: pendingRequest.itemId,
          quantity: pendingRequest.quantity,
          price: pendingRequest.expectedPrice,
        });

        if (!saleResult.success) {
          await showAlert(saleResult.message, '交易失败');
        }

        decisionMessage = buildSaleDecisionMessage(pendingRequest, true, saleResult.message, saleResult.success);
      }

      const followUpHistory = useGameStore.getState().chatHistory[charId] || [];
      addChatMessage(charId, { role: 'user', content: decisionMessage, timestamp: Date.now() });

      const refreshedCharacter = useGameStore.getState().characters[charId];
      if (!refreshedCharacter) return;

      await runAssistantTurn(charId, decisionMessage, followUpHistory, buildConversationContext(refreshedCharacter), abortSignal);
      return;
    }

    const pendingRequest = result.pendingWorkshopAssignmentRequest as ChatWorkshopAssignmentRequest;
    const accepted = await showWorkshopAssignmentRequest(pendingRequest, `${pendingRequest.characterName} 的岗位申请`);

    let decisionMessage = buildWorkshopDecisionMessage(pendingRequest, false);
    if (accepted) {
      const assignmentResult = approveCharacterWorkshopAssignment(pendingRequest.characterId, pendingRequest.workshopId);
      if (!assignmentResult.success) {
        await showAlert(assignmentResult.message, '入岗失败');
      }
      decisionMessage = buildWorkshopDecisionMessage(pendingRequest, true, assignmentResult.message, assignmentResult.success);
    }

    const followUpHistory = useGameStore.getState().chatHistory[charId] || [];
    addChatMessage(charId, { role: 'user', content: decisionMessage, timestamp: Date.now() });

    const refreshedCharacter = useGameStore.getState().characters[charId];
    if (!refreshedCharacter) return;

    await runAssistantTurn(charId, decisionMessage, followUpHistory, buildConversationContext(refreshedCharacter), abortSignal);
  };

  const handleUpgradeRooms = async () => {
    if (gold < expansionCost) {
      await showAlert(`金币不足。扩建下一级酒馆需要 ${expansionCost}G。`, '无法扩建');
      return;
    }

    const confirmed = await showConfirm(`花费 ${expansionCost}G，将酒馆房间上限从 ${roomCapacity} 提升到 ${roomCapacity + 1}，并提升酒馆等级，是否继续？`, '扩建酒馆');
    if (!confirmed) return;

    const upgraded = upgradeTavernCapacity();
    if (upgraded) {
      await showAlert(`酒馆已扩建完成。当前房间上限：${roomCapacity + 1}。`, '扩建完成');
    }
  };

  const triggerGreeting = async (charId: string) => {
    const char = characters[charId];
    if (!char) return;
    const controller = new AbortController();
    activeAbortControllerRef.current = controller;
    setIsLoading(true);
    setActiveDeleteMessageKey(null);

    try {
        await runAssistantTurn(charId, "（靠近她）", [], buildGreetingContext(char), controller.signal);
    } catch (e) {
        if (isChatAbortError(e)) {
          return;
        }
        console.error(e);
        addChatMessage(charId, { role: 'assistant', content: "（她静静地坐在那里，不知道在想些什么）", timestamp: Date.now() });
    } finally {
        if (activeAbortControllerRef.current === controller) {
          activeAbortControllerRef.current = null;
        }
        setStreamingText('');
        setIsLoading(false);
    }
  };

  const handleStopAssistantReply = () => {
    activeAbortControllerRef.current?.abort();
    activeAbortControllerRef.current = null;
    setStreamingText('');
    setIsLoading(false);
  };

  const handleSend = async () => {
    if (!selectedCharId || !inputText.trim() || isLoading) return;
    
    const char = characters[selectedCharId];
    if (!char || char.activeTask) return;
    const userMsg = inputText.trim();
    const historyBeforeUserMessage = useGameStore.getState().chatHistory[char.id] || [];
    const controller = new AbortController();
    activeAbortControllerRef.current = controller;
    setInputText('');
    setIsLoading(true);
    setStreamingText('');
    setActiveDeleteMessageKey(null);

    addChatMessage(char.id, { role: 'user', content: userMsg, timestamp: Date.now() });

    try {
        await runAssistantTurn(char.id, userMsg, historyBeforeUserMessage, buildConversationContext(char), controller.signal);

        // Random affection up
        let newAffection = Math.min(100, char.affection + Math.floor(Math.random() * 2) + 1);
        
        // Very basic simple healing logic (if the user sends some healing roleplay)
        // This is just a prototype mechanic
        let newHp = char.hp;
        let newStatuses = [...char.statuses];
        if (userMsg.includes('治疗') || userMsg.includes('休息') || userMsg.includes('药')) {
            newHp = char.maxHp;
            newStatuses = [];
        }

        updateCharacter(char.id, { 
            affection: newAffection,
            hp: newHp,
            statuses: newStatuses,
            state: 'idle'
        });
    } catch (e) {
        if (isChatAbortError(e)) {
          return;
        }
        console.error(e);
        addChatMessage(char.id, { role: 'assistant', content: "（她似乎没有听到你的声音...）", timestamp: Date.now() });
    } finally {
        if (activeAbortControllerRef.current === controller) {
          activeAbortControllerRef.current = null;
        }
        setStreamingText('');
        setIsLoading(false);
    }
  };

  return (
    <div className="p-4 h-full relative">
      <header className="flex justify-between items-center mb-6">
        <div>
          <h2 className="text-xs uppercase tracking-widest text-[#8B7E66] font-bold mb-1">Level {tavernLevel.toString().padStart(2, '0')}</h2>
          <h1 className="text-xl font-bold text-[#4A3B28]">酒馆大厅</h1>
        </div>
        <div className="flex items-center gap-2">
          <div className="bg-black/5 px-3 py-1.5 rounded-full flex items-center gap-2 border border-[#DCCBB5] text-xs font-bold text-[#5A5A40]">
            <span>🛏️</span>
            <span>{occupiedRooms}/{roomCapacity}</span>
          </div>
          <div className="bg-black/5 px-3 py-1.5 rounded-full flex items-center gap-2 border border-[#DCCBB5] text-xs font-bold text-[#5A5A40]">
            <span>🏠</span>
            <span>{rentPrice}G/天</span>
          </div>
          <div className="bg-black/5 px-4 py-1.5 rounded-full flex items-center gap-2 border border-[#DCCBB5]">
            <span className="text-sm">💰</span>
            <span className="font-bold text-[#4A3B28]">{gold}</span>
          </div>
          <button
            type="button"
            onClick={handleUpgradeRooms}
            className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors shadow-sm ${gold >= expansionCost ? 'bg-[#5A5A40] text-white border-[#5A5A40] hover:bg-[#4A4A35]' : 'bg-black/5 text-[#8B7E66] border-[#DCCBB5] hover:bg-black/10'}`}
          >
            扩建 +1（{expansionCost}G）
          </button>
        </div>
      </header>

      {tavernCharacters.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-64 text-[#8B7E66]">
          <p>酒馆里空荡荡的，</p>
          <p className="text-sm mt-1">先去图鉴补充角色，再结束一天等待新住客入住吧。</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4">
          {tavernCharacters.map(char => (
            <motion.div
              key={char.id}
              whileTap={{ scale: 0.95 }}
              onClick={() => setSelectedCharId(char.id)}
              className="bg-white/40 rounded-2xl overflow-hidden border border-[#DCCBB5] relative flex flex-col shadow-sm cursor-pointer hover:bg-white/60 transition-colors"
            >
              <div className="h-40 w-full bg-[#E6D5B8] overflow-hidden relative">
                <img src={getDisplayedPortraitUrl(char)} alt={char.name} className="w-full h-full object-cover object-top mix-blend-multiply opacity-90" />
                <div className="absolute top-1 right-1 flex rounded-full border border-[#DCCBB5] bg-white/85 overflow-hidden">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      switchPortraitMode(char.id, 'outerwear');
                    }}
                    className={`px-2 py-0.5 text-[10px] font-bold transition-colors ${char.portraitMode !== 'underwear' ? 'bg-[#5A5A40] text-white' : 'text-[#6D5D45] hover:bg-white'}`}
                  >
                    外衣
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      switchPortraitMode(char.id, 'underwear');
                    }}
                    className={`px-2 py-0.5 text-[10px] font-bold transition-colors ${char.portraitMode === 'underwear' ? 'bg-[#5A5A40] text-white' : 'text-[#6D5D45] hover:bg-white'}`}
                  >
                    内衣
                  </button>
                </div>
                {char.state === 'resting' && (
                  <div className="absolute inset-0 bg-red-900/60 flex items-center justify-center">
                    <span className="text-white font-bold tracking-wider text-sm px-3 py-1 bg-red-500/80 rounded-full">重伤休息中</span>
                  </div>
                )}
                {char.activeTask && (
                  <div className="absolute bottom-1 left-1 bg-[#5A5A40]/90 text-white text-[10px] font-bold px-2 py-0.5 rounded-full border border-white/20">
                    {getTaskLabel(char.activeTask)}
                  </div>
                )}
                {/* Status Icons */}
                {char.statuses && char.statuses.length > 0 && (
                  <div className="absolute top-1 left-1 flex gap-1 flex-wrap">
                    {char.statuses.map(stId => {
                      const st = statuses[stId];
                      if (!st) return null;
                      const source = char.statusSources?.[stId] ? `（来源：${char.statusSources[stId]}）` : '';
                      return (
                        <div key={stId} className="w-6 h-6 bg-white/90 border border-white/50 rounded-full flex justify-center items-center backdrop-blur-sm cursor-help hover:scale-110 transition-transform shadow-sm overflow-hidden" title={`${st.name} ${source}`}>
                          <img src={st.iconUrl} alt={st.name} className="w-5 h-5 object-cover mix-blend-multiply rounded-full" />
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
              <div className="p-3 bg-white/60">
                <h3 className="font-bold text-[#5A5A40] truncate">{char.name}</h3>
                <p className="mt-1 text-[10px] text-[#8B7E66] line-clamp-1">
                  {char.appearance.appearance}
                </p>
                <div className="flex items-center gap-3 mt-1 text-xs font-bold">
                  <div className="flex items-center gap-1 text-rose-500">
                    <Heart size={12} fill="currentColor" />
                    <span>{char.affection}%</span>
                  </div>
                  <div className="flex items-center gap-1 text-[#C4A45A]">
                    <span className="font-mono">{char.gold || 0}G</span>
                  </div>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {/* ADV Modal */}
      <AnimatePresence>
        {selectedCharId && characters[selectedCharId] && (
          <motion.div
            initial={{ opacity: 0, y: 100 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 100 }}
            className="fixed inset-0 z-100 bg-[#4A3B28]/90 flex flex-col justify-end"
          >
            <div className="absolute inset-0 z-0">
                <img src={getDisplayedPortraitUrl(characters[selectedCharId])} alt={characters[selectedCharId].name} className="w-full h-full object-cover object-top opacity-20 sepia mix-blend-overlay" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#FDF8F1] via-[#FDF8F1]/95 to-transparent" />
            </div>

            <div className="relative z-10 p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="flex justify-between items-center mb-2">
                <span className="bg-[#8B7E66] text-white px-4 py-1 rounded-full text-sm font-bold shadow-sm">{characters[selectedCharId].name}</span>
                <div className="flex items-center gap-3">
                  <div className="flex rounded-full border border-[#DCCBB5] bg-white/85 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => switchPortraitMode(selectedCharId, 'outerwear')}
                      className={`px-2 py-1 text-xs font-bold transition-colors ${characters[selectedCharId].portraitMode !== 'underwear' ? 'bg-[#5A5A40] text-white' : 'text-[#6D5D45] hover:bg-white'}`}
                    >
                      外衣
                    </button>
                    <button
                      type="button"
                      onClick={() => switchPortraitMode(selectedCharId, 'underwear')}
                      className={`px-2 py-1 text-xs font-bold transition-colors ${characters[selectedCharId].portraitMode === 'underwear' ? 'bg-[#5A5A40] text-white' : 'text-[#6D5D45] hover:bg-white'}`}
                    >
                      内衣
                    </button>
                  </div>
                  <span className="text-[#C4A45A] font-bold text-sm font-mono tracking-wide">{characters[selectedCharId].gold || 0} G</span>
                  <span className="text-rose-500 font-bold text-sm">❤️ {characters[selectedCharId].affection}%</span>
                  <button onClick={() => { setSelectedCharId(null); setShowStatusInfo(null); }} className="p-2 bg-black/5 hover:bg-black/10 rounded-full text-[#5A5A40] transition-colors">
                    <X size={20} />
                  </button>
                </div>
              </div>

              <div className="mb-2 space-y-1">
                <p className="text-xs text-[#4A3B28] bg-[#E6D5B8] border border-[#DCCBB5] px-3 py-2 rounded-xl">外观：{characters[selectedCharId].appearance.appearance}</p>
              </div>

              {characters[selectedCharId].inventory && Object.keys(characters[selectedCharId].inventory).length > 0 && (
                <div className="flex gap-2 flex-wrap mb-2">
                  <span className="text-xs text-[#5A5A40] font-bold py-1">背包:</span>
                  {Object.entries(characters[selectedCharId].inventory).map(([itemId, count]) => {
                    const item = items[itemId];
                    if (!item) return null;
                    return (
                      <span key={itemId} className="text-xs bg-[#E6D5B8] border border-[#DCCBB5] px-2 py-1 rounded-full text-[#4A3B28] flex items-center gap-1">
                        <img src={item.imageUrl} alt={item.name} className="w-3 h-3 object-contain mix-blend-multiply" />
                        {item.name} {count > 1 ? `x${count}` : ''}
                      </span>
                    )
                  })}
                </div>
              )}

              {characters[selectedCharId].statuses.length > 0 && (
                <div className="flex gap-2 flex-wrap mb-2">
                    {characters[selectedCharId].statuses.map(sId => {
                        const s = statuses[sId];
                        return (
                          <button 
                            key={sId}
                            onClick={() => {
                                const source = characters[selectedCharId].statusSources?.[sId];
                                const sourceText = source ? `\n（来源：${source}）` : '';
                                setShowStatusInfo(s ? { name: s.name, desc: (s.advRemovalText || s.description) + sourceText } : null)
                            }}
                            className="text-xs bg-red-500/90 hover:bg-red-600 transition-colors border border-red-400 px-3 py-1 flex items-center gap-1 rounded-full text-white shadow-sm"
                          >
                              <Info size={12} />
                              状态: {s?.name || sId}
                          </button>
                        );
                    })}
                </div>
              )}

              {showStatusInfo && (
                  <div className="bg-[#5A5A40] text-white p-3 rounded-xl text-xs mb-2 shadow-inner">
                      <span className="font-bold">{showStatusInfo.name}</span>
                      <p className="mt-1 opacity-90 whitespace-pre-line">{showStatusInfo.desc || "通过对话安抚她或者给予治疗，也许能缓解这个状态。"}</p>
                      <button onClick={() => setShowStatusInfo(null)} className="mt-2 text-[#E6D5B8] underline">关闭</button>
                  </div>
              )}

              <div className="flex gap-2 mb-2 p-1 bg-white/50 rounded-xl w-fit border border-[#DCCBB5] shadow-sm">
                <button
                  onClick={() => setModalTab('chat')}
                  className={`flex items-center gap-1 px-4 py-2 rounded-lg text-sm font-bold transition-all ${modalTab === 'chat' ? 'bg-[#5A5A40] text-white shadow-md' : 'text-[#8B7E66] hover:bg-white/60'}`}
                >
                  <MessageCircle size={16} /> 对话
                </button>
                <button
                  onClick={() => setModalTab('diary')}
                  className={`flex items-center gap-1 px-4 py-2 rounded-lg text-sm font-bold transition-all ${modalTab === 'diary' ? 'bg-[#5A5A40] text-white shadow-md' : 'text-[#8B7E66] hover:bg-white/60'}`}
                >
                  <BookOpen size={16} /> 日记
                </button>
              </div>

              {modalTab === 'chat' && (
                <>
                  <div className="bg-[#F5F2ED]/95 rounded-2xl p-4 border-2 border-[#8B7E66] shadow-xl min-h-48 max-h-64 overflow-y-auto flex flex-col space-y-3">
                    {characters[selectedCharId].activeTask && (
                      <div className="text-xs bg-[#5A5A40] text-white px-3 py-2 rounded-xl">
                        {characters[selectedCharId].name} 当前{getTaskLabel(characters[selectedCharId].activeTask)}，暂时无法对话。
                      </div>
                    )}
                    {(!chatHistory[selectedCharId] || chatHistory[selectedCharId].length === 0) && !isLoading && !streamingText ? (
                      <p className="text-[#8B7E66] italic text-sm text-center m-auto">走近跟她聊聊天吧，她也许会跟你打招呼。</p>
                    ) : (
                      (chatHistory[selectedCharId] || []).map((msg, idx) => {
                        const messageKey = getMessageUiKey(msg, idx);
                        const isDeleteVisible = activeDeleteMessageKey === messageKey;

                        return (
                        <div key={messageKey} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                            <div className="relative">
                              <button
                                type="button"
                                onClick={() => setActiveDeleteMessageKey(prev => prev === messageKey ? null : messageKey)}
                                className={`px-4 py-2 rounded-2xl max-w-[85%] text-sm text-left transition-colors ${msg.role === 'user' ? 'bg-[#5A5A40] text-white rounded-br-none hover:bg-[#4A4A35]' : 'bg-white text-[#4A3B28] rounded-bl-none shadow-sm border border-[#DCCBB5] hover:bg-[#F7F3EC]'}`}
                              >
                                {msg.content}
                              </button>
                              {isDeleteVisible && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    deleteChatMessage(selectedCharId, idx);
                                    setActiveDeleteMessageKey(null);
                                  }}
                                  className={`absolute -bottom-7 ${msg.role === 'user' ? 'right-0' : 'left-0'} inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold bg-red-500 text-white hover:bg-red-600 transition-colors shadow-sm`}
                                >
                                  <Trash2 size={10} /> 删除
                                </button>
                              )}
                            </div>
                        </div>
                      )})
                    )}
                    {isLoading && !streamingText && (
                        <div className="flex items-start">
                            <div className="bg-white text-[#4A3B28] px-4 py-2 rounded-2xl rounded-bl-none shadow-sm border border-[#DCCBB5] text-sm italic opacity-70">
                                正在思考...
                            </div>
                        </div>
                    )}
                    {streamingText && (
                        <div className="flex items-start">
                            <div className="bg-white text-[#4A3B28] px-4 py-2 rounded-2xl rounded-bl-none shadow-sm border border-[#DCCBB5] text-sm">
                                {streamingText}
                                <span className="inline-block w-1 h-3 ml-1 bg-[#8B7E66] animate-pulse"></span>
                            </div>
                        </div>
                    )}
                    <div ref={chatEndRef} />
                  </div>
    
                  <div className="flex gap-2 relative">
                    <input 
                      type="text" 
                      value={inputText}
                      onChange={(e) => setInputText(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                      placeholder="说点什么..."
                      className="flex-1 bg-white border-2 border-[#DCCBB5] rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-[#5A5A40] transition-colors text-[#4A3B28]"
                      disabled={isLoading || Boolean(characters[selectedCharId].activeTask)}
                    />
                    <button
                      disabled={!isLoading && (!inputText.trim() || Boolean(characters[selectedCharId].activeTask))}
                      onClick={isLoading ? handleStopAssistantReply : handleSend}
                      className={`text-white px-4 rounded-xl flex items-center justify-center transition-colors shadow-md disabled:opacity-50 ${isLoading ? 'bg-red-500 hover:bg-red-600' : 'bg-[#5A5A40] hover:bg-[#4A4A35]'}`}
                    >
                      {isLoading ? <Square size={20} /> : <Send size={20} />}
                    </button>
                  </div>
                </>
              )}

              {modalTab === 'diary' && (
                <ReplayList characterId={selectedCharId} onOpenReplay={onOpenReplay || (() => {})} />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
