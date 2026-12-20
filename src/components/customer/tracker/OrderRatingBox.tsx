import React from 'react';
import { Order } from '../../../types';
import { apiFetch } from '../../../lib/api';
import { Check, Star } from 'lucide-react';

type RatingState = { rating: number; feedback: string; isSubmitted: boolean; isEditing: boolean };

export interface OrderRatingBoxProps {
  order: Order;
  ratingStates: Record<string, RatingState>;
  setRatingStates: React.Dispatch<React.SetStateAction<Record<string, RatingState>>>;
  ratingSubmitting: Record<string, boolean>;
  setRatingSubmitting: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  showToast: (msg: string, type: 'success' | 'error') => void;
  t: (key: string) => string;
}

export const OrderRatingBox: React.FC<OrderRatingBoxProps> = ({
  order,
  ratingStates,
  setRatingStates,
  ratingSubmitting,
  setRatingSubmitting,
  showToast,
  t,
}) => {
  const hasRatedBackend =
    order.rating !== undefined && order.rating > 0;
  const rState = ratingStates[order.id];
  const isSubmitted = rState?.isSubmitted || hasRatedBackend;
  const currentRating = rState ? rState.rating : order.rating || 5;
  const currentFeedback = rState ? rState.feedback : order.feedback || '';
  const isEditing = rState ? rState.isEditing : !hasRatedBackend;

  const handleStarClick = (starVal: number) => {
    if (isSubmitted && !isEditing) return;
    setRatingStates((prev) => ({
      ...prev,
      [order.id]: {
        rating: starVal,
        feedback: prev[order.id]?.feedback || '',
        isSubmitted: false,
        isEditing: true,
      },
    }));
  };

  const handleFeedbackChange = (text: string) => {
    setRatingStates((prev) => ({
      ...prev,
      [order.id]: {
        rating: prev[order.id]?.rating || 5,
        feedback: text,
        isSubmitted: false,
        isEditing: true,
      },
    }));
  };

  const handleSubmitRating = async () => {
    if (ratingSubmitting[order.id]) return;
    setRatingSubmitting((prev) => ({ ...prev, [order.id]: true }));
    try {
      const res = await apiFetch(`/api/orders/${order.id}/rate`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rating: currentRating,
          feedback: currentFeedback,
        }),
      });
      if (res.ok) {
        setRatingStates((prev) => ({
          ...prev,
          [order.id]: {
            rating: currentRating,
            feedback: currentFeedback,
            isSubmitted: true,
            isEditing: false,
          },
        }));
      } else {
        const errData = await res.json();
        showToast(`評價失敗: ${errData.error || '未知的錯誤'}`, 'error');
      }
    } catch (err) {
      console.error('Error submitting rating:', err);
      showToast('評價傳送失敗，請確認網路連線！', 'error');
    } finally {
      setRatingSubmitting((prev) => ({ ...prev, [order.id]: false }));
    }
  };

  if (isSubmitted) {
    return (
      <div className="bg-emerald-500/5 border border-emerald-500/10 rounded-lg p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-[#00C300] flex items-center gap-1.5">
            <Check size={11} className="text-[#00C300]" />
            <span>{t('thankYouRating')}</span>
          </span>
          <button
            onClick={() => {
              setRatingStates((prev) => ({
                ...prev,
                [order.id]: {
                  ...prev[order.id],
                  isEditing: true,
                  isSubmitted: false,
                },
              }));
            }}
            className="text-[10px] text-[#E5B453] hover:underline cursor-pointer"
          >
            {t('editRatingBtn')}
          </button>
        </div>
        <div className="flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((star) => (
            <Star
              key={star}
              size={14}
              className={
                star <= currentRating
                  ? 'fill-amber-400 text-amber-400'
                  : 'text-zinc-650'
              }
            />
          ))}
          <span className="text-xs font-mono font-bold text-white pl-1.5">
            {currentRating} {t('pointsStarCount')}
          </span>
        </div>
        {currentFeedback && (
          <p className="text-xs text-zinc-400 bg-white/5 px-2 py-1.5 rounded italic">
            「{currentFeedback}」
          </p>
        )}
      </div>
    );
  }

  if (isEditing) {
    return (
      <div className="bg-white/5 border border-white/10 rounded-xl p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-[#E5B453] font-bold uppercase tracking-wider">
            {t('rateExperience')}
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-[10px] text-zinc-400">
            {t('selectStars')}
          </span>
          <div className="flex items-center gap-1.5 pt-0.5">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                type="button"
                key={star}
                onClick={() => handleStarClick(star)}
                className="transition transform active:scale-125 focus:outline-none cursor-pointer"
              >
                <Star
                  size={20}
                  className={
                    star <= currentRating
                      ? 'fill-amber-400 text-amber-400'
                      : 'text-zinc-650 hover:text-amber-400/80'
                  }
                />
              </button>
            ))}
            <span className="text-xs font-mono font-bold text-[#E5B453] pl-2">
              {currentRating === 5
                ? '🤩 完美超棒'
                : currentRating === 4
                  ? '😊 很滿意'
                  : currentRating === 3
                    ? '😐 普通'
                    : currentRating === 2
                      ? '☹️ 待加強'
                      : '😡 極差'}{' '}
              ({currentRating} / 5)
            </span>
          </div>
        </div>

        <div className="space-y-1 bg-transparent">
          <span className="text-[10px] text-zinc-400">
            {t('feedbackOptional')}
          </span>
          <textarea
            value={currentFeedback}
            onChange={(e) => handleFeedbackChange(e.target.value)}
            placeholder={t('feedbackPlaceholder')}
            rows={2}
            className="w-full bg-black/40 text-xs border border-white/10 rounded-lg p-2 focus:border-[#E5B453] focus:ring-1 focus:ring-[#E5B453] outline-none text-white resize-none"
          />
        </div>

        <button
          type="button"
          disabled={ratingSubmitting[order.id]}
          onClick={handleSubmitRating}
          className={`w-full py-1.5 rounded-lg text-xs font-black transition shadow cursor-pointer flex items-center justify-center space-x-1.5 ${
            ratingSubmitting[order.id]
              ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed opacity-60'
              : 'bg-[#E5B453] hover:bg-[#F0C46B] text-[#0F0F0F] active:scale-95'
          }`}
        >
          {ratingSubmitting[order.id] ? (
            <>
              <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin"></span>
              <span>傳送中...</span>
            </>
          ) : (
            <span>{t('submitRating')}</span>
          )}
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        setRatingStates((prev) => ({
          ...prev,
          [order.id]: {
            rating: 5,
            feedback: '',
            isSubmitted: false,
            isEditing: true,
          },
        }));
      }}
      className="w-full py-2 bg-[#E5B453]/10 hover:bg-[#E5B453]/20 border border-[#E5B453]/20 text-[#E5B453] rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
    >
      <Star size={12} className="fill-current animate-pulse" />
      <span>{t('rateOrderBtn')}</span>
    </button>
  );
};