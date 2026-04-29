import { create } from 'zustand';
import { ChatSellRequest } from '../services/chatTypes';

interface AlertModalOptions {
  title?: string;
  message: string;
  type: 'alert';
  onConfirm?: () => void;
}

interface ConfirmModalOptions {
  title?: string;
  message: string;
  type: 'confirm';
  onConfirm?: () => void;
  onCancel?: () => void;
}

interface SellRequestModalOptions {
  title?: string;
  type: 'sell-request';
  request: ChatSellRequest;
  onConfirm?: () => void;
  onCancel?: () => void;
}

type ModalOptions = AlertModalOptions | ConfirmModalOptions | SellRequestModalOptions;

interface UiState {
  modal: ModalOptions | null;
  showAlert: (message: string, title?: string) => Promise<void>;
  showConfirm: (message: string, title?: string) => Promise<boolean>;
  showSellRequest: (request: ChatSellRequest, title?: string) => Promise<boolean>;
  closeModal: () => void;
}

export const useUiStore = create<UiState>((set, get) => ({
  modal: null,
  showAlert: (message, title) => new Promise((resolve) => {
    set({
      modal: {
        type: 'alert',
        message,
        title: title || '提示',
        onConfirm: () => {
          get().closeModal();
          resolve();
        }
      }
    });
  }),
  showConfirm: (message, title) => new Promise((resolve) => {
    set({
      modal: {
        type: 'confirm',
        message,
        title: title || '确认',
        onConfirm: () => {
          get().closeModal();
          resolve(true);
        },
        onCancel: () => {
          get().closeModal();
          resolve(false);
        }
      }
    });
  }),
  showSellRequest: (request, title) => new Promise((resolve) => {
    set({
      modal: {
        type: 'sell-request',
        request,
        title: title || '交易请求',
        onConfirm: () => {
          get().closeModal();
          resolve(true);
        },
        onCancel: () => {
          get().closeModal();
          resolve(false);
        }
      }
    });
  }),
  closeModal: () => set({ modal: null })
}));
