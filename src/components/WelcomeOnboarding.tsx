/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Layers,
  Shuffle,
  LogOut,
  Loader2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MaterialMode } from '../types';
import CurrencySelector from './CurrencySelector';
import LanguageSelector from './LanguageSelector';

interface WelcomeOnboardingProps {
  onComplete: (mode: MaterialMode) => void;
}

export const WelcomeOnboarding: React.FC<WelcomeOnboardingProps> = ({ onComplete }) => {
  const { currentUser, selectMaterialMethod, formatPrice, logout } = useApp();
  const [selectedMode, setSelectedMode] = useState<MaterialMode | null>(null);
  const [showHowItWorks, setShowHowItWorks] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleConfirm = async () => {
    if (!selectedMode || isSubmitting) return;

    setErrorMsg('');
    setIsSubmitting(true);
    try {
      const res = await selectMaterialMethod(selectedMode);
      if (!res.success) {
        setErrorMsg(res.message || 'Unable to save your selection. Please try again.');
        setIsSubmitting(false);
        return;
      }
      onComplete(selectedMode);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to save your selection. Please try again.');
      setIsSubmitting(false);
    }
  };

  const displayName = currentUser?.username?.trim();

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-alabaster text-slate-900">
      {/* COMPACT SAFE-AREA TOP APP BAR */}
      <header className="safe-top-header bg-deep-forest text-white shrink-0 border-b border-white/10">
        <div className="h-14 flex items-center justify-between px-4 sm:px-5 gap-3">
          <h1 className="text-base font-extrabold tracking-[0.18em] uppercase text-white whitespace-nowrap shrink-0">
            GOM
          </h1>
          <div className="flex items-center gap-2 shrink-0">
            <CurrencySelector />
            <LanguageSelector />
          </div>
        </div>
      </header>

      {/* MAIN SCROLLABLE VIEWPORT */}
      <main className="flex-1 overflow-y-auto px-4 sm:px-5 pt-4 pb-6 space-y-5">
        {/* COMPACT WELCOME & STARTER BONUS SUMMARY */}
        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="bg-deep-forest text-white rounded-2xl p-4 sm:p-5 shadow-md"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-amber-300/90">
                {displayName ? `Welcome, ${displayName}` : 'Account Ready'}
              </p>
              <h2 className="text-xl font-bold tracking-tight text-white mt-0.5 leading-snug text-balance">
                Choose Your Working Method
              </h2>
            </div>
            <div className="text-right shrink-0 pl-2 border-l border-white/15">
              <span className="block text-[11px] font-medium text-slate-300">
                Starter Bonus
              </span>
              <span className="block text-base font-bold text-amber-300 tabular-nums mt-0.5">
                {formatPrice(currentUser?.walletBalance || 1500)}
              </span>
            </div>
          </div>

          {/* 3-STEP HORIZONTAL OVERVIEW STRIP */}
          <div className="mt-4 pt-3.5 border-t border-white/10 grid grid-cols-3 gap-2 text-left">
            <div>
              <span className="text-[11px] font-bold text-amber-300 tabular-nums">01</span>
              <p className="text-[11px] font-semibold text-white/95 leading-tight mt-0.5">
                Pick Method
              </p>
            </div>
            <div>
              <span className="text-[11px] font-bold text-slate-300 tabular-nums">02</span>
              <p className="text-[11px] font-semibold text-white/95 leading-tight mt-0.5">
                Finish Orders
              </p>
            </div>
            <div>
              <span className="text-[11px] font-bold text-slate-300 tabular-nums">03</span>
              <p className="text-[11px] font-semibold text-white/95 leading-tight mt-0.5">
                Withdraw All
              </p>
            </div>
          </div>
        </motion.section>

        {/* METHOD SELECTION — PRIMARY FOCAL ANCHOR */}
        <section className="space-y-3" aria-labelledby="method-heading">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <h3 id="method-heading" className="text-sm font-bold text-slate-900">
              Select a plan to enter
            </h3>
            <span className="text-xs font-medium text-slate-500">
              Required
            </span>
          </div>

          <div className="space-y-3" role="radiogroup" aria-label="Working method">
            {/* OPTION 1: RANDOMLY ASSIGNED MATERIAL */}
            <button
              type="button"
              role="radio"
              aria-checked={selectedMode === 'random'}
              onClick={() => {
                setSelectedMode('random');
                setErrorMsg('');
              }}
              className={`w-full text-left rounded-2xl p-4 transition-all duration-150 cursor-pointer min-h-[44px] active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-deep-forest focus-visible:ring-offset-2 ${
                selectedMode === 'random'
                  ? 'bg-white ring-2 ring-deep-forest shadow-md'
                  : 'bg-white border border-slate-200/90 hover:border-slate-300'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors duration-150 ${
                      selectedMode === 'random'
                        ? 'bg-deep-forest text-white'
                        : 'bg-slate-100 text-deep-forest'
                    }`}
                  >
                    <Shuffle size={18} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[15px] font-bold text-slate-900 leading-snug">
                      Randomly Assigned Material
                    </p>
                    <p className="text-xs text-slate-600 leading-relaxed mt-1">
                      Standard 15-order progressive cycle with materials assigned automatically at each step.
                    </p>
                  </div>
                </div>
                <span
                  aria-hidden="true"
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 transition-colors duration-150 ${
                    selectedMode === 'random'
                      ? 'bg-deep-forest border-deep-forest text-white'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {selectedMode === 'random' && <Check size={12} strokeWidth={3} />}
                </span>
              </div>

              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-500 font-medium">
                <span className="font-semibold text-slate-800 tabular-nums">15 Orders</span>
                <span aria-hidden="true">·</span>
                <span>Progressive Cycle</span>
                <span aria-hidden="true">·</span>
                <span>Starts Immediately</span>
              </div>
            </button>

            {/* OPTION 2: FIXED MATERIAL */}
            <button
              type="button"
              role="radio"
              aria-checked={selectedMode === 'fixed'}
              onClick={() => {
                setSelectedMode('fixed');
                setErrorMsg('');
              }}
              className={`w-full text-left rounded-2xl p-4 transition-all duration-150 cursor-pointer min-h-[44px] active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bronze focus-visible:ring-offset-2 ${
                selectedMode === 'fixed'
                  ? 'bg-amber-50/40 ring-2 ring-bronze shadow-md'
                  : 'bg-white border border-slate-200/90 hover:border-slate-300'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors duration-150 ${
                      selectedMode === 'fixed'
                        ? 'bg-bronze text-white'
                        : 'bg-amber-50 text-bronze'
                    }`}
                  >
                    <Layers size={18} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[15px] font-bold text-slate-900 leading-snug">
                      Fixed Material
                    </p>
                    <p className="text-xs text-slate-600 leading-relaxed mt-1">
                      Pick from 5 fixed recharge plans in Orders, finish that level&apos;s orders, and withdraw.
                    </p>
                  </div>
                </div>
                <span
                  aria-hidden="true"
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 transition-colors duration-150 ${
                    selectedMode === 'fixed'
                      ? 'bg-bronze border-bronze text-white'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {selectedMode === 'fixed' && <Check size={12} strokeWidth={3} />}
                </span>
              </div>

              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-500 font-medium">
                <span className="font-semibold text-slate-800 tabular-nums">5 Fixed Levels</span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-bronze">Pick Level in Orders</span>
              </div>
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-700"
            >
              {errorMsg}
            </div>
          )}
        </section>

        {/* EXPANDABLE "HOW GOM WORKS" GUIDE (KEEPS ABOVE-THE-FOLD UNCLUTTERED) */}
        <section className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowHowItWorks((prev) => !prev)}
            aria-expanded={showHowItWorks}
            className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-slate-50/70 transition-colors"
          >
            <span className="text-xs font-bold text-slate-800">
              How GOM works &amp; withdrawal rules
            </span>
            <ChevronDown
              size={16}
              className={`text-slate-400 shrink-0 transition-transform duration-200 ${
                showHowItWorks ? 'rotate-180' : ''
              }`}
            />
          </button>

          <AnimatePresence initial={false}>
            {showHowItWorks && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="px-4 pb-4 pt-1 border-t border-slate-100 space-y-3 text-xs text-slate-600 leading-relaxed"
              >
                <div>
                  <p className="font-bold text-slate-900">1. Choose your working method</p>
                  <p className="mt-0.5">
                    Start with Randomly Assigned Material or choose Fixed Material and select your preferred plan in the Orders tab.
                  </p>
                </div>
                <div>
                  <p className="font-bold text-slate-900">2. Complete your assigned orders</p>
                  <p className="mt-0.5">
                    Every completed order returns your material cost plus commission straight into your GOM wallet balance.
                  </p>
                </div>
                <div>
                  <p className="font-bold text-slate-900">3. Withdraw after your cycle</p>
                  <p className="mt-0.5">
                    Once all required orders in your chosen method are completed, full withdrawal unlocks directly to your bank or mobile wallet.
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* SECONDARY SWITCH-ACCOUNT ACTION */}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 text-xs font-semibold text-slate-500 hover:text-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut size={14} />
            <span>Sign out and switch account</span>
          </button>
        </div>
      </main>

      {/* THUMB-ZONE STICKY SAFE-AREA CTA FOOTER */}
      <footer className="bg-white/95 backdrop-blur-md border-t border-slate-200/90 px-4 sm:px-5 pt-3 pb-[calc(0.875rem+var(--app-safe-bottom))] shrink-0">
        {selectedMode && (
          <p className="text-[11px] font-medium text-slate-500 text-center mb-2 truncate">
            {selectedMode === 'fixed'
              ? 'Next: choose one of the 5 Fixed Material levels in Orders'
              : 'Next: begin Order 1 of 15 in your progressive cycle'}
          </p>
        )}
        <button
          type="button"
          disabled={!selectedMode || isSubmitting}
          onClick={handleConfirm}
          className={`w-full h-12 px-5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
            selectedMode && !isSubmitting
              ? selectedMode === 'fixed'
                ? 'bg-bronze hover:bg-bronze-hover active:scale-[0.985] text-white shadow-sm focus-visible:ring-bronze cursor-pointer'
                : 'bg-deep-forest hover:bg-deep-forest-light active:scale-[0.985] text-white shadow-sm focus-visible:ring-deep-forest cursor-pointer'
              : 'bg-slate-200 text-slate-400 cursor-not-allowed'
          }`}
        >
          {isSubmitting ? (
            <>
              <Loader2 size={16} className="animate-spin shrink-0" />
              <span>Saving setup...</span>
            </>
          ) : selectedMode === 'random' ? (
            <>
              <span className="truncate">Continue with Random Material</span>
              <ArrowRight size={16} className="shrink-0" />
            </>
          ) : selectedMode === 'fixed' ? (
            <>
              <span className="truncate">Continue with Fixed Material</span>
              <ArrowRight size={16} className="shrink-0" />
            </>
          ) : (
            <span>Select a Method to Continue</span>
          )}
        </button>
      </footer>
    </div>
  );
};
