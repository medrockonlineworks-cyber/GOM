/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Capacitor, registerPlugin } from '@capacitor/core';
import { secureStorage } from './crypto';

interface DevicePasskeyPluginInterface {
  isAvailable(): Promise<{
    available: boolean;
    hasBiometrics: boolean;
    hasDeviceCredential: boolean;
    methodsLabel: string;
  }>;
  authenticate(options?: {
    title?: string;
    subtitle?: string;
  }): Promise<{
    verified: boolean;
    cancelled?: boolean;
    errorCode?: number;
    message?: string;
  }>;
}

const DevicePasskeyNative = registerPlugin<DevicePasskeyPluginInterface>('DevicePasskey');

export interface DevicePasskeyAvailability {
  available: boolean;
  isNativeAndroid: boolean;
  methodsLabel: string;
}

export interface DevicePasskeyVerifyResult {
  verified: boolean;
  cancelled?: boolean;
  credentialId?: string;
  message?: string;
}

export interface LocalPasskeyRecord {
  userId: string;
  phoneNumber: string;
  deviceId: string;
  credentialId?: string;
  activatedAt: string;
}

const LOCAL_PASSKEY_REGISTRY_KEY = 'gom_device_passkeys';

export function isAndroidNativePasskeyAvailable(): boolean {
  try {
    return (
      Capacitor.isNativePlatform() &&
      Capacitor.getPlatform() === 'android' &&
      Capacitor.isPluginAvailable('DevicePasskey')
    );
  } catch {
    return false;
  }
}

function normalizePhoneDigits(phone: string): string {
  return String(phone || '').replace(/\D/g, '');
}

function phonesMatch(p1: string, p2: string): boolean {
  const c1 = normalizePhoneDigits(p1);
  const c2 = normalizePhoneDigits(p2);
  if (!c1 || !c2) return false;
  if (c1 === c2) return true;
  if (c1.endsWith(c2) || c2.endsWith(c1)) {
    return Math.min(c1.length, c2.length) >= 9;
  }
  return false;
}

export function getLocalPasskeyRecords(): LocalPasskeyRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = secureStorage.getItem(LOCAL_PASSKEY_REGISTRY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalPasskeyRecord(record: LocalPasskeyRecord): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = getLocalPasskeyRecords().filter(
      (r) => r.userId !== record.userId && !phonesMatch(r.phoneNumber, record.phoneNumber)
    );
    secureStorage.setItem(LOCAL_PASSKEY_REGISTRY_KEY, JSON.stringify([record, ...existing]));
  } catch {
    // Ignore storage errors
  }
}

export function removeLocalPasskeyRecord(userId: string, phoneNumber?: string): void {
  if (typeof window === 'undefined') return;
  try {
    const filtered = getLocalPasskeyRecords().filter(
      (r) => r.userId !== userId && (!phoneNumber || !phonesMatch(r.phoneNumber, phoneNumber))
    );
    secureStorage.setItem(LOCAL_PASSKEY_REGISTRY_KEY, JSON.stringify(filtered));
  } catch {
    // Ignore storage errors
  }
}

export function findLocalPasskeyRecord(
  phoneNumberOrUserId: string
): LocalPasskeyRecord | undefined {
  const records = getLocalPasskeyRecords();
  return records.find(
    (r) => r.userId === phoneNumberOrUserId || phonesMatch(r.phoneNumber, phoneNumberOrUserId)
  );
}

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (base64.length % 4)) % 4;
  const padded = base64 + '='.repeat(padLen);
  const binary = atob(padded);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function checkDevicePasskeyAvailability(): Promise<DevicePasskeyAvailability> {
  if (isAndroidNativePasskeyAvailable()) {
    try {
      const res = await DevicePasskeyNative.isAvailable();
      return {
        available: Boolean(res?.available),
        isNativeAndroid: true,
        methodsLabel: res?.methodsLabel || 'Fingerprint, Face ID, PIN, Pattern, or Password',
      };
    } catch {
      return {
        available: false,
        isNativeAndroid: true,
        methodsLabel: 'Device lock unavailable',
      };
    }
  }

  if (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
  ) {
    try {
      const available = await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      return {
        available,
        isNativeAndroid: false,
        methodsLabel: available
          ? 'Device Passkey (Fingerprint, Face ID, PIN, or Pattern)'
          : 'No device passkey available in this browser',
      };
    } catch {
      return {
        available: false,
        isNativeAndroid: false,
        methodsLabel: 'No device passkey available',
      };
    }
  }

  return {
    available: false,
    isNativeAndroid: false,
    methodsLabel: 'No device passkey available',
  };
}

/**
 * Triggers real device authentication (Fingerprint, Face ID, Pattern, PIN, or Password)
 * to activate Device Passkey inside the app.
 */
