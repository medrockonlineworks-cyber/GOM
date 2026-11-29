/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor, PluginListenerHandle } from '@capacitor/core';
import { Bell } from 'lucide-react';
import { isSamePhone, useApp } from './AppContext';
import { getUserRequiredOrderCount } from '../utils/materialModes';
import { maskAccountNumber } from '../utils/translations';
import {
  AppNotificationPayload,
  NotificationPermissionState,
  cancelScheduledAppNotification,
  getNotificationPermissionStatus,
  hasNotifiedEvent,
  isAndroidNativeNotificationsAvailable,
  isNotificationsUserEnabled,
  markAutoPromptedNotifications,
  openAppNotificationSettings,
  requestAppNotificationPermission,
  scheduleAppNotification,
  sendAppNotification,
  sendUniqueAppNotification,
  setNotificationsUserEnabled,
} from '../utils/notifications';

const ORDER_COOLDOWN_NOTIF_ID = 5501;
const ORDER_COOLDOWN_MS = 5 * 60 * 1000;
const FRESH_BONUS_WINDOW_MS = 30 * 1000;

interface NotificationContextValue {
  permissionState: NotificationPermissionState;
  isGranted: boolean;
  isEnabled: boolean;
  isNativeAndroid: boolean;
  refreshPermission: () => Promise<void>;
  enableNotifications: () => Promise<boolean>;
  requestPermissionBeforeRegister: () => Promise<boolean>;
  toggleNotifications: () => Promise<void>;
  openSettings: () => Promise<void>;
  sendTestNotification: () => Promise<boolean>;
  notify: (payload: AppNotificationPayload) => Promise<boolean>;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, transactions, announcements, supportMessages, formatPrice } = useApp();

  const [permissionState, setPermissionState] = useState<NotificationPermissionState>('prompt');
  const [isGranted, setIsGranted] = useState(false);
  const [isEnabled, setIsEnabled] = useState<boolean>(() => isNotificationsUserEnabled());
  const [showPermissionPrompt, setShowPermissionPrompt] = useState(false);
  const isNativeAndroid = isAndroidNativeNotificationsAvailable();

  const pendingActivationNoticeRef = useRef(false);
  const isPromptingRef = useRef(false);
  const reaskTimerRef = useRef<number | null>(null);

  const sendActivationNotification = useCallback(async (): Promise<boolean> => {
    return sendAppNotification({
      title: 'GOM Notifications Active',
      body: 'You will receive instant alerts for account updates, announcements, and new versions.',
      tag: 'gom-notifications-active',
      force: true,
    });
  }, []);

  const clearReaskTimer = useCallback(() => {
    if (reaskTimerRef.current !== null) {
      window.clearTimeout(reaskTimerRef.current);
      reaskTimerRef.current = null;
    }
  }, []);

  const promptUntilAllowed = useCallback(async () => {
    if (isPromptingRef.current) return;
    isPromptingRef.current = true;
    try {
      const status = await getNotificationPermissionStatus();
      setPermissionState(status.state);
      setIsGranted(status.granted);

      if (status.granted) {
        setShowPermissionPrompt(false);
        clearReaskTimer();
        return;
      }

      if (status.state === 'unsupported') {
        setShowPermissionPrompt(false);
        return;
      }

      if (isNativeAndroid && status.state === 'prompt') {
        markAutoPromptedNotifications();
        const requested = await requestAppNotificationPermission();
        setPermissionState(requested.state);
        setIsGranted(requested.granted);
        if (requested.granted) {
          setNotificationsUserEnabled(true);
          setIsEnabled(true);
          setShowPermissionPrompt(false);
          clearReaskTimer();
          void sendActivationNotification();
          return;
        }
      }

      // Still not allowed: show clean minimal prompt so it keeps asking until allowed
      setShowPermissionPrompt(true);
    } finally {
      isPromptingRef.current = false;
    }
  }, [clearReaskTimer, isNativeAndroid, sendActivationNotification]);

  const scheduleReask = useCallback(() => {
    clearReaskTimer();
    reaskTimerRef.current = window.setTimeout(() => {
      void promptUntilAllowed();
    }, 15_000);
  }, [clearReaskTimer, promptUntilAllowed]);

  const refreshPermission = useCallback(async () => {
    const status = await getNotificationPermissionStatus();
    setPermissionState(status.state);
    setIsGranted(status.granted);

    if (status.granted) {
      setShowPermissionPrompt(false);
      clearReaskTimer();
      if (pendingActivationNoticeRef.current && isNotificationsUserEnabled()) {
        pendingActivationNoticeRef.current = false;
        void sendActivationNotification();
      }
      return;
    }

    if (isNativeAndroid && status.state !== 'unsupported') {
      void promptUntilAllowed();
    }
  }, [clearReaskTimer, isNativeAndroid, promptUntilAllowed, sendActivationNotification]);

  // Check initial permission, ask immediately if not allowed, and re-ask whenever app returns to foreground
  useEffect(() => {
    const initTimer = window.setTimeout(() => {
      void promptUntilAllowed();
    }, 600);

    let handle: PluginListenerHandle | null = null;
    if (Capacitor.isNativePlatform()) {
      CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          void refreshPermission();
        }
      })
        .then((h) => {
          handle = h;
        })
        .catch(() => {
          // Ignore listener registration errors
        });
    }

    const onFocus = () => {
      void refreshPermission();
    };
    window.addEventListener('focus', onFocus);

    return () => {
      window.clearTimeout(initTimer);
      clearReaskTimer();
      window.removeEventListener('focus', onFocus);
      if (handle) {
        void handle.remove();
      }
    };
  }, [clearReaskTimer, promptUntilAllowed, refreshPermission]);

  // Re-ask after sign-in/registration if permission is still not granted
  useEffect(() => {
    if (!currentUser || isGranted || permissionState === 'unsupported') {
      return;
    }
    const timer = window.setTimeout(() => {
      void promptUntilAllowed();
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [currentUser?.id, isGranted, permissionState, promptUntilAllowed]);

  const enableNotificationsInternal = useCallback(async (sendConfirmation: boolean): Promise<boolean> => {
    setNotificationsUserEnabled(true);
    setIsEnabled(true);

    const status = await getNotificationPermissionStatus();
    if (status.granted) {
      setPermissionState('granted');
      setIsGranted(true);
      setShowPermissionPrompt(false);
      clearReaskTimer();
      pendingActivationNoticeRef.current = false;
      if (sendConfirmation) {
        void sendActivationNotification();
      }
      return true;
    }

    if (status.state === 'denied' && isNativeAndroid) {
      pendingActivationNoticeRef.current = sendConfirmation;
      await openAppNotificationSettings();
      return false;
    }

    markAutoPromptedNotifications();
    const requested = await requestAppNotificationPermission();
    setPermissionState(requested.state);
    setIsGranted(requested.granted);

    if (requested.granted) {
      setShowPermissionPrompt(false);
      clearReaskTimer();
      pendingActivationNoticeRef.current = false;
      if (sendConfirmation) {
        void sendActivationNotification();
      }
      return true;
    }

    if (isNativeAndroid) {
      pendingActivationNoticeRef.current = sendConfirmation;
      await openAppNotificationSettings();
    } else {
      setShowPermissionPrompt(true);
    }

    return false;
  }, [clearReaskTimer, isNativeAndroid, sendActivationNotification]);

  const enableNotifications = useCallback(async (): Promise<boolean> => {
    return enableNotificationsInternal(true);
  }, [enableNotificationsInternal]);

  const requestPermissionBeforeRegister = useCallback(async (): Promise<boolean> => {
    const status = await getNotificationPermissionStatus();
    if (status.granted) {
      setPermissionState('granted');
      setIsGranted(true);
      setShowPermissionPrompt(false);
      clearReaskTimer();
      return true;
    }
    if (status.state === 'unsupported') {
      setPermissionState('unsupported');
      setIsGranted(false);
      return false;
    }
    if (status.state !== 'prompt') {
      setPermissionState(status.state);
      setIsGranted(false);
      setShowPermissionPrompt(true);
      return false;
    }

    markAutoPromptedNotifications();
    const requested = await requestAppNotificationPermission();
    setPermissionState(requested.state);
    setIsGranted(requested.granted);
    if (requested.granted) {
      setNotificationsUserEnabled(true);
      setIsEnabled(true);
      setShowPermissionPrompt(false);
      clearReaskTimer();
      void sendActivationNotification();
      return true;
    }

    setShowPermissionPrompt(true);
    return false;
  }, [clearReaskTimer, sendActivationNotification]);

  const toggleNotifications = useCallback(async () => {
    if (isEnabled && isGranted) {
      pendingActivationNoticeRef.current = false;
      setNotificationsUserEnabled(false);
      setIsEnabled(false);
      void cancelScheduledAppNotification(ORDER_COOLDOWN_NOTIF_ID);
      return;
    }
    await enableNotificationsInternal(true);
  }, [enableNotificationsInternal, isEnabled, isGranted]);

  const openSettings = useCallback(async () => {
    setNotificationsUserEnabled(true);
    setIsEnabled(true);
    pendingActivationNoticeRef.current = true;
    await openAppNotificationSettings();
  }, []);

  const sendTestNotification = useCallback(async (): Promise<boolean> => {
    const isAdminAccount = Boolean(
      currentUser && (currentUser.role === 'admin' || isSamePhone(currentUser.phoneNumber, '0926193920'))
    );
    if (!isAdminAccount) return false;

    const granted = isGranted ? true : await enableNotificationsInternal(false);
    if (!granted) return false;

    return sendActivationNotification();
  }, [currentUser, enableNotificationsInternal, isGranted, sendActivationNotification]);

  const notify = useCallback(async (payload: AppNotificationPayload): Promise<boolean> => {
    return sendAppNotification(payload);
  }, []);

  // --- Live Event Watchers ---
  const txSnapshotRef = useRef<Map<string, string> | null>(null);
  const announcementIdsRef = useRef<Set<string> | null>(null);
  const repliedTicketIdsRef = useRef<Set<string> | null>(null);
  const withdrawalAccountRef = useRef<string | null>(null);
  const trackedUserIdRef = useRef<string | null>(null);

  // Reset per-user snapshots when active user changes
  useEffect(() => {
    const uid = currentUser?.id ?? null;
    if (trackedUserIdRef.current !== uid) {
      trackedUserIdRef.current = uid;
      txSnapshotRef.current = null;
      repliedTicketIdsRef.current = null;
      withdrawalAccountRef.current = null;
      if (!uid) {
        void cancelScheduledAppNotification(ORDER_COOLDOWN_NOTIF_ID);
      }
    }
  }, [currentUser?.id]);

  // 1. Watch user transactions: completed orders, withdrawals (ordered/approved/rejected), recharges, bonuses
  useEffect(() => {
    if (!currentUser) return;
    const userTxs = (transactions || []).filter((tx) => tx.userId === currentUser.id);

    const notifyBonusTx = (tx: (typeof userTxs)[number]) => {
      if (tx.type === 'welcome_bonus') {
        void sendUniqueAppNotification(`bonus:${tx.id}`, {
          title: 'Welcome Bonus Received',
          body: `You received ${formatPrice(tx.amount)} welcome bonus in your GOM wallet.`,
          tag: `bonus-${tx.id}`,
        });
      } else if (tx.type === 'referral_bonus') {
        void sendUniqueAppNotification(`bonus:${tx.id}`, {
          title: 'Referral Bonus Received',
          body: `You received ${formatPrice(tx.amount)} referral bonus in your GOM wallet.`,
          tag: `bonus-${tx.id}`,
        });
      } else if (tx.type === 'gift_reward') {
        void sendUniqueAppNotification(`bonus:${tx.id}`, {
          title: 'Bonus Received',
          body: `You received ${formatPrice(tx.amount)} gift bonus in your GOM wallet.`,
          tag: `bonus-${tx.id}`,
        });
      } else if (
        tx.type === 'recharge' &&
        tx.accountNumberOrRef === 'SYSTEM_MANUAL' &&
        tx.status === 'approved'
      ) {
        void sendUniqueAppNotification(`bonus:${tx.id}`, {
          title: 'Bonus Received',
          body: `You received ${formatPrice(tx.amount)} bonus in your GOM wallet.`,
          tag: `bonus-${tx.id}`,
        });
      }
    };

    if (txSnapshotRef.current === null) {
      const initial = new Map<string, string>();
      const now = Date.now();
      for (const tx of userTxs) {
        initial.set(tx.id, tx.status);
        // Notify newly registered users immediately for freshly credited bonuses (e.g. welcome bonus)
        const createdAtMs = tx.createdAt ? new Date(tx.createdAt).getTime() : 0;
        if (createdAtMs > 0 && now - createdAtMs <= FRESH_BONUS_WINDOW_MS) {
          notifyBonusTx(tx);
        }
      }
      txSnapshotRef.current = initial;
      return;
    }

    const prevMap = txSnapshotRef.current;
    const nextMap = new Map<string, string>();

    for (const tx of userTxs) {
      nextMap.set(tx.id, tx.status);
      const prevStatus = prevMap.get(tx.id);

      // Status transition on existing recharge/withdrawal
      if (prevStatus && prevStatus !== tx.status) {
        if (tx.type === 'recharge' && tx.status === 'approved') {
          void sendUniqueAppNotification(`tx:${tx.id}:approved`, {
            title: 'Recharge Approved',
            body: `Your deposit of ${formatPrice(tx.amount)} has been credited to your GOM wallet.`,
            tag: `tx-${tx.id}`,
          });
        } else if (tx.type === 'recharge' && tx.status === 'rejected') {
          void sendUniqueAppNotification(`tx:${tx.id}:rejected`, {
            title: 'Recharge Update',
            body: `Your recharge request of ${formatPrice(tx.amount)} was not approved. Please check your transaction history.`,
            tag: `tx-${tx.id}`,
          });
        } else if (tx.type === 'withdraw' && tx.status === 'approved') {
          void sendUniqueAppNotification(`tx:${tx.id}:approved`, {
            title: 'Withdrawal Approved',
            body: `Your withdrawal of ${formatPrice(tx.amount)} to ${tx.bankName || 'your account'} has been approved.`,
            tag: `tx-${tx.id}`,
          });
        } else if (tx.type === 'withdraw' && tx.status === 'rejected') {
          void sendUniqueAppNotification(`tx:${tx.id}:rejected`, {
            title: 'Withdrawal Update',
            body: `Your withdrawal request of ${formatPrice(tx.amount)} was returned. Check Withdrawal Logs for details.`,
            tag: `tx-${tx.id}`,
          });
        }
      }

      // Brand-new transaction events
      if (!prevStatus) {
        // Completed order reward
        if (tx.type === 'reward') {
          const orderMatch = tx.description?.match(/Order\s+#?(\d+)/i);
          const completedCount = (currentUser.completedOrderIds || []).length;
          const requiredOrders = getUserRequiredOrderCount(currentUser);
          const orderNum = orderMatch ? Number(orderMatch[1]) : Math.max(1, completedCount);
          const hasMoreOrders = completedCount < requiredOrders;

          void sendUniqueAppNotification(`order:${tx.id}`, {
            title: `Order #${orderNum} Completed`,
            body: hasMoreOrders
              ? `You earned ${formatPrice(tx.amount)}! Your next order will be ready in 5 minutes.`
              : `Congratulations! You earned ${formatPrice(tx.amount)} and completed all ${requiredOrders} orders.`,
            tag: `order-${tx.id}`,
          });
        }

        // Withdrawal ordered successfully (0-72 hours payout notice)
        if (
          tx.type === 'withdraw' &&
          tx.status === 'pending' &&
          tx.accountNumberOrRef !== 'SYSTEM_MANUAL'
        ) {
          void sendUniqueAppNotification(`tx:${tx.id}:ordered`, {
            title: 'Withdrawal Ordered Successfully',
            body: `Your withdrawal of ${formatPrice(tx.amount)} has been ordered successfully. Your withdrawal will be paid within 0-72 hours.`,
            tag: `tx-${tx.id}-ordered`,
          });
        }

        // Bonus received (welcome, referral, gift code, or admin bonus credit)
        notifyBonusTx(tx);
      }
    }

    txSnapshotRef.current = nextMap;
  }, [currentUser, transactions, formatPrice]);

  // 2. Watch 5-minute order cooldown & notify right when 5 minutes arrive (foreground + Android background)
  useEffect(() => {
    if (!currentUser || !currentUser.lastOrderCompletedAt || !isEnabled || !isGranted) {
      if (!currentUser?.lastOrderCompletedAt) {
        void cancelScheduledAppNotification(ORDER_COOLDOWN_NOTIF_ID);
      }
      return;
    }

    const completedCount = (currentUser.completedOrderIds || []).length;
    const requiredOrders = getUserRequiredOrderCount(currentUser);
    if (completedCount >= requiredOrders) {
      void cancelScheduledAppNotification(ORDER_COOLDOWN_NOTIF_ID);
      return;
    }

    const completedAtMs = new Date(currentUser.lastOrderCompletedAt).getTime();
    if (!Number.isFinite(completedAtMs)) {
      return;
    }

    const remainingMs = completedAtMs + ORDER_COOLDOWN_MS - Date.now();
    const eventKey = `cooldown:${currentUser.id}:${currentUser.lastOrderCompletedAt}`;

    if (remainingMs <= 0 || hasNotifiedEvent(eventKey)) {
      return;
    }

    const title = '5 Minutes Arrived — Next Order Ready';
    const body = 'Your 5-minute wait is over. Open GOM now to complete your next order.';

    // Schedule native Android AlarmManager notification so it fires even if app is minimized/closed
    void scheduleAppNotification({
      id: ORDER_COOLDOWN_NOTIF_ID,
      delayMs: remainingMs,
      title,
      body,
      tag: 'gom-order-cooldown',
    });

    // Foreground/web timer fires right on the exact second and cancels the backup alarm to avoid duplicates
    const timer = window.setTimeout(() => {
      void cancelScheduledAppNotification(ORDER_COOLDOWN_NOTIF_ID);
      void sendUniqueAppNotification(eventKey, {
        id: ORDER_COOLDOWN_NOTIF_ID,
        title,
        body,
        tag: 'gom-order-cooldown',
      });
    }, remainingMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    currentUser?.id,
    currentUser?.lastOrderCompletedAt,
    currentUser?.completedOrderIds?.length,
    isEnabled,
    isGranted,
  ]);

  // 3. Watch withdrawal account registration / updates
  useEffect(() => {
    if (!currentUser) return;
    const bank = (currentUser.withdrawalBank || '').trim();
    const accNo = (currentUser.withdrawalAccNo || '').trim();
    const accName = (currentUser.withdrawalAccName || '').trim();
    const signature = bank && accNo ? `${bank}|${accNo}|${accName}` : '';

    if (withdrawalAccountRef.current === null) {
      withdrawalAccountRef.current = signature;
      return;
    }

    if (signature && signature !== withdrawalAccountRef.current) {
      withdrawalAccountRef.current = signature;
      void sendAppNotification({
        title: 'Withdrawal Account Registered',
        body: `Your withdrawal account (${bank} • ${maskAccountNumber(accNo)}) has been registered successfully.`,
        tag: `withdraw-account-${currentUser.id}`,
      });
    } else if (!signature && withdrawalAccountRef.current) {
      withdrawalAccountRef.current = '';
    }
  }, [
    currentUser?.id,
    currentUser?.withdrawalBank,
    currentUser?.withdrawalAccNo,
    currentUser?.withdrawalAccName,
  ]);

  // 4. Watch official announcements
  useEffect(() => {
    const list = announcements || [];
    if (announcementIdsRef.current === null) {
      announcementIdsRef.current = new Set(list.map((a) => a.id));
      return;
    }

    const prevIds = announcementIdsRef.current;
    const nextIds = new Set<string>();
    for (const ann of list) {
      nextIds.add(ann.id);
      if (!prevIds.has(ann.id) && ann.title) {
        void sendUniqueAppNotification(`ann:${ann.id}`, {
          title: ann.title,
          body: ann.content || 'A new GOM announcement is available.',
          tag: `ann-${ann.id}`,
        });
      }
    }
    announcementIdsRef.current = nextIds;
  }, [announcements]);

  // 5. Watch support ticket replies
  useEffect(() => {
    if (!currentUser) return;
    const userTickets = (supportMessages || []).filter((m) => m.userId === currentUser.id);
    const repliedIds = new Set(
      userTickets.filter((m) => Boolean(m.reply && m.reply.trim())).map((m) => m.id)
    );

    if (repliedTicketIdsRef.current === null) {
      repliedTicketIdsRef.current = repliedIds;
      return;
    }

    const prevReplied = repliedTicketIdsRef.current;
    for (const ticket of userTickets) {
      if (ticket.reply && ticket.reply.trim() && !prevReplied.has(ticket.id)) {
        void sendUniqueAppNotification(`support:${ticket.id}`, {
          title: 'Support Reply Received',
          body: ticket.reply.trim(),
          tag: `support-${ticket.id}`,
        });
      }
    }
    repliedTicketIdsRef.current = repliedIds;
  }, [currentUser, supportMessages]);

  return (
    <NotificationContext.Provider
      value={{
        permissionState,
        isGranted,
        isEnabled,
        isNativeAndroid,
        refreshPermission,
        enableNotifications,
        requestPermissionBeforeRegister,
        toggleNotifications,
        openSettings,
        sendTestNotification,
        notify,
      }}
    >
      {children}

      {showPermissionPrompt && !isGranted && permissionState !== 'unsupported' && (
        <div
          className="fixed inset-0 z-[90] bg-slate-950/55 backdrop-blur-xs flex items-center justify-center px-5"
          role="dialog"
          aria-modal="true"
          aria-label="Allow Push Notifications"
        >
          <div className="w-full max-w-xs bg-white rounded-2xl p-5 shadow-2xl border border-slate-200/80 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#1C2B2D] text-amber-300 flex items-center justify-center mx-auto">
              <Bell size={22} />
            </div>
            <h3 className="text-base font-extrabold text-slate-900 leading-snug">
              Allow Push Notifications
            </h3>
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowPermissionPrompt(false);
                  scheduleReask();
                }}
                className="flex-1 min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-xs font-bold text-slate-600 transition-all cursor-pointer"
              >
                Not Now
              </button>
              <button
                type="button"
                onClick={() => {
                  void enableNotifications();
                }}
                className="flex-1 min-h-[44px] px-3 py-2.5 rounded-xl bg-[#1C2B2D] hover:bg-[#142022] active:scale-[0.98] text-xs font-extrabold text-white transition-all cursor-pointer"
              >
                Allow
              </button>
            </div>
          </div>
        </div>
      )}
    </NotificationContext.Provider>
  );
};

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used inside NotificationProvider');
  }
  return ctx;
}
