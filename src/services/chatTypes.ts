export interface ChatSellRequest {
  characterId: string;
  characterName: string;
  itemId: string;
  itemName: string;
  itemDescription: string;
  itemImageUrl: string;
  quantity: number;
  expectedPrice: number;
  reason?: string;
}

export interface ChatWorkshopAssignmentRequest {
  characterId: string;
  characterName: string;
  workshopId: string;
  workshopName: string;
  dailyWage: number;
  reason?: string;
}

export interface ChatTurnResult {
  reply: string;
  pendingSellRequest?: ChatSellRequest;
  pendingWorkshopAssignmentRequest?: ChatWorkshopAssignmentRequest;
}

