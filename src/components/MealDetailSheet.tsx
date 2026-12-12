import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  Clock,
  Heart,
  Minus,
  Plus,
  Share2,
  ShoppingCart,
  Star,
  Utensils,
} from 'lucide-react';
import type { AuthUser, Kitchen, Meal, Review } from '../types/bellis';
import { apiRequest } from '../api/client';

interface MealDetailSheetProps {
  meal: Meal | null;
  kitchen?: Kitchen;
  reviews: Review[];
  user: AuthUser | null;
  isFavourite: boolean;
  onClose: () => void;
  onToggleFavourite: (mealId: string) => void;
  onAddToCart: (params: {
    meal: Meal;
    quantity: number;
    sizeLabel: string;
    addonIds: string[];
  }) => void;
  onOpenKitchen: (kitchenId: string) => void;
  onReviewAdded: (review: Review) => void;
  onRequireAuth: () => void;
}

export const MealDetailSheet: React.FC<MealDetailSheetProps> = ({
  meal,
  kitchen,
  reviews,
  user,
  isFavourite,
  onClose,
  onToggleFavourite,
  onAddToCart,
  onOpenKitchen,
  onReviewAdded,
  onRequireAuth,
}) => {
  const [selectedSize, setSelectedSize] = useState<string>('');
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [imgError, setImgError] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    setImgError(false);
    setQuantity(1);
    setSelectedAddons([]);
    setSelectedSize('');
    setReviewError(null);
  }, [meal?.id]);

  const activeSizeLabel = useMemo(() => {
    if (!meal) return 'Regular';
    if (selectedSize && meal.sizes.some((s) => s.label === selectedSize)) {
      return selectedSize;
    }
    return meal.sizes[0]?.label ?? 'Regular';
  }, [meal, selectedSize]);

  if (!meal) return null;

  const basePrice =
    meal.is_student_deal && meal.deal_price && meal.deal_price < meal.base_price
      ? meal.deal_price
      : meal.base_price;

  const sizeDelta = meal.sizes.find((s) => s.label === activeSizeLabel)?.delta ?? 0;
  const addonSum = meal.addons
    .filter((a) => selectedAddons.includes(a.id))
    .reduce((sum, a) => sum + a.price, 0);

  const unitTotal = basePrice + sizeDelta + addonSum;
  const lineTotal = unitTotal * quantity;

  const mealReviews = reviews.filter((r) => r.meal_id === meal.id || (!r.meal_id && r.kitchen_id === meal.kitchen_id));

  const handleToggleAddon = (id: string) => {
    setSelectedAddons((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleShare = async () => {
    const shareText = `${meal.name} from ${kitchen?.name ?? 'BellisTrips'} — KSh ${unitTotal}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: meal.name, text: shareText, url: window.location.href });
      } else {
        await navigator.clipboard.writeText(`${shareText} (${window.location.href})`);
        setShareNote('Copied link');
        setTimeout(() => setShareNote(null), 2000);
      }
    } catch {
      setShareNote(null);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    setReviewError(null);
    setSubmittingReview(true);
    try {
      const res = await apiRequest<{ review: Review }>('/api/reviews', {
        method: 'POST',
        body: JSON.stringify({
          mealId: meal.id,
          kitchenId: meal.kitchen_id,
          rating: reviewRating,
          comment: reviewComment,
        }),
      });
      onReviewAdded(res.review);
      setReviewComment('');
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Unable to post review.');
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="meal-detail-title"
    >
      <div className="relative flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-white/[0.1] bg-[#141210] shadow-2xl">
        {/* Top Hero Image with Back, Share, Favourite */}
        <div className="relative h-64 sm:h-72 w-full shrink-0 bg-[#1F1C18]">
          {imgError ? (
            <div className="flex h-full w-full flex-col items-center justify-center bg-[#1F1C18] text-stone-400">
              <Utensils className="h-10 w-10 text-amber-400" />
              <span className="mt-2 text-sm">{meal.name}</span>
            </div>
          ) : (
            <img
              src={meal.image_url}
              alt={meal.name}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="h-full w-full object-cover"
            />
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#141210] via-transparent to-black/45" />

          <div className="absolute left-4 right-4 top-4 flex items-center justify-between">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md hover:bg-black/80 cursor-pointer"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-2">
              {shareNote && (
                <span className="rounded-lg bg-black/75 px-2.5 py-1 text-xs font-medium text-amber-300">
                  {shareNote}
                </span>
              )}
              <button
                type="button"
                onClick={handleShare}
                aria-label="Share meal"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md hover:bg-black/80 cursor-pointer"
              >
                <Share2 className="h-4.5 w-4.5" />
              </button>
              <button
                type="button"
                onClick={() => onToggleFavourite(meal.id)}
                aria-label="Favourite meal"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md hover:bg-black/80 cursor-pointer"
              >
                <Heart className={`h-4.5 w-4.5 ${isFavourite ? 'fill-amber-400 text-amber-400' : 'text-white'}`} />
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Details Body (overlapping hero with rounded-t-3xl feel) */}
        <div className="flex-1 overflow-y-auto px-5 pb-6 pt-2 sm:px-7">
          {(meal.is_bestseller || meal.is_student_deal) && (
            <span className="inline-block rounded-lg bg-[#EA580C] px-2.5 py-1 text-xs font-bold text-white">
              {meal.is_student_deal ? 'Student Deal' : 'Bestseller'}
            </span>
          )}

          <div className="mt-2.5 flex items-start justify-between gap-4">
            <h2 id="meal-detail-title" className="font-display text-2xl font-extrabold text-white">
              {meal.name}
            </h2>
            <span className="font-display text-2xl font-extrabold text-amber-400 tabular-nums shrink-0">
              KSh {basePrice}
            </span>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-stone-300 tabular-nums">
            <span className="inline-flex items-center gap-1 font-semibold text-amber-400">
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
              {Number.isFinite(Number(meal.rating)) ? Number(meal.rating).toFixed(1) : '5.0'}
            </span>
            <span className="text-stone-400">({meal.review_count} reviews)</span>
            <span aria-hidden="true" className="text-stone-600">·</span>
            <span className="inline-flex items-center gap-1 text-stone-300">
              <Clock className="h-3.5 w-3.5 text-stone-400" />
              {meal.prep_time_label}
            </span>
            {kitchen && (
              <>
                <span aria-hidden="true" className="text-stone-600">·</span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenKitchen(kitchen.id);
                  }}
                  className="font-semibold text-amber-400 hover:underline cursor-pointer"
                >
                  {kitchen.name}
                </button>
              </>
            )}
          </div>

          <p className="mt-3 text-sm leading-relaxed text-stone-300">
            {meal.description}
          </p>

          {/* Customize Your Meal Section (Matching Screenshot 1) */}
          <div className="mt-6 border-t border-white/[0.08] pt-5">
            <h3 className="text-base font-bold text-white">Customize Your Meal</h3>

            {/* Portion / Size Selector */}
            {meal.sizes.length > 0 && (
              <div className="mt-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-stone-400">Portion Size</span>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {meal.sizes.map((size) => {
                    const active = size.label === activeSizeLabel;
                    return (
                      <button
                        key={size.label}
                        type="button"
                        onClick={() => setSelectedSize(size.label)}
                        className={`min-h-[42px] rounded-xl border px-3 py-2 text-xs font-semibold transition-all cursor-pointer ${
                          active
                            ? 'border-amber-500 bg-gradient-to-r from-amber-500 to-orange-500 text-[#12100E] shadow-sm'
                            : 'border-white/[0.1] bg-[#1D1A17] text-stone-300 hover:border-white/25'
                        }`}
                      >
                        <span className="block truncate">{size.label}</span>
                        {size.delta > 0 && (
                          <span className={`block text-[10px] tabular-nums ${active ? 'text-[#12100E]/80' : 'text-stone-400'}`}>
                            +KSh {size.delta}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Add-ons with warm amber toggle switches */}
            {meal.addons.length > 0 && (
              <div className="mt-5 space-y-2.5">
                {meal.addons.map((addon) => {
                  const enabled = selectedAddons.includes(addon.id);
                  return (
                    <button
                      key={addon.id}
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      onClick={() => handleToggleAddon(addon.id)}
                      className="flex w-full items-center justify-between rounded-xl border border-white/[0.06] bg-[#1B1815] px-4 py-3 text-left hover:border-white/15 transition-colors cursor-pointer"
                    >
                      <span className="text-sm font-medium text-stone-200">
                        {addon.label}{' '}
                        <span className="text-stone-400 tabular-nums">(+KSh {addon.price})</span>
                      </span>
                      <span
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                          enabled ? 'bg-amber-500' : 'bg-stone-700'
                        }`}
                      >
                        <span
                          className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white transition-transform ${
                            enabled ? 'translate-x-5.5' : 'translate-x-1'
                          }`}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Genuine Reviews */}
          <div className="mt-6 border-t border-white/[0.08] pt-5">
            <h3 className="text-sm font-bold text-white">Customer Reviews</h3>
            {mealReviews.length === 0 ? (
              <p className="mt-2 text-xs text-stone-400">No reviews yet for this dish. Be the first after ordering!</p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {mealReviews.slice(0, 4).map((rev) => (
                  <div key={rev.id} className="rounded-xl border border-white/[0.06] bg-[#1B1815] p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-white">{rev.user_name}</span>
                      <span className="inline-flex items-center gap-1 text-amber-400 tabular-nums">
                        <Star className="h-3 w-3 fill-amber-400" />
                        {rev.rating}.0
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-stone-300">{rev.comment}</p>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleSubmitReview} className="mt-4 space-y-2.5 rounded-xl border border-white/[0.06] bg-[#1B1815] p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-stone-200">Leave a review</span>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setReviewRating(star)}
                      aria-label={`Rate ${star} stars`}
                      className="p-0.5 cursor-pointer"
                    >
                      <Star
                        className={`h-4 w-4 ${
                          star <= reviewRating ? 'fill-amber-400 text-amber-400' : 'text-stone-600'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Share honest feedback on taste & delivery..."
                  className="flex-1 rounded-lg border border-white/10 bg-[#12100E] px-3 py-2 text-xs text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={submittingReview}
                  className="rounded-lg bg-stone-800 px-3 py-2 text-xs font-semibold text-white hover:bg-stone-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {submittingReview ? 'Posting...' : 'Post'}
                </button>
              </div>
              {reviewError && <p className="text-xs text-amber-400">{reviewError}</p>}
            </form>
          </div>
        </div>

        {/* Sticky Bottom Quantity Stepper + Add to Cart CTA (Matching Screenshot 1) */}
        <div className="border-t border-white/[0.08] bg-[#181614] px-5 py-4 sm:px-7">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 rounded-xl border border-white/[0.1] bg-[#221F1C] px-2 py-1.5">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-stone-300 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-6 text-center text-sm font-bold text-white tabular-nums">{quantity}</span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(25, q + 1))}
                aria-label="Increase quantity"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-stone-300 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              disabled={!meal.is_available}
              onClick={() => {
                onAddToCart({
                  meal,
                  quantity,
                  sizeLabel: activeSizeLabel,
                  addonIds: selectedAddons,
                });
                onClose();
              }}
              className="flex flex-1 min-h-[46px] items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-5 text-sm font-extrabold text-[#12100E] shadow-lg shadow-amber-500/20 hover:brightness-105 active:scale-[0.99] disabled:opacity-50 transition-all cursor-pointer tabular-nums"
            >
              <ShoppingCart className="h-4 w-4" />
              <span>{meal.is_available ? `Add to Cart  |  KSh ${lineTotal}` : 'Currently Unavailable'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
