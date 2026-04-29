import React from 'react';
import { useUiStore } from '../store/uiStore';
import { motion, AnimatePresence } from 'motion/react';
import { AlertCircle, Coins, HandCoins, HelpCircle, Package2, Pickaxe } from 'lucide-react';

export function GlobalModal() {
  const { modal } = useUiStore();
  const isSellRequest = modal?.type === 'sell-request';
  const isWorkshopRequest = modal?.type === 'workshop-assignment-request';
  const isStandardModal = modal?.type === 'alert' || modal?.type === 'confirm';
  const sellRequest = isSellRequest ? modal.request : null;
  const workshopRequest = isWorkshopRequest ? modal.request : null;

  return (
    <AnimatePresence>
      {modal && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }} 
            animate={{ opacity: 1 }} 
            exit={{ opacity: 0 }} 
            onClick={() => modal.type === 'alert' && modal.onConfirm?.()}
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
          />
          <motion.div 
            initial={{ scale: 0.95, opacity: 0, y: 10 }} 
            animate={{ scale: 1, opacity: 1, y: 0 }} 
            exit={{ scale: 0.95, opacity: 0, y: 10 }} 
            className="bg-[#FDF8F1] border border-[#8B7E66]/30 rounded-xl shadow-2xl overflow-hidden max-w-sm w-full relative z-10 flex flex-col"
          >
            <div className="bg-[#5A5A40] text-white px-4 py-3 flex items-center gap-2 border-b border-[#4A4A35]">
               {modal.type === 'alert'
                 ? <AlertCircle size={18} />
                 : modal.type === 'sell-request'
                   ? <HandCoins size={18} />
                   : modal.type === 'workshop-assignment-request'
                     ? <Pickaxe size={18} />
                     : <HelpCircle size={18} />}
               <span className="font-bold text-sm">{modal.title}</span>
            </div>

            {modal.type === 'sell-request' && sellRequest ? (
              <div className="p-5 text-[#4A3B28] text-sm space-y-4">
                <div>
                  <p className="font-semibold leading-relaxed">
                    <span className="text-[#8B7E66]">{sellRequest.characterName}</span>
                    {' '}想把{' '}
                    <span className="text-[#5A5A40]">「{sellRequest.itemName}」</span>
                    {sellRequest.quantity > 1 ? ` x${sellRequest.quantity}` : ''}
                    {' '}卖给你，期望售价为{' '}
                    <span className="text-[#8A6B24] font-bold">{sellRequest.expectedPrice}G</span>。
                  </p>
                  {sellRequest.reason && (
                    <p className="mt-2 text-xs leading-relaxed text-[#8B7E66] whitespace-pre-wrap">“{sellRequest.reason}”</p>
                  )}
                </div>

                <div className="rounded-xl border border-[#DCCBB5] bg-white/70 p-3 flex gap-3 items-start shadow-sm">
                  <div className="w-14 h-14 rounded-lg bg-[#E6D5B8] border border-[#DCCBB5] flex items-center justify-center overflow-hidden shrink-0">
                    {sellRequest.itemImageUrl ? (
                      <img src={sellRequest.itemImageUrl} alt={sellRequest.itemName} className="w-10 h-10 object-contain mix-blend-multiply" />
                    ) : (
                      <Package2 size={20} className="text-[#8B7E66]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="font-bold text-[#4A3B28]">{sellRequest.itemName}</div>
                    <p className="text-xs text-[#8B7E66] leading-relaxed whitespace-pre-wrap">{sellRequest.itemDescription || '没有额外描述。'}</p>
                    <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[#F5E7B8] border border-[#E4D39A] text-[#8A6B24]"><Package2 size={12} /> 数量 {sellRequest.quantity}</span>
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[#F5E7B8] border border-[#E4D39A] text-[#8A6B24]"><Coins size={12} /> 报价 {sellRequest.expectedPrice}G</span>
                    </div>
                  </div>
                </div>
              </div>
            ) : modal.type === 'workshop-assignment-request' && workshopRequest ? (
              <div className="p-5 text-[#4A3B28] text-sm space-y-4">
                <p className="font-semibold leading-relaxed">
                  <span className="text-[#8B7E66]">{workshopRequest.characterName}</span>
                  {' '}申请加入工作间{' '}
                  <span className="text-[#5A5A40]">「{workshopRequest.workshopName}」</span>
                  ，岗位日薪为 <span className="text-[#8A6B24] font-bold">{workshopRequest.dailyWage}G</span>。
                </p>
                {workshopRequest.reason && (
                  <p className="text-xs leading-relaxed text-[#8B7E66] whitespace-pre-wrap">申请理由：{workshopRequest.reason}</p>
                )}
                <p className="text-xs text-[#8B7E66]">同意后她会在当天剩余时间进入工作状态，并在日终留下工作记录。</p>
              </div>
            ) : isStandardModal ? (
              <div className="p-5 text-[#4A3B28] font-medium leading-relaxed whitespace-pre-wrap text-sm">
                {modal.message}
              </div>
            ) : null}

            <div className="p-3 bg-[#E6D5B8]/30 flex justify-end gap-3 border-t border-[#8B7E66]/10">
              {(modal.type === 'confirm' || modal.type === 'sell-request' || modal.type === 'workshop-assignment-request') && (
                <button
                  onClick={modal.onCancel}
                  className="px-4 py-2 rounded text-sm font-bold text-[#5A5A40] hover:bg-[#8B7E66]/10 transition-colors"
                >
                  {modal.type === 'sell-request' || modal.type === 'workshop-assignment-request' ? '拒绝' : '取消'}
                </button>
              )}
              <button 
                onClick={modal.onConfirm}
                className="px-4 py-2 rounded text-sm font-bold bg-[#8B7E66] text-white hover:bg-[#6A5A40] transition-colors shadow-sm"
              >
                {modal.type === 'sell-request' ? '同意收购' : modal.type === 'workshop-assignment-request' ? '同意入岗' : '确定'}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
