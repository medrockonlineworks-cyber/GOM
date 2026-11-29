/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { useNotifications } from '../context/NotificationContext';
import { useTranslation } from '../utils/translations';
import LanguageSelector from './LanguageSelector';
import { motion } from 'motion/react';
import { Phone, Lock, Eye, EyeOff, KeyRound, ShoppingBag, Landmark, ArrowLeft, Coins, Users, ShieldCheck, PlusCircle, CheckCircle2, ChevronDown, Sparkles, AlertCircle, User, Bell, Fingerprint } from 'lucide-react';
import { secureStorage } from '../utils/crypto';
import { verifyDevicePasskeyOnDevice } from '../utils/passkey';

type AuthView = 'login' | 'register' | 'forgot';

const COUNTRIES = [
  { code: '+86', name: 'China (+86)', flag: '🇨🇳' },
  { code: '+253', name: 'Djibouti (+253)', flag: '🇩🇯' },
  { code: '+251', name: 'Ethiopia (+251)', flag: '🇪🇹' },
  { code: '+254', name: 'Kenya (+254)', flag: '🇰🇪' },
  { code: '+234', name: 'Nigeria (+234)', flag: '🇳🇬' },
  { code: '+966', name: 'Saudi Arabia (+966)', flag: '🇸🇦' },
  { code: '+252', name: 'Somalia (+252)', flag: '🇸🇴' },
  { code: '+211', name: 'South Sudan (+211)', flag: '🇸🇸' },
  { code: '+249', name: 'Sudan (+249)', flag: '🇸🇩' },
  { code: '+971', name: 'UAE (+971)', flag: '🇦🇪' },
  { code: '+44', name: 'UK (+44)', flag: '🇬🇧' },
  { code: '+1', name: 'USA/Canada (+1)', flag: '🇺🇸' },
  { code: '', name: 'Local', flag: '📱' },
];

const getFlagEmoji = (countryCode: string): string => {
  if (!countryCode) return '📍';
  const codePoints = countryCode
    .toUpperCase()
    .split('')
    .map(char => 127397 + char.charCodeAt(0));
  try {
    return String.fromCodePoint(...codePoints);
  } catch (e) {
    return '📍';
  }
};

const getFullPhoneNumber = (code: string, rawPhone: string) => {
  let clean = String(rawPhone || '').trim().replace(/\s+/g, '');
  if (!clean) return '';
  if (clean.startsWith('+')) {
    return clean;
  }
  if (!code) {
    return clean;
  }
  const numericCode = code.replace(/\D/g, '');
  if (numericCode && clean.startsWith(numericCode)) {
    return `+${clean}`;
  }
  if (clean.startsWith('0')) {
    clean = clean.substring(1);
  }
  return `${code}${clean}`;
};