export async function activateDevicePasskeyOnDevice(
  userId: string,
  phoneNumber: string
): Promise<DevicePasskeyVerifyResult> {
  if (isAndroidNativePasskeyAvailable()) {
    try {
      const res = await DevicePasskeyNative.authenticate({
        title: "Verify it's you",
        subtitle: 'Activate Device Passkey with fingerprint, Face ID, PIN, or pattern',
      });
      if (res?.verified) {
        return { verified: true, credentialId: `android-device-lock:${userId}` };
      }
      return {
        verified: false,
        cancelled: Boolean(res?.cancelled),
        message: res?.message || 'Device verification was not completed.',
      };
    } catch (err: any) {
      return {
        verified: false,
        message: err?.message || 'Unable to verify device passkey.',
      };
    }
  }

  // WebAuthn Platform Authenticator fallback for supported browsers
  if (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    typeof navigator !== 'undefined' &&
    navigator.credentials &&
    typeof window.PublicKeyCredential !== 'undefined'
  ) {
    try {
      const available =
        await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      if (!available) {
        return {
          verified: false,
          message:
            'No device screen lock or biometric passkey is available on this browser. Please activate on your Android device with a screen lock set.',
        };
      }
      const challenge = new Uint8Array(32);
      window.crypto.getRandomValues(challenge);
      const userIdBytes = new TextEncoder().encode(userId.slice(0, 64));

      const cred = (await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: 'GOM Global Online Market' },
          user: {
            id: userIdBytes,
            name: phoneNumber,
            displayName: phoneNumber,
          },
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 },
            { type: 'public-key', alg: -257 },
          ],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required',
            residentKey: 'preferred',
          },
          timeout: 60000,
        },
      })) as PublicKeyCredential | null;

      if (cred && cred.rawId) {
        return {
          verified: true,
          credentialId: bufferToBase64Url(cred.rawId),
        };
      }
      return { verified: false, cancelled: true, message: 'Passkey activation was cancelled.' };
    } catch (err: any) {
      const isCancelled = err?.name === 'NotAllowedError' || err?.name === 'AbortError';
      return {
        verified: false,
        cancelled: isCancelled,
        message: isCancelled
          ? 'Device verification was cancelled.'
          : 'Could not activate device passkey on this browser. Please ensure your device has a screen lock (PIN, pattern, fingerprint, or Face ID).',
      };
    }
  }

  return {
    verified: false,
    message:
      'Device Passkey requires a device with Fingerprint, Face ID, PIN, Pattern, or Password enabled.',
  };
}

/**
 * Triggers real device authentication (Fingerprint, Face ID, Pattern, PIN, or Password)
 * to verify identity during Forgot Password recovery.
 */
export async function verifyDevicePasskeyOnDevice(
  storedCredentialId?: string
): Promise<DevicePasskeyVerifyResult> {
  if (isAndroidNativePasskeyAvailable()) {
    try {
      const res = await DevicePasskeyNative.authenticate({
        title: "Verify it's you",
        subtitle: 'Confirm with your fingerprint, Face ID, PIN, or pattern to recover your password',
      });
      if (res?.verified) {
        return { verified: true };
      }
      return {
        verified: false,
        cancelled: Boolean(res?.cancelled),
        message: res?.message || 'Device verification failed.',
      };
    } catch (err: any) {
      return {
        verified: false,
        message: err?.message || 'Unable to verify device passkey.',
      };
    }
  }

  if (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    typeof navigator !== 'undefined' &&
    navigator.credentials &&
    typeof window.PublicKeyCredential !== 'undefined'
  ) {
    try {
      const challenge = new Uint8Array(32);
      window.crypto.getRandomValues(challenge);

      const allowCredentials: PublicKeyCredentialDescriptor[] | undefined =
        storedCredentialId && !storedCredentialId.startsWith('android-device-lock:')
          ? [
              {
                type: 'public-key',
                id: base64UrlToUint8Array(storedCredentialId),
                transports: ['internal'],
              },
            ]
          : undefined;

      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge,
          allowCredentials,
          userVerification: 'required',
          timeout: 60000,
        },
      });

      if (assertion) {
        return { verified: true };
      }
      return { verified: false, cancelled: true, message: 'Device verification was cancelled.' };
    } catch (err: any) {
      const isCancelled = err?.name === 'NotAllowedError' || err?.name === 'AbortError';
      return {
        verified: false,
        cancelled: isCancelled,
        message: isCancelled
          ? 'Device verification was cancelled.'
          : 'Could not verify your device passkey.',
      };
    }
  }

  return {
    verified: false,
    message: 'Device passkey verification is not supported on this browser.',
  };
}

/**
 * Generates a cryptographically strong 8-character short-time password
 * using unambiguous uppercase letters and digits.
 */
export function generateShortTimePassword(length: number = 8): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const randomBytes = new Uint8Array(length);
  if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
    window.crypto.getRandomValues(randomBytes);
  } else {
    for (let i = 0; i < length; i++) {
      randomBytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let code = '';
  for (let i = 0; i < length; i++) {
    code += alphabet[randomBytes[i] % alphabet.length];
  }
  return code;
}
