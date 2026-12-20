import React from 'react';

export interface CashierAdjustmentCardProps {
  kind: 'discount' | 'surcharge';
  variant?: 'card' | 'drawer';
  adjustmentType: string;
  onChangeType: (type: string) => void;
  rate: number;
  onChangeRate: (val: number) => void;
  flat: number;
  onChangeFlat: (val: number) => void;
  maxFlat?: number;
  onCloseDrawer?: () => void;
}

const DISCOUNT_PERCENT_CARD = [
  { val: 0, lbl: '無' },
  { val: 5, lbl: '95折' },
  { val: 10, lbl: '9折' },
  { val: 15, lbl: '85折' },
  { val: 20, lbl: '8折' },
];

const DISCOUNT_FLAT_CARD = [
  { val: 0, lbl: '無' },
  { val: 50, lbl: '$50' },
  { val: 100, lbl: '$100' },
  { val: 200, lbl: '$200' },
  { val: 300, lbl: '$300' },
];

const DISCOUNT_PERCENT_DRAWER = [
  { val: 0, lbl: '免折 (0%)' },
  { val: 5, lbl: '95折 (5% OFF)' },
  { val: 10, lbl: '9折 (10% OFF)' },
  { val: 15, lbl: '85折 (15% OFF)' },
  { val: 20, lbl: '8折 (20% OFF)' },
  { val: 50, lbl: '半價 (50% OFF)' },
];

const DISCOUNT_FLAT_DRAWER = [
  { val: 0, lbl: '無 $0' },
  { val: 50, lbl: '折 $50' },
  { val: 100, lbl: '折 $100' },
  { val: 150, lbl: '折 $150' },
  { val: 200, lbl: '折 $200' },
  { val: 300, lbl: '折 $300' },
];

const SURCHARGE_PERCENT_CARD = [
  { val: 0, lbl: '無' },
  { val: 5, lbl: '5% 服務' },
  { val: 10, lbl: '10% 標準' },
  { val: 15, lbl: '15% 加值' },
];

const SURCHARGE_FLAT_CARD = [
  { val: 0, lbl: '無' },
  { val: 30, lbl: '$30' },
  { val: 50, lbl: '$50' },
  { val: 100, lbl: '$100' },
];

const SURCHARGE_PERCENT_DRAWER = [
  { val: 0, lbl: '無加成 (0%)' },
  { val: 5, lbl: '5% 服務費' },
  { val: 10, lbl: '10% 服務費' },
  { val: 15, lbl: '15% 服務費' },
];

const SURCHARGE_FLAT_DRAWER = [
  { val: 0, lbl: '無加值 $0' },
  { val: 10, lbl: '清潔費 $10' },
  { val: 30, lbl: '服務費 $30' },
  { val: 50, lbl: '包廂費 $50' },
  { val: 100, lbl: '特別加值 $100' },
];

