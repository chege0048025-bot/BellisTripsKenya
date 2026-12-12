import React from 'react';
import { Award, Home, Package, ShoppingCart, User, UtensilsCrossed } from 'lucide-react';
import type { AppTab } from '../types/bellis';

interface BottomNavProps {
  activeTab: AppTab;
  onNavigate: (tab: AppTab) => void;
  cartCount: number;
  onOpenCart: () => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onNavigate,
  cartCount,
  onOpenCart,
}) => {
  const itemClass = (isActive: boolean) =>
    `flex flex-col items-center justify-center min-h-[48px] gap-1 text-[11px] font-medium transition-colors cursor-pointer ${
      isActive ? 'text-amber-400' : 'text-stone-400 hover:text-stone-200'
    }`;

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-white/[0.08] bg-[#141210]/95 backdrop-blur-md lg:hidden"
    >
      <div className="mx-auto grid max-w-lg grid-cols-5 h-16 px-2">
        <button type="button" onClick={() => onNavigate('home')} className={itemClass(activeTab === 'home')}>
          <Home className="h-5 w-5" />
          <span>Home</span>
        </button>

        <button type="button" onClick={() => onNavigate('food')} className={itemClass(activeTab === 'food')}>
          <UtensilsCrossed className="h-5 w-5" />
          <span>Food</span>
        </button>

        <button type="button" onClick={onOpenCart} className={itemClass(false)} aria-label={`Cart (${cartCount} items)`}>
          <span className="relative">
            <ShoppingCart className="h-5 w-5" />
            {cartCount > 0 && (
              <span className="absolute -right-2 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-[#12100E] tabular-nums">
                {cartCount}
              </span>
            )}
          </span>
          <span>Cart</span>
        </button>

        <button type="button" onClick={() => onNavigate('errands')} className={itemClass(activeTab === 'errands')}>
          <Package className="h-5 w-5" />
          <span>Errands</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate(activeTab === 'rewards' ? 'rewards' : 'profile')}
          className={itemClass(activeTab === 'profile' || activeTab === 'rewards')}
        >
          {activeTab === 'rewards' ? <Award className="h-5 w-5" /> : <User className="h-5 w-5" />}
          <span>Profile</span>
        </button>
      </div>
    </nav>
  );
};