export const AuthScreens: React.FC = () => {
  const { 
    login, 
    register, 
    checkPasskeyRecoveryEligibility,
    issueTemporaryPasswordAfterPasskey,
    language, 
    setLanguage, 
    isAdminDevice, 
    users, 
    savedAccounts, 
    switchAccount, 
    removeSavedAccount, 
    formatPrice 
  } = useApp();
  const { t } = useTranslation(language);
  const {
    permissionState: notifPermission,
    isGranted: notifGranted,
    isNativeAndroid: isNotifNativeAndroid,
    enableNotifications,
    requestPermissionBeforeRegister,
    notify,
  } = useNotifications();
  const detectExistingAccountOnDevice = () => {
    if (typeof window === 'undefined') return false;
    if (savedAccounts && savedAccounts.length > 0) return true;
    if (localStorage.getItem('gom_device_registered_phone')) return true;
    if (secureStorage.getItem('gom_remembered_phone')) return true;
    if (localStorage.getItem('gom_has_logged_in') === 'true') return true;
    try {
      const rawSaved =
        localStorage.getItem('gom_saved_accounts') ||
        window.localStorage.getItem('gom_saved_accounts_plain');
      if (rawSaved) {
        const parsed = JSON.parse(rawSaved);
        if (
          Array.isArray(parsed) &&
          parsed.some((a: any) => a && a.phoneNumber && a.phoneNumber !== '+251910324589')
        ) {
          return true;
        }
      }
    } catch {
      // Ignore storage parse errors
    }
    const deviceId = localStorage.getItem('gom_device_id');
    if (deviceId && Array.isArray(users) && users.some((u) => u && u.deviceId === deviceId)) {
      return true;
    }
    return false;
  };

  const userManuallySwitchedViewRef = useRef(false);
  const [view, setView] = useState<AuthView>(() =>
    detectExistingAccountOnDevice() ? 'login' : 'register'
  );
  
  // Remember Me state
  const [rememberMe, setRememberMe] = useState(() => {
    return secureStorage.getItem('gom_remember_me') !== 'false';
  });

  // Inputs
  const [phoneNumber, setPhoneNumber] = useState(() => {
    const remember = secureStorage.getItem('gom_remember_me') !== 'false';
    return remember ? (secureStorage.getItem('gom_remembered_phone') || '') : '';
  });
  const [loginCountryCode, setLoginCountryCode] = useState(() => {
    const remember = secureStorage.getItem('gom_remember_me') !== 'false';
    return remember ? (secureStorage.getItem('gom_remembered_country_code') || '+251') : '+251';
  });
  const [registerCountryCode, setRegisterCountryCode] = useState('+251');
  const [forgotCountryCode, setForgotCountryCode] = useState('+251');
  const [registerUsername, setRegisterUsername] = useState('');

  const [password, setPassword] = useState(() => {
    const remember = secureStorage.getItem('gom_remember_me') !== 'false';
    return remember ? (secureStorage.getItem('gom_remembered_pass') || '') : '';
  });
  const [confirmPassword, setConfirmPassword] = useState('');
  
  // Visual indicators
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [recoveryNotice, setRecoveryNotice] = useState<{
    phoneNumber: string;
    expiresInMinutes: number;
    notificationDelivered: boolean;
  } | null>(null);

  const handleToggleRememberMe = (checked: boolean) => {
    setRememberMe(checked);
    secureStorage.setItem('gom_remember_me', checked ? 'true' : 'false');
    if (!checked) {
      secureStorage.removeItem('gom_remembered_phone');
      secureStorage.removeItem('gom_remembered_country_code');
      secureStorage.removeItem('gom_remembered_pass');
    }
  };

  const normalizePhone = (phone: string) => (phone || '').replace(/[^0-9]/g, '');

  const isMatchingPhone = (p1: string, p2: string) => {
    const c1 = normalizePhone(p1);
    const c2 = normalizePhone(p2);
    if (!c1 || !c2) return false;
    if (c1 === c2) return true;
    if (c1.endsWith(c2) || c2.endsWith(c1)) {
      const minLen = Math.min(c1.length, c2.length);
      return minLen >= 9;
    }
    return false;
  };

  const isDeviceAdmin = Boolean(
    isAdminDevice ||
    (typeof window !== 'undefined' && (
      sessionStorage.getItem('gom_admin_auth_active') === 'true' ||
      (localStorage.getItem('gom_admin_device') === 'true' && (savedAccounts && savedAccounts.some(a => a.role === 'admin' || isMatchingPhone(a.phoneNumber, '0926193920') || isMatchingPhone(a.phoneNumber, '0951560276'))))
    ))
  );

  // Country Geolocation Detection
  const [detectedCountry, setDetectedCountry] = useState<{ iso: string; name: string; flag: string; phoneCode: string } | null>(null);
  const [isDetecting, setIsDetecting] = useState(false);

  React.useEffect(() => {
    const fetchCountry = async () => {
      setIsDetecting(true);
      
      const apis = [
        {
          url: 'https://ipwho.is/',
          parse: (data: any) => {
            if (data && data.country_code) {
              const iso = data.country_code.toUpperCase();
              return {
                iso,
                name: data.country || '',
                phoneCode: data.country_phone ? (data.country_phone.startsWith('+') ? data.country_phone : '+' + data.country_phone) : '',
              };
            }
            return null;
          }
        },
        {
          url: 'https://freeipapi.com/api/json',
          parse: (data: any) => {
            if (data && data.countryCode) {
              const iso = data.countryCode.toUpperCase();
              const phoneCodes: Record<string, string> = { ET: '+251', KE: '+254', NG: '+234' };
              return {
                iso,
                name: data.countryName || '',
                phoneCode: phoneCodes[iso] || '',
              };
            }
            return null;
          }
        },
        {
          url: 'https://api.country.is',
          parse: (data: any) => {
            if (data && data.country) {
              const iso = data.country.toUpperCase();
              const phoneCodes: Record<string, string> = { ET: '+251', KE: '+254', NG: '+234' };
              const names: Record<string, string> = { ET: 'Ethiopia', KE: 'Kenya', NG: 'Nigeria' };
              return {
                iso,
                name: names[iso] || data.country,
                phoneCode: phoneCodes[iso] || '',
              };
            }
            return null;
          }
        },
        {
          url: 'https://ipapi.co/json/',
          parse: (data: any) => {
            if (data && data.country_code) {
              const iso = data.country_code.toUpperCase();
              return {
                iso,
                name: data.country_name || '',
                phoneCode: data.country_calling_code || '',
              };
            }
            return null;
          }
        }
      ];

      let detectedInfo: { iso: string; name: string; flag: string; phoneCode: string } | null = null;

      for (const api of apis) {
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 2500); // 2.5s timeout per request
          const res = await fetch(api.url, { signal: controller.signal });
          clearTimeout(timeoutId);
          
          if (res.ok) {
            const data = await res.json();
            const parsed = api.parse(data);
            if (parsed) {
              detectedInfo = {
                ...parsed,
                flag: getFlagEmoji(parsed.iso)
              };
              break;
            }
          }
        } catch (e) {
          // Suppress errors entirely for sequential fallbacks to keep the console pristine
        }
      }

      if (detectedInfo) {
        setDetectedCountry(detectedInfo);
        const iso = detectedInfo.iso;
        if (iso === 'ET') {
          setRegisterCountryCode('+251');
        } else if (iso === 'KE') {
          setRegisterCountryCode('+254');
        } else if (iso === 'NG') {
          setRegisterCountryCode('+234');
        }
      } else {
        // Ultimate Timezone-based Fallback (completely offline/failsafe)
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        let info = { iso: 'ET', name: 'Ethiopia', flag: '🇪🇹', phoneCode: '+251' };
        let isSupported = true;
        if (tz.includes('Addis_Ababa')) {
          info = { iso: 'ET', name: 'Ethiopia', flag: '🇪🇹', phoneCode: '+251' };
        } else if (tz.includes('Nairobi')) {
          info = { iso: 'KE', name: 'Kenya', flag: '🇰🇪', phoneCode: '+254' };
        } else if (tz.includes('Lagos')) {
          info = { iso: 'NG', name: 'Nigeria', flag: '🇳🇬', phoneCode: '+234' };
        } else {
          info = { iso: 'US', name: 'United States', flag: '🇺🇸', phoneCode: '+1' };
          isSupported = false;
        }
        setDetectedCountry(info);
        if (isSupported) {
          setRegisterCountryCode(info.phoneCode);
        }
      }
      setIsDetecting(false);
    };

    fetchCountry();
  }, []);

  const getCountryMismatchError = () => {
    if (!detectedCountry) return null;
    
    const supportedISOs = ['ET', 'KE', 'NG'];
    if (!supportedISOs.includes(detectedCountry.iso)) {
      return null; // Handled by separate isUnsupported block
    }

    const isoToCode: Record<string, string> = {
      ET: '+251',
      KE: '+254',
      NG: '+234',
    };

    const expectedCode = isoToCode[detectedCountry.iso];
    if (registerCountryCode !== expectedCode) {
      const selectedCountryObj = COUNTRIES.find(c => c.code === registerCountryCode);
      const selectedName = selectedCountryObj ? selectedCountryObj.name.split(' (')[0] : 'another country';
      
      return `We detected that your current location is ${detectedCountry.name}, but you selected ${selectedName}. You cannot register for a different location. Please register using your current country.`;
    }

    return null;
  };

  const resetState = (targetView?: AuthView, options?: { keepPhone?: boolean; clearPassword?: boolean }) => {
    const remember = secureStorage.getItem('gom_remember_me') !== 'false';
    if (!options?.keepPhone) {
      setPhoneNumber(
        (targetView === 'login' || targetView === 'forgot') && remember
          ? (secureStorage.getItem('gom_remembered_phone') || '')
          : ''
      );
      setLoginCountryCode(
        targetView === 'login' && remember
          ? (secureStorage.getItem('gom_remembered_country_code') || '+251')
          : '+251'
      );
      setForgotCountryCode(
        targetView === 'forgot' && remember
          ? (secureStorage.getItem('gom_remembered_country_code') || '+251')
          : '+251'
      );
    }
    setRegisterCountryCode('+251');
    setRegisterUsername('');
    setPassword(
      options?.clearPassword
        ? ''
        : targetView === 'login' && remember
          ? (secureStorage.getItem('gom_remembered_pass') || '')
          : ''
    );
    setConfirmPassword('');
    setError(null);
    setSuccess(null);
    setRecoveryNotice(null);
  };

  const handleSwitchView = (newView: AuthView, options?: { keepPhone?: boolean; clearPassword?: boolean }) => {
    userManuallySwitchedViewRef.current = true;
    resetState(newView, options);
    setView(newView);
  };

  // If a device-bound existing account finishes loading before the user interacts, open Login automatically
  useEffect(() => {
    if (
      userManuallySwitchedViewRef.current ||
      view !== 'register' ||
      phoneNumber.trim() ||
      password.trim() ||
      registerUsername.trim()
    ) {
      return;
    }
    if (detectExistingAccountOnDevice()) {
      try {
        localStorage.setItem('gom_has_logged_in', 'true');
      } catch {
        // Ignore storage errors
      }
      resetState('login');
      setView('login');
    }
  }, [savedAccounts, users]);

  // Keep asking to allow push notifications when on the Register screen until allowed
  useEffect(() => {
    if (view !== 'register' || notifGranted || notifPermission === 'unsupported') {
      return;
    }
    if (!isNotifNativeAndroid) {
      return;
    }
    const timer = window.setTimeout(() => {
      void requestPermissionBeforeRegister();
    }, 400);
    return () => window.clearTimeout(timer);
  }, [view, notifGranted, notifPermission, isNotifNativeAndroid, requestPermissionBeforeRegister]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      const fullPhone = getFullPhoneNumber(loginCountryCode, phoneNumber);
      const res = await login(fullPhone, password);
      if (!res.success) {
        setError(res.message);
      } else {
        try {
          localStorage.setItem('gom_has_logged_in', 'true');
        } catch {
          // Ignore storage errors
        }
        if (res.usedTempPassword) {
          // Do not persist a one-time temporary password as the remembered password
          secureStorage.setItem('gom_remember_me', rememberMe ? 'true' : 'false');
          if (rememberMe) {
            secureStorage.setItem('gom_remembered_phone', phoneNumber);
            secureStorage.setItem('gom_remembered_country_code', loginCountryCode);
          }
          secureStorage.removeItem('gom_remembered_pass');
        } else if (rememberMe) {
          secureStorage.setItem('gom_remember_me', 'true');
          secureStorage.setItem('gom_remembered_phone', phoneNumber);
          secureStorage.setItem('gom_remembered_country_code', loginCountryCode);
          secureStorage.setItem('gom_remembered_pass', password);
        } else {
          secureStorage.setItem('gom_remember_me', 'false');
          secureStorage.removeItem('gom_remembered_phone');
          secureStorage.removeItem('gom_remembered_country_code');
          secureStorage.removeItem('gom_remembered_pass');
        }
      }
    } catch (err: any) {
      setError('An error occurred during login.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const isUnsupported = (!isDeviceAdmin && detectedCountry) ? !['ET', 'KE', 'NG'].includes(detectedCountry.iso) : false;
    if (isUnsupported) {
      setError('GOM is currently unavailable in your country. Registration has not yet opened for your location. Please wait until GOM officially launches in your country.');
      return;
    }

    if (!isDeviceAdmin) {
      const hasBoundAccount = typeof window !== 'undefined'
        ? Boolean(
            localStorage.getItem('gom_device_registered_phone') ||
            (savedAccounts && savedAccounts.length > 0 && !savedAccounts.some(a => a.role === 'admin' || isMatchingPhone(a.phoneNumber, '0926193920') || isMatchingPhone(a.phoneNumber, '0951560276')))
          )
        : false;
      if (hasBoundAccount) {
        setError('Only one account can be registered per device. This device is already registered with an existing account. Please sign in instead.');
        return;
      }
    }

    const mismatchError = !isDeviceAdmin ? getCountryMismatchError() : null;
    if (mismatchError) {
      setError(mismatchError);
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsLoading(true);
    try {
      // Ask to allow push notifications before completing registration if not yet allowed
      if (!notifGranted && notifPermission !== 'unsupported') {
        await requestPermissionBeforeRegister();
      }

      const fullPhone = getFullPhoneNumber(registerCountryCode, phoneNumber);
      const res = await register(fullPhone, password, undefined, registerUsername.trim() || undefined);
      if (res.success) {
        setSuccess(res.message);
        try {
          localStorage.setItem('gom_has_logged_in', 'true');
        } catch {
          // Ignore storage errors
        }
        if (rememberMe) {
          secureStorage.setItem('gom_remember_me', 'true');
          secureStorage.setItem('gom_remembered_phone', phoneNumber);
          secureStorage.setItem('gom_remembered_country_code', registerCountryCode);
          secureStorage.setItem('gom_remembered_pass', password);
        } else {
          secureStorage.setItem('gom_remember_me', 'false');
          secureStorage.removeItem('gom_remembered_phone');
          secureStorage.removeItem('gom_remembered_country_code');
          secureStorage.removeItem('gom_remembered_pass');
        }
        // Instant success, context automatically redirects current session
      } else {
        setError(res.message);
      }
    } catch (err: any) {
      setError('An error occurred during registration.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setRecoveryNotice(null);

    const trimmedPhone = phoneNumber.trim();
    if (!trimmedPhone) {
      setError('Please enter your registered phone number.');
      return;
    }

    setIsLoading(true);
    try {
      const fullPhone = getFullPhoneNumber(forgotCountryCode, trimmedPhone);

      // 1. Check whether this account exists and has Device Passkey activated beforehand inside the app
      const eligibility = await checkPasskeyRecoveryEligibility(fullPhone);
      if (!eligibility.eligible) {
        setError(eligibility.message);
        return;
      }

      // 2. Ask user to verify it is them using their device passkey (Fingerprint, Face ID, PIN, Pattern, Password)
      const verifyResult = await verifyDevicePasskeyOnDevice(eligibility.credentialId);
      if (!verifyResult.verified) {
        setError(verifyResult.message || 'Device passkey verification failed. Please try again.');
        return;
      }

      // 3. Ensure notification permission so the short-time password push notification can be delivered
      if (!notifGranted && notifPermission !== 'unsupported') {
        await enableNotifications();
      }

      // 4. Issue short-time (10 min) password and send it via push notification for that phone number
      const issueRes = await issueTemporaryPasswordAfterPasskey(fullPhone);
      if (!issueRes.success || !issueRes.tempPassword) {
        setError(issueRes.message || 'Could not generate a temporary password.');
        return;
      }

      const delivered = await notify({
        title: 'GOM Temporary Password',
        body: `Phone ${issueRes.phoneNumber}: Your temporary password is ${issueRes.tempPassword}. Valid for ${issueRes.expiresInMinutes || 10} minutes. Sign in and change your password in Settings.`,
        tag: 'gom-temp-password',
        force: true,
      });

      setRecoveryNotice({
        phoneNumber: issueRes.phoneNumber || fullPhone,
        expiresInMinutes: issueRes.expiresInMinutes || 10,
        notificationDelivered: delivered,
      });
      setSuccess(
        delivered
          ? `Identity verified! A temporary password has been sent via notification for ${issueRes.phoneNumber || fullPhone}.`
          : 'Identity verified, but push notifications are blocked on this device. Please allow notifications and try again.'
      );
    } catch {
      setError('Could not complete device passkey recovery. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-slate-950 flex flex-col sm:items-center sm:justify-center sm:py-12 sm:px-4 relative overflow-hidden bg-[radial-gradient(ellipse_at_top_right,rgba(16,185,129,0.06),transparent_60%),radial-gradient(ellipse_at_bottom_left,rgba(212,163,89,0.04),transparent_60%)]">
      {/* Background decoration elements */}
      <div className="hidden sm:block absolute top-[-10%] left-[-10%] w-[50%] h-[50%] rounded-full bg-emerald-500/5 blur-[120px] pointer-events-none animate-[pulse_8s_infinite_alternate]" />
      <div className="hidden sm:block absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] rounded-full bg-amber-500/3 blur-[120px] pointer-events-none animate-[pulse_10s_infinite_alternate]" />

      {/* Main card container */}
      <div className="w-full sm:max-w-md bg-white sm:rounded-[28px] sm:shadow-[0_25px_60px_rgba(0,0,0,0.25)] sm:border sm:border-slate-100/80 flex flex-col overflow-hidden min-h-[100dvh] sm:min-h-0 sm:max-h-[92vh]">
        {/* Top Banner Accent */}
        <div className="bg-gradient-to-br from-[#0F2022] via-[#162E30] to-[#0C1A1C] text-white px-6 pb-10 safe-top-banner flex flex-col items-center justify-center shrink-0 shadow-md relative overflow-hidden border-b border-emerald-950/20">
          <div className="absolute inset-0 opacity-15 bg-[radial-gradient(ellipse_at_center,rgba(212,163,89,0.35),transparent_70%)]" />
          <div className="absolute inset-0 bg-[linear-gradient(45deg,transparent_25%,rgba(255,255,255,0.02)_50%,transparent_75%)] bg-[length:250px_250px] animate-[pulse_6s_infinite_alternate]" />
          
          {/* Floating Language Changer for non-authenticated users */}
          <div className="absolute safe-top-float right-4 z-20 flex items-center gap-1.5">
            <LanguageSelector />
          </div>

          <h1 className="text-3.5xl font-black uppercase tracking-[0.25em] text-white">GOM</h1>
          <div className="h-[2px] w-12 bg-gradient-to-r from-transparent via-bronze to-transparent my-2" />
          <p className="text-amber-400/95 text-[9px] uppercase tracking-[0.18em] text-center font-extrabold">
            {t('authorizedTerminal')}
          </p>
        </div>

        {/* Main Form container with Motion page swaps */}
        <div className="flex-1 px-6 pt-8 safe-bottom-form flex flex-col justify-between bg-white sm:max-h-[600px] overflow-y-auto">
          
          {/* LOGIN VIEW */}
          {view === 'login' && (
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              className="flex-1 flex flex-col justify-between"
            >
              <div>
                <div className="mb-4">
                  <h2 className="text-xl font-black tracking-tight text-slate-800">{t('signIn')}</h2>
                </div>

                <form onSubmit={handleLogin} className="space-y-4">
                  {error && (
                    <motion.div 
                      initial={{ scale: 0.95, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      className="p-3 bg-red-50 text-red-600 rounded-xl text-xs font-semibold border border-red-100 flex items-center gap-2 text-left"
                    >
                      <span className="w-1.5 h-1.5 bg-red-500 rounded-full shrink-0" />
                      <span>{error}</span>
                    </motion.div>
                  )}

                  <div>
                    <label className="block text-[10px] font-extrabold text-slate-500 uppercase tracking-widest mb-1.5">{t('phoneLabel')}</label>
                    <div className="flex gap-2">
                      <select
                        value={loginCountryCode}
                        onChange={(e) => setLoginCountryCode(e.target.value)}
                        className="bg-slate-50 text-slate-800 text-sm px-3.5 py-3 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-bronze/40 focus:border-bronze focus:bg-white transition-all font-extrabold cursor-pointer shadow-xs min-w-[95px] text-center"
                      >
                        {COUNTRIES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.flag} {c.code || 'Local'}
                          </option>
                        ))}
                      </select>
                      <div className="relative flex-1 group">
                        <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 group-focus-within:text-bronze transition-colors">
                          <Phone size={16} />
                        </span>
                        <input
                          type="tel"
                          autoComplete="tel"
                          required
                          placeholder={loginCountryCode === '+251' ? t('ethiopianPhonePlaceholder') : t('phonePlaceholder')}
                          value={phoneNumber}
                          onChange={(e) => setPhoneNumber(e.target.value)}
                          className="w-full bg-slate-50 text-slate-800 text-sm pl-10 pr-4 py-3 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-bronze/40 focus:border-bronze focus:bg-white transition-all font-medium placeholder-slate-400/80 shadow-xs"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-[10px] font-extrabold text-slate-500 uppercase tracking-widest">{t('passwordLabel')}</label>
                      <button 
                        type="button" 
                        onClick={() => handleSwitchView('forgot')}
                        className="text-xs text-bronze hover:text-bronze-hover hover:underline font-bold transition-all cursor-pointer"
                      >
                        {t('forgotPassword')}
                      </button>
                    </div>
                    <div className="relative group">
                      <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 group-focus-within:text-bronze transition-colors">
                        <Lock size={16} />
                      </span>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        placeholder="••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full bg-slate-50 text-slate-800 text-sm pl-10 pr-10 py-3 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-bronze/40 focus:border-bronze focus:bg-white transition-all font-medium placeholder-slate-400/80 shadow-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 transition-colors"
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between select-none py-1">
                    <label className="flex items-center gap-2.5 cursor-pointer text-xs text-slate-600 font-semibold group">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => handleToggleRememberMe(e.target.checked)}
                        className="w-4.5 h-4.5 text-bronze border-slate-300 rounded-lg focus:ring-bronze bg-slate-50 cursor-pointer accent-bronze transition-all"
                      />
                      <span className="group-hover:text-slate-800 transition-colors">{t('rememberMe')} (Password)</span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full bg-gradient-to-r from-bronze to-bronze-hover hover:from-bronze-hover hover:to-bronze text-white font-extrabold py-3.5 px-4 rounded-xl shadow-[0_4px_14px_rgba(212,163,89,0.3)] hover:shadow-[0_6px_20px_rgba(212,163,89,0.4)] active:scale-[0.98] transition-all flex items-center justify-center text-sm gap-2 mt-2 disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
                  >
                    {isLoading ? (
                      <div className="flex items-center gap-2">
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>{t('signingIn')}</span>
                      </div>
                    ) : (
                      t('signIn')
                    )}
                  </button>
                </form>

                <div className="text-center mt-6">
                  <button 
                    onClick={() => handleSwitchView('register')}
                    className="text-xs text-bronze hover:text-bronze-hover hover:underline font-bold transition-all"
                  >
                    {t('dontHaveAcc')}
                  </button>
                </div>
              </div>
            </motion.div>
          )}

          {/* REGISTER VIEW */}
          {view === 'register' && (() => {
            const mismatchError = !isDeviceAdmin ? getCountryMismatchError() : null;
            const isUnsupported = (!isDeviceAdmin && detectedCountry) ? !['ET', 'KE', 'NG'].includes(detectedCountry.iso) : false;
            return (
              <motion.div
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="flex-1 flex flex-col justify-between"
              >
                <div>
                  <div className="mb-4">
                    <h2 className="text-xl font-black tracking-tight text-slate-800">{t('createNewAccount')}</h2>
                  </div>

                  {/* Geolocation Status Message */}
                  {isDetecting ? (
                    <div className="bg-slate-50 border border-slate-100 rounded-2xl p-3 mb-4 flex items-center justify-between shadow-xs text-left">
                      <div className="flex items-center gap-2">
                        <div className="w-4 h-4 border-2 border-slate-300 border-t-bronze rounded-full animate-spin" />
                        <span className="text-xs font-bold text-slate-500">{t('detectingLocation')}</span>
                      </div>
                    </div>
                  ) : detectedCountry ? (
                    <div className="bg-slate-50 border border-slate-100 rounded-2xl p-3.5 mb-4 flex items-center justify-between shadow-xs text-left">
                      <div className="flex items-center gap-2">
                        <span className="text-xl leading-none">{detectedCountry.flag}</span>
                        <div>
                          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{t('detectedCountry')}</p>
                          <p className="text-xs font-black text-slate-800">{detectedCountry.name}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {isUnsupported ? (
                          <span className="bg-red-50 text-red-600 text-[9px] font-black uppercase px-2.5 py-1 rounded-full border border-red-100">
                            {t('locationUnavailable')}
                          </span>
                        ) : mismatchError ? (
                          <span className="bg-amber-50 text-amber-600 text-[9px] font-black uppercase px-2.5 py-1 rounded-full border border-amber-100 animate-pulse">
                            {t('locationMismatch')}
                          </span>
                        ) : (
                          <span className="bg-emerald-50 text-emerald-600 text-[9px] font-black uppercase px-2.5 py-1 rounded-full border border-emerald-100">
                            {t('locationMatched')}
                          </span>
                        )}
                      </div>
                    </div>
                  ) : null}

                  {/* Unsupported country blocking message */}
                  {isUnsupported && detectedCountry && (
                    <motion.div 
                      initial={{ scale: 0.95, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      className="p-4 bg-red-50 text-red-600 rounded-2xl text-xs font-semibold border border-red-100 flex flex-col gap-1.5 mb-4 shadow-xs text-left animate-pulse"
                    >
                      <span className="font-black text-xs text-red-700 flex items-center gap-1.5 uppercase tracking-wide">
                        🚫 {t('locationRestricted')}
                      </span>
                      <p className="text-red-600 font-bold leading-relaxed">
                        {t('gomUnavailableCountry')}
                      </p>
                    </motion.div>
                  )}

                  {/* Mismatch error messaging */}
                  {mismatchError && (
                    <motion.div 
                      initial={{ scale: 0.95, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      className="p-4 bg-red-50 text-red-600 rounded-2xl text-xs font-semibold border border-red-100 flex flex-col gap-1.5 mb-4 shadow-xs text-left"
                    >
                      <span className="font-black text-xs text-red-700 flex items-center gap-1.5 uppercase tracking-wide">
                        ⚠️ {t('registrationFailed')}
                      </span>
                      <p className="text-red-600 font-bold leading-relaxed">
                        {mismatchError}
                      </p>
                    </motion.div>
                  )}

                  <form onSubmit={handleRegister} className="space-y-4">
                    {error && !mismatchError && !isUnsupported && (
                      <motion.div 
                        initial={{ scale: 0.95, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="p-3 bg-red-50 text-red-600 rounded-xl text-xs font-semibold border border-red-100 flex items-center gap-2 text-left"
                      >
                        <span className="w-1.5 h-1.5 bg-red-500 rounded-full shrink-0" />
                        <span>{error}</span>
                      </motion.div>
                    )}

                  {success && (
                    <motion.div 
                      initial={{ scale: 0.95, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      className="p-3 bg-emerald-50 text-emerald-600 rounded-xl text-xs font-semibold border border-emerald-100 flex items-center gap-2"
                    >
                      <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full shrink-0" />
                      <span>{success}</span>
                    </motion.div>
                  )}

                  {!notifGranted && notifPermission !== 'unsupported' && (
                    <div className="px-3.5 py-2.5 bg-amber-50/80 border border-amber-200/80 rounded-xl flex items-center justify-between gap-2.5 text-left">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                          <Bell size={15} />
                        </div>
                        <span className="block text-xs font-extrabold text-slate-800 truncate">
                          Allow Push Notifications
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void enableNotifications()}
                        className="px-3.5 py-1.5 rounded-lg bg-[#1C2B2D] hover:bg-[#142022] active:scale-95 text-white text-[11px] font-extrabold shrink-0 cursor-pointer transition-all"
                      >
                        Allow
                      </button>
                    </div>
                  )}

                  <div>
                    <label className="block text-[10px] font-extrabold text-slate-500 uppercase tracking-widest mb-1.5">
                      {t('userNameOptional') || 'User Name (Optional)'}
                    </label>
                    <div className="relative group">
                      <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 group-focus-within:text-bronze transition-colors">
                        <User size={16} />
                      </span>
                      <input
                        type="text"
                        maxLength={32}
                        placeholder={t('userNamePlaceholder') || "e.g. Abeba Kebede"}
                        value={registerUsername}
                        onChange={(e) => setRegisterUsername(e.target.value)}
                        className="w-full bg-slate-50 text-slate-800 text-sm pl-10 pr-4 py-3 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-bronze/40 focus:border-bronze focus:bg-white transition-all font-medium placeholder-slate-400/80 shadow-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-extrabold text-slate-500 uppercase tracking-widest mb-1.5">{t('phoneLabel')}</label>
                    <div className="flex gap-2">
                      <select
                        value={registerCountryCode}
                        onChange={(e) => setRegisterCountryCode(e.target.value)}
                        className="bg-slate-50 text-slate-800 text-sm px-3.5 py-3 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-bronze/40 focus:border-bronze focus:bg-white transition-all font-extrabold cursor-pointer shadow-xs min-w-[95px] text-center"
                      >
                        {COUNTRIES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.flag} {c.code || 'Local'}
                          </option>
                        ))}
                      </select>
                      <div className="relative flex-1 group">
                        <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 group-focus-within:text-bronze transition-colors">
                          <Phone size={16} />
                        </span>
                        <input
                          type="text"
                          required
                          placeholder={registerCountryCode === '+251' ? t('ethiopianPhonePlaceholder') : t('phonePlaceholder')}
                          value={phoneNumber}
                          onChange={(e) => setPhoneNumber(e.target.value)}
                          className="w-full bg-slate-50 text-slate-800 text-sm pl-10 pr-4 py-3 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-bronze/40 focus:border-bronze focus:bg-white transition-all font-medium placeholder-slate-400/80 shadow-xs"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-extrabold text-slate-500 uppercase tracking-widest mb-1.5">{t('passwordLabel')}</label>
                    <div className="relative group">
                      <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 group-focus-within:text-bronze transition-colors">
                        <Lock size={16} />
                      </span>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        placeholder="••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full bg-slate-50 text-slate-800 text-sm pl-10 pr-10 py-3 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-bronze/40 focus:border-bronze focus:bg-white transition-all font-medium placeholder-slate-400/80 shadow-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-extrabold text-slate-500 uppercase tracking-widest mb-1.5">{t('confirmPasswordLabel')}</label>
                    <div className="relative group">
                      <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 group-focus-within:text-bronze transition-colors">
                        <Lock size={16} />
                      </span>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        placeholder="••••••••"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="w-full bg-slate-50 text-slate-800 text-sm pl-10 pr-10 py-3 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-bronze/40 focus:border-bronze focus:bg-white transition-all font-medium placeholder-slate-400/80 shadow-xs"
                      />
                    </div>
                  </div>

                  <div className="flex items-center select-none py-0.5">
                    <label className="flex items-center gap-2.5 cursor-pointer text-xs text-slate-600 font-semibold group">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => handleToggleRememberMe(e.target.checked)}
                        className="w-4.5 h-4.5 text-bronze border-slate-300 rounded-lg focus:ring-bronze bg-slate-50 cursor-pointer accent-bronze transition-all"
                      />
                      <span className="group-hover:text-slate-800 transition-colors">{t('rememberMe')} (Password)</span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading || isUnsupported || !!mismatchError}
                    className="w-full bg-gradient-to-r from-bronze to-bronze-hover hover:from-bronze-hover hover:to-bronze text-white font-extrabold py-3.5 px-4 rounded-xl shadow-[0_4px_14px_rgba(212,163,89,0.3)] hover:shadow-[0_6px_20px_rgba(212,163,89,0.4)] active:scale-[0.98] transition-all flex items-center justify-center text-sm gap-2 mt-2 disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
                  >
                    {isLoading ? (
                      <div className="flex items-center gap-2">
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>{t('registering')}</span>
                      </div>
                    ) : (
                      t('registerBtn')
                    )}
                  </button>
                </form>

                <div className="text-center mt-6">
                  <button 
                    onClick={() => handleSwitchView('login')}
                    className="text-xs text-bronze hover:text-bronze-hover hover:underline font-bold transition-all"
                  >
                    {t('alreadyHaveAcc')}
                  </button>
                </div>
              </div>
            </motion.div>
            );
          })()}

          {/* FORGOT PASSWORD VIEW - DEVICE PASSKEY RECOVERY */}
          {view === 'forgot' && (
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              className="flex-1 flex flex-col justify-between"
            >
              <div>
                <div className="mb-5 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleSwitchView('login')}
                    className="p-1.5 rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-all cursor-pointer"
                  >
                    <ArrowLeft size={18} />
                  </button>
                  <div>
                    <h2 className="text-xl font-black tracking-tight text-slate-800">Recover Password</h2>
                    <p className="text-xs text-slate-500 mt-0.5">Verify it&apos;s you with your device passkey</p>
                  </div>
                </div>

                {/* Device Passkey Info Card */}
                <div className="mb-4 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-start gap-3 text-left">
                  <div className="w-9 h-9 rounded-xl bg-[#1C2B2D] text-amber-300 flex items-center justify-center shrink-0">
                    <Fingerprint size={18} />
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-xs font-extrabold text-slate-800">Device Passkey Verification Required</p>
                    <p className="text-[11px] font-medium text-slate-500 leading-relaxed">
                      Verify using your phone&apos;s Fingerprint, Face ID, Pattern, or PIN. Device Passkey must be activated inside the app beforehand to recover your account.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleForgotPassword} className="space-y-4">
                  {error && (
                    <motion.div
                      initial={{ scale: 0.95, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      className="p-3 bg-red-50 text-red-600 rounded-xl text-xs font-semibold border border-red-100 flex items-start gap-2 text-left"
                    >
                      <AlertCircle size={15} className="shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </motion.div>
                  )}

                  {success && (
                    <motion.div
                      initial={{ scale: 0.95, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      className="p-3.5 bg-emerald-50 text-emerald-700 rounded-xl text-xs font-semibold border border-emerald-200/80 flex items-start gap-2 text-left"
                    >
                      <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-600" />
                      <span>{success}</span>
                    </motion.div>
                  )}

                  <div>
                    <label className="block text-[10px] font-extrabold text-slate-500 uppercase tracking-widest mb-1.5">{t('registeredPhoneLabel')}</label>
                    <div className="flex gap-2">
                      <select
                        value={forgotCountryCode}
                        onChange={(e) => setForgotCountryCode(e.target.value)}
                        className="bg-slate-50 text-slate-800 text-sm px-3.5 py-3 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-bronze/40 focus:border-bronze focus:bg-white transition-all font-extrabold cursor-pointer shadow-xs min-w-[95px] text-center"
                      >
                        {COUNTRIES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.flag} {c.code || 'Local'}
                          </option>
                        ))}
                      </select>
                      <div className="relative flex-1 group">
                        <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 group-focus-within:text-bronze transition-colors">
                          <Phone size={16} />
                        </span>
                        <input
                          type="tel"
                          required
                          placeholder={forgotCountryCode === '+251' ? t('ethiopianPhonePlaceholder') : t('phonePlaceholder')}
                          value={phoneNumber}
                          onChange={(e) => setPhoneNumber(e.target.value)}
                          className="w-full bg-slate-50 text-slate-800 text-sm pl-10 pr-4 py-3 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-bronze/40 focus:border-bronze focus:bg-white transition-all font-medium placeholder-slate-400/80 shadow-xs"
                        />
                      </div>
                    </div>
                  </div>

                  {recoveryNotice ? (
                    <div className="space-y-3 pt-1">
                      <div className="p-3.5 rounded-2xl bg-amber-50/90 border border-amber-200/80 text-left space-y-1.5">
                        <div className="flex items-center gap-2 text-amber-800 text-xs font-extrabold">
                          <Bell size={14} className="shrink-0" />
                          <span>Check Your Notification Bar</span>
                        </div>
                        <p className="text-[11px] font-semibold text-amber-900/80 leading-relaxed">
                          Use the temporary password sent for <span className="font-extrabold">{recoveryNotice.phoneNumber}</span> (valid for {recoveryNotice.expiresInMinutes} minutes) to sign in. Once signed in, change your password inside Settings.
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setLoginCountryCode(forgotCountryCode);
                          handleSwitchView('login', { keepPhone: true, clearPassword: true });
                        }}
                        className="w-full bg-gradient-to-r from-bronze to-bronze-hover hover:from-bronze-hover hover:to-bronze text-white font-extrabold py-3.5 px-4 rounded-xl shadow-[0_4px_14px_rgba(212,163,89,0.3)] active:scale-[0.98] transition-all flex items-center justify-center text-sm gap-2 cursor-pointer"
                      >
                        <KeyRound size={16} />
                        <span>Sign In with Temporary Password</span>
                      </button>

                      <button
                        type="submit"
                        disabled={isLoading}
                        className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-all cursor-pointer disabled:opacity-50"
                      >
                        Verify Again &amp; Resend Notification
                      </button>
                    </div>
                  ) : (
                    <button
                      type="submit"
                      disabled={isLoading}
                      className="w-full bg-gradient-to-r from-[#1C2B2D] to-[#263C3F] hover:from-[#142022] hover:to-[#1C2B2D] text-white font-extrabold py-3.5 px-4 rounded-xl shadow-[0_6px_18px_rgba(28,43,45,0.28)] active:scale-[0.98] transition-all flex items-center justify-center text-sm gap-2 mt-2 disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
                    >
                      {isLoading ? (
                        <div className="flex items-center gap-2">
                          <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          <span>Verifying Passkey...</span>
                        </div>
                      ) : (
                        <>
                          <Fingerprint size={18} />
                          <span>Verify with Device Passkey</span>
                        </>
                      )}
                    </button>
                  )}
                </form>
              </div>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  );
};
