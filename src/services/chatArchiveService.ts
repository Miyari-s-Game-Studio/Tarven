import { Character, ChatMessage } from '../game/types';
import { summarizeChatHistory } from './aiService';

export type ArchiveSummaryTrigger = 'endOfDay' | 'explorationDeparture';

interface ArchiveCharacterChatsParams {
  characterIds: string[];
  characters: Record<string, Character>;
  chatHistory: Record<string, ChatMessage[]>;
  addChatArchive: (charId: string, archive: { title: string; content: string; timestamp: number }) => void;
  clearChatHistory: (charId: string) => void;
  trigger: ArchiveSummaryTrigger;
}

export function hasPlayerDialogue(history: ChatMessage[]): boolean {
  return history.some(message => message.role === 'user' && message.content.trim().length > 0);
}

export async function archiveCharacterChats({
  characterIds,
  characters,
  chatHistory,
  addChatArchive,
  clearChatHistory,
  trigger,
}: ArchiveCharacterChatsParams): Promise<void> {
  const summarize = summarizeChatHistory as (
    characterName: string,
    chatHistory: ChatMessage[],
    trigger: ArchiveSummaryTrigger
  ) => Promise<{ title: string; content: string } | null>;

  for (const charId of new Set(characterIds)) {
    const history = chatHistory[charId] || [];
    if (history.length === 0) continue;

    if (hasPlayerDialogue(history)) {
      const charName = characters[charId]?.name || '未知角色';
      const archive = await summarize(charName, history, trigger);

      if (archive) {
        addChatArchive(charId, { ...archive, timestamp: Date.now() });
      }
    }

    clearChatHistory(charId);
  }
}


