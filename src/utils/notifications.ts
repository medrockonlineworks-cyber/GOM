/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Capacitor, registerPlugin } from '@capacitor/core';

export type NotificationPermissionState = 'granted' | 'denied' | 'prompt' | 'unsupported';

export interface NotificationPermissionStatus {
  granted: boolean;
  state: NotificationPermissionState;
  systemEnabled: boolean;
}

export interface AppNotificationPayload {
  id?: number;
  title: string;
  body: string;
  tag?: string;
  /** Bypass user preference check (used only when user explicitly taps "Send Test"). */
  force?: boolean;
}

interface AppNotificationsNativePlugin {
  checkNotificationPermission(): Promise<NotificationPermissionStatus>;
  requestNotificationPermission(): Promise<NotificationPermissionStatus>;
  openNotificationSettings(): Promise<{ opened: boolean }>;
  showNotification(options: {
    id?: number;
    title: string;
    body: string;
    tag?: string;
  }): Promise<{ shown: boolean; id?: number; reason?: string }>;
  scheduleNotification(options: {
    id?: number;
    title: string;
    body: string;
    tag?: string;
    delayMs: number;
  }): Promise<{ scheduled: boolean; id?: number; reason?: string }>;
  cancelScheduledNotification(options: {
    id: number;
  }): Promise<{ cancelled: boolean }>;
  cancelAllNotifications(): Promise<{ cleared: boolean }>;
}

const AppNotificationsNative = registerPlugin<AppNotificationsNativePlugin>('AppNotifications');

const PREF_ENABLED_KEY = 'gom_push_notifications_enabled';
const PROMPTED_ONCE_KEY = 'gom_push_notifications_prompted';
const NOTIFIED_EVENTS_KEY = 'gom_notified_event_keys_v1';
const MAX_TRACKED_EVENT_KEYS = 200;

export function isAndroidNativeNotificationsAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function isNotificationsUserEnabled(): boolean {
  try {
    const raw = localStorage.getItem(PREF_ENABLED_KEY);
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function setNotificationsUserEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(PREF_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage failures
  }
}

export function hasAutoPromptedNotifications(): boolean {
  try {
    return localStorage.getItem(PROMPTED_ONCE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markAutoPromptedNotifications(): void {
  try {
    localStorage.setItem(PROMPTED_ONCE_KEY, 'true');
  } catch {
    // Ignore storage failures
  }
}

function loadNotifiedKeys(): string[] {
  try {
    const raw = localStorage.getItem(NOTIFIED_EVENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function hasNotifiedEvent(eventKey: string): boolean {
  if (!eventKey) return false;
  return loadNotifiedKeys().includes(eventKey);
}

export function markNotifiedEvent(eventKey: string): void {
  if (!eventKey) return;
  try {
    const list = loadNotifiedKeys();
    if (list.includes(eventKey)) return;
    const next = [...list, eventKey].slice(-MAX_TRACKED_EVENT_KEYS);
    localStorage.setItem(NOTIFIED_EVENTS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage failures
  }
}

export async function getNotificationPermissionStatus(): Promise<NotificationPermissionStatus> {
  if (isAndroidNativeNotificationsAvailable()) {
    try {
      const res = await AppNotificationsNative.checkNotificationPermission();
      return {
        granted: Boolean(res?.granted),
        state: (res?.state as NotificationPermissionState) || (res?.granted ? 'granted' : 'prompt'),
        systemEnabled: Boolean(res?.systemEnabled),
      };
    } catch {
      return { granted: false, state: 'unsupported', systemEnabled: false };
    }
  }

  if (typeof window !== 'undefined' && 'Notification' in window) {
    const perm = window.Notification.permission;
    const granted = perm === 'granted';
    const state: NotificationPermissionState =
      perm === 'granted' ? 'granted' : perm === 'denied' ? 'denied' : 'prompt';
    return { granted, state, systemEnabled: granted };
  }

  return { granted: false, state: 'unsupported', systemEnabled: false };
}

export async function requestAppNotificationPermission(): Promise<NotificationPermissionStatus> {
  if (isAndroidNativeNotificationsAvailable()) {
    try {
      const res = await AppNotificationsNative.requestNotificationPermission();
      return {
        granted: Boolean(res?.granted),
        state: (res?.state as NotificationPermissionState) || (res?.granted ? 'granted' : 'denied'),
        systemEnabled: Boolean(res?.systemEnabled),
      };
    } catch {
      return { granted: false, state: 'denied', systemEnabled: false };
    }
  }

  if (typeof window !== 'undefined' && 'Notification' in window) {
    try {
      const perm = await window.Notification.requestPermission();
      const granted = perm === 'granted';
      const state: NotificationPermissionState =
        perm === 'granted' ? 'granted' : perm === 'denied' ? 'denied' : 'prompt';
      return { granted, state, systemEnabled: granted };
    } catch {
      return { granted: false, state: 'denied', systemEnabled: false };
    }
  }

  return { granted: false, state: 'unsupported', systemEnabled: false };
}

export async function openAppNotificationSettings(): Promise<boolean> {
  if (!isAndroidNativeNotificationsAvailable()) {
    return false;
  }
  try {
    const res = await AppNotificationsNative.openNotificationSettings();
    return Boolean(res?.opened);
  } catch {
    return false;
  }
}

export async function sendAppNotification(payload: AppNotificationPayload): Promise<boolean> {
  if (!payload.force && !isNotificationsUserEnabled()) {
    return false;
  }

  const title = payload.title.trim() || 'GOM';
  const body = payload.body.trim();
  if (!body) return false;

  if (isAndroidNativeNotificationsAvailable()) {
    try {
      const res = await AppNotificationsNative.showNotification({
        id: payload.id,
        title,
        body,
        tag: payload.tag,
      });
      return Boolean(res?.shown);
    } catch {
      return false;
    }
  }

  if (typeof window !== 'undefined' && 'Notification' in window && window.Notification.permission === 'granted') {
    try {
      new window.Notification(title, {
        body,
        tag: payload.tag,
      });
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

export async function sendUniqueAppNotification(
  eventKey: string,
  payload: AppNotificationPayload
): Promise<boolean> {
  if (hasNotifiedEvent(eventKey)) {
    return false;
  }
  const shown = await sendAppNotification(payload);
  if (shown) {
    markNotifiedEvent(eventKey);
  }
  return shown;
}

export async function scheduleAppNotification(
  payload: AppNotificationPayload & { id: number; delayMs: number }
): Promise<boolean> {
  if (!payload.force && !isNotificationsUserEnabled()) {
    return false;
  }
  if (!isAndroidNativeNotificationsAvailable() || payload.delayMs <= 0) {
    return false;
  }
  const title = payload.title.trim() || 'GOM';
  const body = payload.body.trim();
  if (!body) return false;

  try {
    const res = await AppNotificationsNative.scheduleNotification({
      id: payload.id,
      title,
      body,
      tag: payload.tag,
      delayMs: Math.round(payload.delayMs),
    });
    return Boolean(res?.scheduled);
  } catch {
    return false;
  }
}

export async function cancelScheduledAppNotification(id: number): Promise<void> {
  if (!isAndroidNativeNotificationsAvailable()) {
    return;
  }
  try {
    await AppNotificationsNative.cancelScheduledNotification({ id });
  } catch {
    // Ignore cancellation failures
  }
}
