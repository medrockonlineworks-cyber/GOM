/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor, PluginListenerHandle } from '@capacitor/core';
import { isSamePhone, useApp } from './AppContext';
import {
  AppNotificationPayload,
  NotificationPermissionState,
  getNotificationPermissionStatus,
  hasAutoPromptedNotifications,
  isAndroidNativeNotificationsAvailable,
  isNotificationsUserEnabled,
  markAutoPromptedNotifications,
  openAppNotificationSettings,
  requestAppNotificationPermission,
  sendAppNotification,
  sendUniqueAppNotification,
  setNotificationsUserEnabled,
} from '../utils/notifications';

interface NotificationContextValue {
  permissionState: NotificationPermissionState;
  isGranted: boolean;
  isEnabled: boolean;
  isNativeAndroid: boolean;
  refreshPermission: () => Promise<void>;
  enableNotifications: () => Promise<boolean>;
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
  const isNativeAndroid = isAndroidNativeNotificationsAvailable();

  const pendingActivationNoticeRef = useRef(false);

  const sendActivationNotification = useCallback(async (): Promise<boolean> => {
    return sendAppNotification({
      title: 'GOM Notifications Active',
      body: 'You will receive instant alerts for account updates, announcements, and new versions.',
      tag: 'gom-notifications-active',
      force: true,
    });
  }, []);

  const refreshPermission = useCallback(async () => {
    const status = await getNotificationPermissionStatus();
    setPermissionState(status.state);
    setIsGranted(status.granted);

    if (status.granted && pendingActivationNoticeRef.current && isNotificationsUserEnabled()) {
      pendingActivationNoticeRef.current = false;
      void sendActivationNotification();
    }
  }, [sendActivationNotification]);

  // Check initial permission & refresh when app returns from Android Settings
  useEffect(() => {
    void refreshPermission();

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
      window.removeEventListener('focus', onFocus);
      if (handle) {
        void handle.remove();
      }
    };
  }, [refreshPermission]);

  // Prompt Android 13+ notification permission once cleanly after sign-in on APK
  useEffect(() => {
    if (!isNativeAndroid || !currentUser || hasAutoPromptedNotifications()) {
      return;
    }

    const timer = window.setTimeout(async () => {
      const current = await getNotificationPermissionStatus();
      if (current.granted) {
        setPermissionState('granted');
        setIsGranted(true);
        markAutoPromptedNotifications();
        return;
      }
      if (current.state === 'prompt') {
        markAutoPromptedNotifications();
        const requested = await requestAppNotificationPermission();
        setPermissionState(requested.state);
        setIsGranted(requested.granted);
        if (requested.granted) {
          setNotificationsUserEnabled(true);
          setIsEnabled(true);
          void sendActivationNotification();
        }
      }
    }, 3000);

    return () => window.clearTimeout(timer);
  }, [isNativeAndroid, currentUser, sendActivationNotification]);

  const enableNotificationsInternal = useCallback(async (sendConfirmation: boolean): Promise<boolean> => {
    setNotificationsUserEnabled(true);
    setIsEnabled(true);

    const status = await getNotificationPermissionStatus();
    if (status.granted) {
      setPermissionState('granted');
      setIsGranted(true);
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

    const requested = await requestAppNotificationPermission();
    setPermissionState(requested.state);
    setIsGranted(requested.granted);

    if (requested.granted) {
      pendingActivationNoticeRef.current = false;
      if (sendConfirmation) {
        void sendActivationNotification();
      }
      return true;
    }

    if (isNativeAndroid) {
      pendingActivationNoticeRef.current = sendConfirmation;
      await openAppNotificationSettings();
    }

    return false;
  }, [isNativeAndroid, sendActivationNotification]);

  const enableNotifications = useCallback(async (): Promise<boolean> => {
    return enableNotificationsInternal(true);
  }, [enableNotificationsInternal]);

  const toggleNotifications = useCallback(async () => {
    if (isEnabled && isGranted) {
      pendingActivationNoticeRef.current = false;
      setNotificationsUserEnabled(false);
      setIsEnabled(false);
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

  // --- Live Event Watchers (only notify on NEW changes after initial snapshot) ---
  const txSnapshotRef = useRef<Map<string, string> | null>(null);
  const announcementIdsRef = useRef<Set<string> | null>(null);
  const repliedTicketIdsRef = useRef<Set<string> | null>(null);
  const trackedUserIdRef = useRef<string | null>(null);

  // Reset snapshots when active user changes
  useEffect(() => {
    const uid = currentUser?.id ?? null;
    if (trackedUserIdRef.current !== uid) {
      trackedUserIdRef.current = uid;
      txSnapshotRef.current = null;
      repliedTicketIdsRef.current = null;
    }
  }, [currentUser?.id]);

  // 1. Watch user transactions (recharge / withdrawal approvals & rejections, new bonuses)
  useEffect(() => {
    if (!currentUser) return;
    const userTxs = (transactions || []).filter((tx) => tx.userId === currentUser.id);

    if (txSnapshotRef.current === null) {
      const initial = new Map<string, string>();
      for (const tx of userTxs) {
        initial.set(tx.id, tx.status);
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

      // Brand-new bonus credit
      if (!prevStatus && (tx.type === 'welcome_bonus' || tx.type === 'referral_bonus' || tx.type === 'gift_reward')) {
        void sendUniqueAppNotification(`bonus:${tx.id}`, {
          title: 'Reward Credited',
          body: `${formatPrice(tx.amount)} has been added to your GOM wallet balance.`,
          tag: `bonus-${tx.id}`,
        });
      }
    }

    txSnapshotRef.current = nextMap;
  }, [currentUser, transactions, formatPrice]);

  // 2. Watch official announcements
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

  // 3. Watch support ticket replies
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
        toggleNotifications,
        openSettings,
        sendTestNotification,
        notify,
      }}
    >
      {children}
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