export const CashierAdjustmentCard: React.FC<CashierAdjustmentCardProps> = ({
  kind,
  variant = 'card',
  adjustmentType,
  onChangeType,
  rate,
  onChangeRate,
  flat,
  onChangeFlat,
  maxFlat,
  onCloseDrawer,
}) => {
  const isDiscount = kind === 'discount';
  const isPercent = adjustmentType === 'percent';

  const handleNumberChange = (raw: string) => {
    const val = Math.max(0, parseFloat(raw) || 0);
    if (isPercent) {
      onChangeRate(isDiscount || variant === 'card' ? Math.min(100, val) : val);
    } else {
      onChangeFlat(typeof maxFlat === 'number' ? Math.min(maxFlat, val) : val);
    }
  };

  if (variant === 'drawer') {
    const presets = isDiscount
      ? isPercent
        ? DISCOUNT_PERCENT_DRAWER
        : DISCOUNT_FLAT_DRAWER
      : isPercent
        ? SURCHARGE_PERCENT_DRAWER
        : SURCHARGE_FLAT_DRAWER;

    return (
      <div className="space-y-3">
        <div className="flex justify-between items-center">
          <span
            className={`text-xs font-bold flex items-center gap-1.5 font-sans ${
              isDiscount ? 'text-[#E5B453]' : 'text-blue-400'
            }`}
          >
            <span>
              {isDiscount ? '🏷️ 調整折扣 Discount Modifier' : '📈 調整加成 Surcharge Modifier'}
            </span>
            <span
              className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                isDiscount
                  ? 'bg-amber-500/10 border-[#E5B453]/25'
                  : 'bg-blue-500/10 border-blue-500/25'
              }`}
            >
              {isDiscount
                ? isPercent
                  ? `${rate}% OFF`
                  : `折抵 NT$ ${flat}`
                : isPercent
                  ? `+ ${rate}%`
                  : `加 NT$ ${flat}`}
            </span>
          </span>
          {onCloseDrawer && (
            <button
              type="button"
              onClick={onCloseDrawer}
              className="text-[11px] font-bold text-zinc-400 hover:text-white px-2.5 py-1 bg-white/5 rounded-lg border border-white/10 transition active:scale-95 cursor-pointer font-sans"
            >
              確認帶入 Apply & Close
            </button>
          )}
        </div>

        <div className="flex items-center gap-3">
          <div className="flex bg-black p-0.5 rounded-xl border border-white/10 text-[11px] font-sans">
            <button
              type="button"
              onClick={() => onChangeType('percent')}
              className={`px-3.5 py-1.5 rounded-lg font-bold transition duration-150 cursor-pointer ${
                isPercent
                  ? isDiscount
                    ? 'bg-[#E5B453] text-zinc-950 font-black'
                    : 'bg-blue-500 text-white font-black'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {isDiscount ? '% 比例折扣' : '% 比例加成'}
            </button>
            <button
              type="button"
              onClick={() => onChangeType('flat')}
              className={`px-3.5 py-1.5 rounded-lg font-bold transition duration-150 cursor-pointer ${
                !isPercent
                  ? isDiscount
                    ? 'bg-[#E5B453] text-zinc-950 font-black'
                    : 'bg-blue-500 text-white font-black'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {isDiscount ? '$ 固定金額' : '$ 固定加成'}
            </button>
          </div>

          <div className="flex-1 relative flex items-center">
            <span className="absolute left-3 font-mono font-bold text-zinc-500 text-xs">
              {isPercent ? '%' : 'NT$'}
            </span>
            <input
              type="number"
              min="0"
              max={isPercent ? (isDiscount ? 100 : undefined) : maxFlat}
              value={isPercent ? rate || '' : flat || ''}
              onChange={(e) => handleNumberChange(e.target.value)}
              className={`w-full bg-[#121212] border border-white/10 rounded-xl py-1.5 px-3 pl-10 text-white font-mono text-sm font-black focus:outline-none transition ${
                isDiscount ? 'focus:border-[#E5B453]' : 'focus:border-blue-500'
              }`}
              placeholder={isDiscount ? '輸入折扣 Enter value' : '輸入加成數值 Surcharge amt'}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 font-sans">
          {presets.map((btn) => {
            const isActive = (isPercent ? rate : flat) === btn.val;
            return (
              <button
                key={`drawer-${kind}-${adjustmentType}-${btn.val}`}
                type="button"
                onClick={() => (isPercent ? onChangeRate(btn.val) : onChangeFlat(btn.val))}
                className={`px-3 py-1.5 text-xs rounded-lg border transition cursor-pointer font-bold ${
                  isActive
                    ? isDiscount
                      ? 'bg-[#E5B453]/20 text-[#E5B453] border-[#E5B453]/60 font-black scale-105 shadow-md shadow-amber-500/5'
                      : 'bg-blue-500/20 text-blue-400 border-blue-500/60 font-black scale-105 shadow-md shadow-blue-500/5'
                    : 'bg-black/40 text-zinc-400 border-white/5 hover:border-white/25 hover:text-white'
                }`}
              >
                {btn.lbl}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const presets = isDiscount
    ? isPercent
      ? DISCOUNT_PERCENT_CARD
      : DISCOUNT_FLAT_CARD
    : isPercent
      ? SURCHARGE_PERCENT_CARD
      : SURCHARGE_FLAT_CARD;

  return (
    <div className="bg-[#181818] border border-white/5 rounded-xl p-4 space-y-3">
      <h6 className="text-[11px] font-bold text-white/90 flex justify-between items-center">
        <span>
          {isDiscount ? '🏷️ 手動折扣 (Discount Modifier)' : '📈 手動加成 (Surcharge Modifier)'}
        </span>
        <span
          className={`text-[10px] font-mono font-bold ${
            isDiscount ? 'text-[#E5B453]' : 'text-blue-400'
          }`}
        >
          {isDiscount
            ? isPercent
              ? `${rate}% OFF`
              : `折 NT$ ${flat}`
            : isPercent
              ? `+ ${rate}%`
              : `+ NT$ ${flat}`}
        </span>
      </h6>

      <div className="grid grid-cols-2 bg-black/40 p-0.5 rounded-lg border border-white/5 text-[10px]">
        <button
          type="button"
          onClick={() => onChangeType('percent')}
          className={`py-1 rounded font-bold transition cursor-pointer ${
            isPercent
              ? isDiscount
                ? 'bg-[#E5B453] text-zinc-950 font-black'
                : 'bg-blue-500 text-white font-black'
              : 'text-zinc-400 hover:text-white'
          }`}
        >
          % 百分比例
        </button>
        <button
          type="button"
          onClick={() => onChangeType('flat')}
          className={`py-1 rounded font-bold transition cursor-pointer ${
            !isPercent
              ? isDiscount
                ? 'bg-[#E5B453] text-zinc-950 font-black'
                : 'bg-blue-500 text-white font-black'
              : 'text-zinc-400 hover:text-white'
          }`}
        >
          {isDiscount ? '$ 固定折價' : '$ 固定加成'}
        </button>
      </div>

      <div
        className={`grid gap-1.5 text-[9px] font-bold font-sans ${
          isDiscount ? 'grid-cols-5' : 'grid-cols-4'
        }`}
      >
        {presets.map((btn) => {
          const isActive = (isPercent ? rate : flat) === btn.val;
          return (
            <button
              key={`card-${kind}-${adjustmentType}-${btn.val}`}
              type="button"
              onClick={() => (isPercent ? onChangeRate(btn.val) : onChangeFlat(btn.val))}
              className={`py-1 rounded-md border text-center transition cursor-pointer ${
                isActive
                  ? isDiscount
                    ? 'bg-amber-400/10 text-amber-400 border-amber-400/40 font-black'
                    : 'bg-blue-400/10 text-blue-400 border-blue-400/40 font-black'
                  : 'bg-black/20 text-zinc-400 border-transparent hover:border-white/10'
              }`}
            >
              {btn.lbl}
            </button>
          );
        })}
      </div>

      <div className="space-y-1">
        <span className="text-[10px] text-zinc-500 block">自訂調整數值</span>
        <div className="relative">
          <input
            type="number"
            min="0"
            max={isPercent ? 100 : maxFlat}
            value={isPercent ? rate || '' : flat || ''}
            onChange={(e) => handleNumberChange(e.target.value)}
            className={`w-full bg-black/40 border border-white/10 rounded px-2 py-1 text-white font-mono text-xs font-bold focus:outline-none ${
              isDiscount ? 'focus:border-[#E5B453]' : 'focus:border-blue-500'
            }`}
          />
          <span className="absolute right-2 top-1 text-[10px] font-bold text-zinc-500 font-mono">
            {isPercent ? '%' : '元'}
          </span>
        </div>
      </div>
    </div>
  );
};
