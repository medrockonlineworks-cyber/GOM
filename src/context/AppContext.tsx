/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import { 
  User, 
  Transaction, 
  Order, 
  Announcement, 
  SupportMessage, 
  AuditLog, 
  SystemReport,
  OrderStatus,
  RechargeAccount,
  Currency,
  AdminGiftCode,
  LockedOrderData,
  UnlockCode,
  UnlockCodeType,
  SavedAccount,
  MaterialMode,
  FixedMaterialLevel
} from '../types';
import { hashPassword, generateUserId, generateId, generateUserCode, getUserUniqueCode } from '../utils/security';
import { 
  INITIAL_PRODUCTS_RAW, 
  INITIAL_ANNOUNCEMENTS, 
  INITIAL_USERS,
  ALTERNATIVE_PRODUCTS_POOLS
} from '../utils/mockData';
import { Language } from '../utils/translations';
import { secureStorage, generateVerificationCode, verifyVerificationCode, generateSignedUnlockCode, verifySignedUnlockCode } from '../utils/crypto';
import {
  getFixedLevelConfig,
  isFixedMaterialUser,
  needsFixedLevelSelection,
  getUserRequiredOrderCount,
  getUserMinWithdrawETB,
  getSimulatedFixedCostAndBalance
} from '../utils/materialModes';
import {
  activateDevicePasskeyOnDevice,
  findLocalPasskeyRecord,
  generateShortTimePassword,
  removeLocalPasskeyRecord,
  saveLocalPasskeyRecord,
} from '../utils/passkey';

// Override global localStorage inside this file scope to use secureStorage transparently
const localStorage = secureStorage;

const DEFAULT_BANK_LOGOS: { [key: string]: string } = {
  cbe: 'https://upload.wikimedia.org/wikipedia/commons/2/23/Commercial_Bank_of_Ethiopia_Logo.svg',
  dashen: 'https://upload.wikimedia.org/wikipedia/commons/2/22/Dashen_Bank_logo.png',
  abyssinia: 'https://upload.wikimedia.org/wikipedia/commons/e/ea/Bank_of_Abyssinia_logo.png',
  awash: 'https://upload.wikimedia.org/wikipedia/commons/2/2a/Awash_Bank_Logo.png',
  telebirr: 'https://upload.wikimedia.org/wikipedia/commons/e/ea/Telebirr_logo.png',
  hibret: 'https://www.hibretbank.com.et/wp-content/uploads/2020/09/cropped-H-32x32.png',
  wegagen: 'https://upload.wikimedia.org/wikipedia/commons/3/30/Wegagen_Bank_logo.png',
  oromia: 'https://upload.wikimedia.org/wikipedia/commons/2/20/Cooperative_Bank_of_Oromia_logo.png'
};

const DEFAULT_MARKETPLACE_LOGOS: { [key: string]: string } = {
  amazon: 'https://www.vectorlogo.zone/logos/amazon/amazon-ar21.svg',
  walmart: 'https://www.vectorlogo.zone/logos/walmart/walmart-ar21.svg',
  alibaba: 'https://www.vectorlogo.zone/logos/alibaba/alibaba-ar21.svg',
  shopify: 'https://www.vectorlogo.zone/logos/shopify/shopify-ar21.svg',
  airbnb: 'https://www.vectorlogo.zone/logos/airbnb/airbnb-ar21.svg'
};

export const DEFAULT_ETH_RECHARGE_ACCOUNTS: RechargeAccount[] = [
  { id: 'acc-1', bank: 'Commercial Bank of Ethiopia (CBE)', accName: 'Ethiopia agent', accNo: '1000419524747' }
];

export function ensureDefaultRechargeAccounts(list: RechargeAccount[]): RechargeAccount[] {
  if (!Array.isArray(list) || list.length === 0) return DEFAULT_ETH_RECHARGE_ACCOUNTS;
  // Filter out Telebirr from active recharge accounts
  const result = list.filter(a => !a.bank.toLowerCase().includes('telebirr'));
  if (!result.some(a => a.bank.includes('Commercial Bank') || a.bank.includes('CBE'))) {
    result.unshift(DEFAULT_ETH_RECHARGE_ACCOUNTS[0]);
  }
  return result;
}

export const isSamePhone = (phoneA: string, phoneB: string): boolean => {
  if (!phoneA || !phoneB) return false;
  const digitsA = (phoneA || '').replace(/\D/g, '');
  const digitsB = (phoneB || '').replace(/\D/g, '');
  if (!digitsA || !digitsB) return false;
  if (digitsA === digitsB) return true;

  const getCoreNumber = (numStr: string) => {
    let s = numStr.replace(/^0+/, '');
    const countryPrefixes = ['251', '254', '234', '1', '44'];
    for (const p of countryPrefixes) {
      if (s.startsWith(p)) {
        s = s.substring(p.length).replace(/^0+/, '');
        break;
      }
    }
    return s.replace(/^0+/, '');
  };

  const coreA = getCoreNumber(digitsA);
  const coreB = getCoreNumber(digitsB);

  if (coreA && coreB && coreA === coreB) return true;

  if (coreA.length >= 7 && coreB.length >= 7) {
    if (coreA.endsWith(coreB) || coreB.endsWith(coreA)) return true;
  }

  return false;
};

export function generateUniqueProductOverrides(
  prevOverrides?: { id: number; productName: string; productImage: string }[]
): { id: number; productName: string; productImage: string }[] {
  const overrides: { id: number; productName: string; productImage: string }[] = [];
  const usedImages = new Set<string>();

  for (let id = 1; id <= 15; id++) {
    const pool = ALTERNATIVE_PRODUCTS_POOLS[id] || [];
    const baseProd = INITIAL_PRODUCTS_RAW.find(p => p.id === id) || {
      productName: `Order Product ${id}`,
      productImage: ''
    };

    const prevOverride = prevOverrides?.find(o => o.id === id);
    const prevName = prevOverride ? prevOverride.productName : '';

    // Filter candidates to avoid repeating previous product and ensure image is not already in usedImages
    let candidates = pool.filter(
      item => item.productName !== prevName && item.productImage && !usedImages.has(item.productImage)
    );
    if (candidates.length === 0) {
      candidates = pool.filter(item => item.productImage && !usedImages.has(item.productImage));
    }
    if (candidates.length === 0 && baseProd.productImage && !usedImages.has(baseProd.productImage)) {
      candidates = [baseProd];
    }
    if (candidates.length === 0) {
      candidates = pool.length > 0 ? pool : [baseProd];
    }

    const randomIndex = Math.floor(Math.random() * candidates.length);
    const selected = candidates[randomIndex];
    if (selected.productImage) {
      usedImages.add(selected.productImage);
    }
    overrides.push({
      id,
      productName: selected.productName,
      productImage: selected.productImage
    });
  }

  return overrides;
}

export function sanitizeUserOverrides(user: User): User {
  if (!user) return user;
  const currentOverrides = user.cycleProductOverrides || [];
  const usedImages = new Set<string>();
  const sanitizedOverrides: { id: number; productName: string; productImage: string }[] = [];
  let hasChange = false;

  for (let id = 1; id <= 15; id++) {
    const existing = currentOverrides.find(o => o.id === id);
    const pool = ALTERNATIVE_PRODUCTS_POOLS[id] || [];
    const baseProd = INITIAL_PRODUCTS_RAW.find(p => p.id === id) || {
      productName: `Order Product ${id}`,
      productImage: ''
    };

    let pName = existing?.productName || baseProd.productName;
    let pImg = existing?.productImage || baseProd.productImage;

    // Detect duplicates, missing images, or legacy duplicated photo-1451187580459-43490279c0fa on order 14
    const isBadOrDuplicate = !pImg || usedImages.has(pImg) || (id === 14 && pImg.includes('photo-1451187580459-43490279c0fa'));

    if (isBadOrDuplicate) {
      hasChange = true;
      const unusedCandidate = pool.find(item => item.productImage && !usedImages.has(item.productImage)) 
        || (!usedImages.has(baseProd.productImage) ? baseProd : pool[0]);
      
      if (unusedCandidate) {
        pName = unusedCandidate.productName;
        pImg = unusedCandidate.productImage;
      }
    }

    if (pImg) {
      usedImages.add(pImg);
    }
    sanitizedOverrides.push({
      id,
      productName: pName,
      productImage: pImg
    });
  }

  if (hasChange || sanitizedOverrides.length !== currentOverrides.length) {
    return {
      ...user,
      cycleProductOverrides: sanitizedOverrides
    };
  }

  return user;
}

export const extractInviteCode = (input: string): string => {
  if (!input) return '';
  let cleaned = input.trim();
  
  // 1. If it's a URL or contains query parameters (e.g., ?ref=GOM12345 or /register?ref=GOM12345)
  if (cleaned.toLowerCase().includes('ref=')) {
    try {
      const refIdx = cleaned.toLowerCase().indexOf('ref=');
      if (refIdx !== -1) {
        let val = cleaned.substring(refIdx + 4);
        // split by any remaining URL delimiters like & or # or /
        const endIdx = val.search(/[&#/]/);
        if (endIdx !== -1) {
          val = val.substring(0, endIdx);
        }
        cleaned = val;
      }
    } catch (e) {
      console.error("Error parsing referral URL manually:", e);
    }
  } else if (cleaned.startsWith('http://') || cleaned.startsWith('https://')) {
    // If it's a URL but doesn't have ref=, maybe the code is just the last path segment
    try {
      const parts = cleaned.split('/');
      const lastPart = parts[parts.length - 1];
      if (lastPart) {
        cleaned = lastPart;
      }
    } catch (e) {}
  }

  // 2. Remove common prefix/decorative characters like #, @, or trailing slashes/questions/dots/punctuation
  cleaned = cleaned.replace(/^[@#?/.,;:\s]+/, '').replace(/[?/.,;:\s]+$/, '');
  
  return cleaned.trim();
};

export const mergeUserRecords = (primary: User, secondary: User): User => {
  const mergedCompletedOrderIds = Array.from(new Set([
    ...(primary.completedOrderIds || []),
    ...(secondary.completedOrderIds || [])
  ])).sort((a, b) => a - b);

  const walletBalance = Math.max(primary.walletBalance || 0, secondary.walletBalance || 0);
  const totalEarnings = Math.max(primary.totalEarnings || 0, secondary.totalEarnings || 0);
  const welcomeBonus = Math.max(primary.welcomeBonus || 0, secondary.welcomeBonus || 0);

  const currentOrderIndex = Math.max(
    primary.currentOrderIndex || 0,
    secondary.currentOrderIndex || 0,
    mergedCompletedOrderIds.length
  );

  return {
    ...primary,
    walletBalance,
    welcomeBonus,
    totalEarnings,
    completedOrderIds: mergedCompletedOrderIds,
    currentOrderIndex,
    inviteCode: primary.inviteCode || secondary.inviteCode,
    referredBy: primary.referredBy || secondary.referredBy,
    referralCount: Math.max(primary.referralCount || 0, secondary.referralCount || 0),
    referralEarnings: Math.max(primary.referralEarnings || 0, secondary.referralEarnings || 0),
    cycleProductOverrides: primary.cycleProductOverrides || secondary.cycleProductOverrides,
    lastOrderCompletedAt: primary.lastOrderCompletedAt || secondary.lastOrderCompletedAt,
    deviceId: primary.deviceId || secondary.deviceId,
    withdrawalBank: primary.withdrawalBank || secondary.withdrawalBank,
    withdrawalAccNo: primary.withdrawalAccNo || secondary.withdrawalAccNo,
    withdrawalAccName: primary.withdrawalAccName || secondary.withdrawalAccName,
    onboardingCompleted: primary.onboardingCompleted !== undefined ? primary.onboardingCompleted : secondary.onboardingCompleted,
    materialMode: primary.materialMode || secondary.materialMode,
    fixedLevel: primary.fixedLevel ?? secondary.fixedLevel,
    passkeyEnabled: primary.passkeyEnabled ?? secondary.passkeyEnabled,
    passkeyDeviceId: primary.passkeyDeviceId || secondary.passkeyDeviceId,
    passkeyCredentialId: primary.passkeyCredentialId || secondary.passkeyCredentialId,
    passkeyActivatedAt: primary.passkeyActivatedAt || secondary.passkeyActivatedAt,
    tempPasswordHash: primary.tempPasswordHash || secondary.tempPasswordHash,
    tempPasswordExpiresAt: primary.tempPasswordExpiresAt || secondary.tempPasswordExpiresAt,
    mustChangePassword: primary.mustChangePassword ?? secondary.mustChangePassword,
  };
};

export const deduplicateUsers = (list: User[]): User[] => {
  if (!list || list.length === 0) return list;
  
  const uniqueUsers: User[] = [];
  
  for (const u of list) {
    const existingIndex = uniqueUsers.findIndex(ex => isSamePhone(ex.phoneNumber, u.phoneNumber));
    if (existingIndex === -1) {
      uniqueUsers.push(u);
    } else {
      const existingUser = uniqueUsers[existingIndex];
      const existingIsAdmin = existingUser.role === 'admin';
      const currentIsAdmin = u.role === 'admin';
      
      let primaryUser = existingUser;
      let secondaryUser = u;
      let useCurrentAsPrimary = false;

      if (currentIsAdmin && !existingIsAdmin) {
        useCurrentAsPrimary = true;
      } else if (existingIsAdmin && !currentIsAdmin) {
        useCurrentAsPrimary = false;
      } else {
        const balanceEx = existingUser.walletBalance || 0;
        const balanceCur = u.walletBalance || 0;
        if (balanceCur > balanceEx) {
          useCurrentAsPrimary = true;
        } else if (balanceCur < balanceEx) {
          useCurrentAsPrimary = false;
        } else {
          const ordEx = existingUser.completedOrderIds ? existingUser.completedOrderIds.length : 0;
          const ordCur = u.completedOrderIds ? u.completedOrderIds.length : 0;
          if (ordCur > ordEx) {
            useCurrentAsPrimary = true;
          } else if (ordCur < ordEx) {
            useCurrentAsPrimary = false;
          } else {
            const timeEx = new Date(existingUser.createdAt || 0).getTime();
            const timeCur = new Date(u.createdAt || 0).getTime();
            if (timeCur < timeEx) {
              useCurrentAsPrimary = true;
            }
          }
        }
      }
      
      if (useCurrentAsPrimary) {
        primaryUser = u;
        secondaryUser = existingUser;
      }

      // Merge data cleanly instead of just deleting
      const mergedUser = mergeUserRecords(primaryUser, secondaryUser);
      uniqueUsers[existingIndex] = mergedUser;

      console.log(`[Sync-Deduplicate] Merged duplicate user accounts for ${mergedUser.phoneNumber}. Primary ID: ${mergedUser.id}, Secondary ID: ${secondaryUser.id}`);

      // Local-only sync. Backend API will handle deduplication on user fetch or sync.
    }
  }
  
  return uniqueUsers;
};

const cleanFirestoreData = (obj: any): any => {
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }
  const cleaned: any = Array.isArray(obj) ? [] : {};
  for (const key of Object.keys(obj)) {
    const val = obj[key];
    if (val !== undefined) {
      cleaned[key] = cleanFirestoreData(val);
    }
  }
  return cleaned;
};

const getOrCreateDeviceId = (): string => {
  if (typeof window === 'undefined') return 'server-side';
  let deviceId = localStorage.getItem('gom_device_id');
  if (!deviceId) {
    deviceId = 'DEV-' + Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
    localStorage.setItem('gom_device_id', deviceId);
  }
  return deviceId;
};

export const getSimulatedCostAndBalanceForUser = (
  userId: string,
  productCosts: { id: number; baseCost: number; rewardMultiplier: number }[],
  userLockedCosts?: { [key: number]: LockedOrderData }
) => {
  const r2 = (n: number) => Math.round(n * 100) / 100;

  const simulatedCosts: { [key: number]: number } = {};
  const simulatedRewards: { [key: number]: number } = {};
  const simulatedBalances: { [key: number]: number } = {};
  const simulatedRequiredRecharges: { [key: number]: number } = {};
  const simulatedWalletsBefore: { [key: number]: number } = {};

  const recharges: { [key: number]: number } = {
    1: 50,
    4: 399,
    8: 2497,
    12: 10832,
    15: 26600
  };

  const baseTargetRewards: { [key: number]: number } = {
    1: 280,
    2: 320,
    3: 405,
    4: 520,
    5: 1150,
    6: 2100,
    7: 6478,
    8: 8200,
    9: 9500,
    10: 11000,
    11: 13465,
    12: 22000,
    13: 30000,
    14: 38865,
    15: 50000
  };

  let currentWallet = 1500;

  for (let k = 1; k <= 15; k++) {
    const isRechargeOrder = recharges[k] !== undefined;
    const existingLock = userLockedCosts ? userLockedCosts[k] : undefined;

    let materialCost = 0;
    let reward = 0;
    let requiredRecharge = 0;
    let walletBefore = currentWallet;

    if (existingLock && existingLock.materialCost !== undefined && existingLock.materialCost > 0) {
      materialCost = existingLock.materialCost;
      reward = existingLock.reward;
      requiredRecharge = existingLock.requiredRecharge ?? (isRechargeOrder ? recharges[k] : 0);
      walletBefore = existingLock.walletBefore ?? currentWallet;
    } else {
      walletBefore = currentWallet;
      if (isRechargeOrder) {
        requiredRecharge = recharges[k];
        materialCost = r2(walletBefore + requiredRecharge);
      } else {
        requiredRecharge = 0;
        const offset = 3.50;
        materialCost = r2(Math.max(10, walletBefore - offset));
      }

      const prevReward = k > 1 ? simulatedRewards[k - 1] : 0;
      reward = baseTargetRewards[k] || r2(materialCost * 0.35);
      if (reward <= prevReward) {
        reward = r2(prevReward + 50);
      }
    }

    simulatedCosts[k] = materialCost;
    simulatedRewards[k] = reward;
    simulatedRequiredRecharges[k] = requiredRecharge;
    simulatedWalletsBefore[k] = walletBefore;

    currentWallet = r2(currentWallet + reward);
    simulatedBalances[k] = currentWallet;
  }

  return { simulatedCosts, simulatedRewards, simulatedBalances, simulatedRequiredRecharges, simulatedWalletsBefore };
};

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
  };
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errorMessage = error instanceof Error ? error.message : String(error);
  const errorCode = (error && typeof error === 'object' && 'code' in error) ? (error as any).code : '';
  
  const isPermissionError = 
    errorCode === 'permission-denied' || 
    errorMessage.toLowerCase().includes('permission') || 
    errorMessage.toLowerCase().includes('insufficient');

  const errInfo: FirestoreErrorInfo = {
    error: errorMessage,
    authInfo: {},
    operationType,
    path
  };

  if (isPermissionError) {
    console.error('Firestore Security/Permission Error: ', JSON.stringify(errInfo));
    throw new Error(JSON.stringify(errInfo));
  } else {
    // Log connection or transient errors as warnings rather than crashing the React application
    console.warn(`Firestore Transient Error (${operationType} on ${path}): ${errorMessage}`);
  }
}

export const sanitizeProductCosts = (costs: { id: number; baseCost: number; rewardMultiplier: number }[]) => {
  const sorted = [...costs].sort((a, b) => a.id - b.id);
  const result: { id: number; baseCost: number; rewardMultiplier: number }[] = [];
  
  sorted.forEach((p, idx) => {
    let cost = p.id === 1 ? 800 : p.baseCost;
    const rawMult = (typeof p.rewardMultiplier === 'number' && p.rewardMultiplier > 0) ? p.rewardMultiplier : 0.15;
    const currentMult = rawMult;
    
    if (idx > 0) {
      const prev = result[idx - 1];
      const prevMult = prev.rewardMultiplier;
      const prevReward = Math.round(prev.baseCost * prevMult);
      const prevTotal = prev.baseCost + prevReward;
      if (cost <= prevTotal) {
        cost = Math.round(prevTotal + 50); // Ensure next level's price is strictly greater than the previous level's cost + reward
      }
    }
    
    result.push({
      id: p.id,
      baseCost: cost,
      rewardMultiplier: currentMult
    });
  });
  return result;
};

interface AppContextProps {
  currentUser: User | null;
  users: User[];
  transactions: Transaction[];
  announcements: Announcement[];
  supportMessages: SupportMessage[];
  auditLogs: AuditLog[];
  orders: Order[];
  scalingMultiplier: number; // progressive scaling factor
  productCosts: { id: number; baseCost: number; rewardMultiplier: number }[];
  systemReports: SystemReport;
  rechargeAccounts: RechargeAccount[];
  
  // Custom Dynamic Logos
  bankLogos: { [key: string]: string };
  marketplaceLogos: { [key: string]: string };
  updateBankLogo: (bankKey: string, logoUrl: string) => Promise<void>;
  updateMarketplaceLogo: (marketKey: string, logoUrl: string) => Promise<void>;
  deleteBankLogo: (bankKey: string) => Promise<void>;
  deleteMarketplaceLogo: (marketKey: string) => Promise<void>;
  
  // Language Support
  language: Language;
  setLanguage: (lang: Language) => void;

  // Currency Support
  currency: Currency;
  setCurrency: (currency: Currency) => void;
  formatPrice: (amount: number, options?: { showUnit?: boolean }) => string;
  
  // Auth actions
  register: (phoneNumber: string, passwordPlain: string, referralCode?: string, username?: string) => Promise<{ success: boolean; message: string }>;
  login: (phoneNumber: string, passwordPlain: string) => Promise<{ success: boolean; message: string; usedTempPassword?: boolean }>;
  logout: () => void;
  savedAccounts: SavedAccount[];
  switchAccount: (targetUserIdOrPhone: string) => Promise<{ success: boolean; message: string }>;
  removeSavedAccount: (targetUserId: string) => void;
  resetPassword: (phoneNumber: string, passwordPlain: string) => Promise<{ success: boolean; message: string }>;
  activatePasskey: () => Promise<{ success: boolean; message: string; cancelled?: boolean }>;
  deactivatePasskey: () => Promise<{ success: boolean; message: string }>;
  checkPasskeyRecoveryEligibility: (phoneNumber: string) => Promise<{
    eligible: boolean;
    reason?: 'not_found' | 'not_activated' | 'wrong_device';
    userId?: string;
    phoneNumber?: string;
    credentialId?: string;
    message: string;
  }>;
  issueTemporaryPasswordAfterPasskey: (phoneNumber: string) => Promise<{
    success: boolean;
    tempPassword?: string;
    expiresInMinutes?: number;
    phoneNumber?: string;
    message: string;
  }>;
  updateAccountDetails: (phoneNumber: string, passwordPlain?: string, profileImage?: string | null, username?: string | null) => Promise<{ success: boolean; message: string }>;
  updateUsername: (username: string) => Promise<{ success: boolean; message: string }>;
  updateProfileImage: (profileImage: string | null) => Promise<{ success: boolean; message: string }>;
  registerWithdrawalAccount: (bankName: string, accNo: string, accName: string) => Promise<{ success: boolean; message: string }>;
  updateWithdrawalAccount: (bankName: string, accNo: string, accName: string) => Promise<{ success: boolean; message: string }>;
  removeWithdrawalAccount: () => Promise<{ success: boolean; message: string }>;
  selectMaterialMethod: (mode: MaterialMode, fixedLevel?: FixedMaterialLevel) => Promise<{ success: boolean; message: string; rechargeAmount?: number }>;

  // Wallet actions
  deposit: (amount: number, bankName: string, refCode: string, screenshot?: string) => Promise<{ success: boolean; message: string }>;
  withdraw: (amount: number, bankName: string, accNo: string, accName?: string) => Promise<{ success: boolean; message: string }>;
  
  // Gift System actions
  adminGiftCodes: AdminGiftCode[];
  generateAdminGiftCode: (targetPhone: string, amount: number, customCode?: string) => Promise<{ success: boolean; message: string; giftCode?: AdminGiftCode }>;
  deleteAdminGiftCode: (id: string) => Promise<{ success: boolean; message: string }>;
  redeemGiftCode: (code: string) => Promise<{ success: boolean; message: string; amount?: number }>;
  createGiftCard: (amount: number) => Promise<{ success: boolean; message: string; code?: string }>;
  
  // Unlock Code System actions (Tax Time-Lock & Next Round Lock)
  unlockCodes: UnlockCode[];
  generateUnlockCode: (
    type: UnlockCodeType,
    options?: {
      targetPhone?: string;
      targetOrderNumber?: number;
      orderCompletionMode?: 'up_to' | 'all' | 'specific';
      targetTxId?: string;
      withdrawalAmount?: number;
      taxAmount?: number;
      penaltyAmount?: number;
      totalAmountDue?: number;
      customCode?: string;
      expiresAt?: string;
    }
  ) => Promise<{ success: boolean; code?: string; message?: string }>;
  redeemUnlockCode: (code: string) => Promise<{ success: boolean; message: string; type?: string; completedOrders?: number }>;
  deleteUnlockCode: (id: string) => Promise<{ success: boolean; message?: string }>;
  generateOrderCode: (params: {
    targetPhone: string;
    orderNumber: number;
    mode?: 'up_to' | 'all';
    customCode?: string;
    expiresAt?: string;
  }) => Promise<{ success: boolean; code?: string; message?: string; record?: UnlockCode }>;
  redeemOrderCode: (code: string) => Promise<{ success: boolean; message: string; completedOrders?: number }>;
  generateWhiteScreenCode: (params: {
    targetUserId: string;
    lockReason?: string;
    expiresAt?: string;
    customCode?: string;
  }) => Promise<{ success: boolean; code?: string; record?: UnlockCode; message?: string }>;
  restoreUserAccess: (userId: string) => Promise<{ success: boolean; message: string; user?: User }>;
  revokeUnlockCode: (codeId: string, code?: string) => Promise<{ success: boolean; message?: string }>;
  isWhiteScreenLocked: boolean;
  toggleUserWhiteScreen: (userId: string, locked?: boolean) => Promise<{ success: boolean; message: string; whiteScreenLocked?: boolean }>;
  releaseWhiteScreen: () => void;
  
  // Admin approvals
  approveTransaction: (id: string) => void;
  rejectTransaction: (id: string) => void;

  // Order logic
  addToCart: (id: number) => void;
  submitOrder: (id: number) => Promise<{ success: boolean; message: string }>;
  resetOrderCycle: () => Promise<{ success: boolean; message: string }>; // Reset all 15 tasks for testing

  // Admin Config
  updateScalingMultiplier: (multiplier: number) => void;
  updateProductCost: (id: number, cost: number, rewardPercent: number) => void;
  updateAllProductCosts: (costs: { id: number; baseCost: number; rewardMultiplier: number }[]) => void;
  addAnnouncement: (title: string, content: string) => void;
  deleteAnnouncement: (id: string) => void;
  replyToSupport: (id: string, reply: string) => void;
  addSupportTicket: (subject: string, message: string) => void;
  adjustUserBalance: (userId: string, amount: number) => void;
  addRechargeAccount: (bank: string, accName: string, accNo: string) => void;
  updateRechargeAccount: (id: string, bank: string, accName: string, accNo: string) => void;
  deleteRechargeAccount: (id: string) => void;
  
  // Admin User Account Management Mechanisms
  adminChangeUserPassword: (userId: string, newPasswordPlain: string) => Promise<{ success: boolean; message: string }>;
  adminDeleteUser: (userId: string) => Promise<{ success: boolean; message: string }>;
  adminUpdateUserStage: (userId: string, newStage: number) => Promise<{ success: boolean; message: string }>;
  adminCreateUser: (phone: string, passwordPlain: string, initialBalance?: number, referralCode?: string, role?: 'admin' | 'user', username?: string) => Promise<{ success: boolean; message: string; user?: User }>;
  isAdminDevice: boolean;

  // Offline Verification System
  usedCodes: string[];
  adminGeneratedCodes: any[];
  generateOfflineRechargeCode: (phone: string, amount: number, reference: string, expiryMinutes: number) => { success: boolean; code?: string; message?: string };
  verifyRechargeOffline: (txId: string, code: string) => Promise<{ success: boolean; message: string }>;
  submitWithdrawalTax: (txId: string, taxRef: string, taxScreenshot?: string) => Promise<{ success: boolean; message: string }>;
  verifyWithdrawalOffline: (txId: string, code: string) => Promise<{ success: boolean; message: string }>;
  reactivateUserAccount: (userId: string) => Promise<{ success: boolean; message: string }>;

  // System reset
  factoryReset: () => void;
}

const AppContext = createContext<AppContextProps | undefined>(undefined);

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within an AppProvider');
  return context;
};

// Exchange rates and symbols relative to ETB (Base currency)
export const EXCHANGE_RATES: Record<Currency, number> = {
  ETB: 1,
  USD: 196,     // 1 USD = 196 ETB
  EUR: 213,     // 1 EUR = 213 ETB
  CNY: 27,      // 1 CNY = 27 ETB
  SAR: 52.2,    // 1 SAR = 52.2 ETB
  KES: 1.5,     // 1 KES = 1.5 ETB
  SOS: 0.34,    // 1 SOS = 0.34 ETB
  AOA: 0.23,    // 1 AOA = 0.23 ETB
};

export const CURRENCY_SYMBOLS: Record<Currency, string> = {
  ETB: 'Br',
  USD: '$',
  EUR: '€',
  CNY: '¥',
  SAR: 'SR',
  KES: 'KSh',
  SOS: 'Sh.So.',
  AOA: 'Kz',
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Load or initialize state from localStorage with migration check
  const [users, setUsers] = useState<User[]>(() => {
    const saved = localStorage.getItem('gom_users');
    let loadedUsers: User[] = [];
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as User[];
        const hasNewAdmin = parsed.some(u => isSamePhone(u.phoneNumber, '0926193920') && u.role === 'admin');
        if (!hasNewAdmin) {
          // Instead of clearing all user records and deleting their test accounts, we ensure the admin user is correctly present or updated to admin role.
          const adminIndex = parsed.findIndex(u => u.id === 'GOM-ADMIN' || isSamePhone(u.phoneNumber, '0926193920') || isSamePhone(u.phoneNumber, '0951560276'));
          if (adminIndex !== -1) {
            parsed[adminIndex].phoneNumber = '0926193920';
            parsed[adminIndex].passwordHash = 'f8f9725132be290e73481fe48708437e40ef7a5c59b7d718fdffb11ab081f8d7';
            parsed[adminIndex].role = 'admin';
            loadedUsers = [...parsed];
          } else {
            loadedUsers = [...parsed, ...INITIAL_USERS];
          }
        } else {
          const adminIndex = parsed.findIndex(u => isSamePhone(u.phoneNumber, '0926193920'));
          if (adminIndex !== -1) {
            parsed[adminIndex].passwordHash = 'f8f9725132be290e73481fe48708437e40ef7a5c59b7d718fdffb11ab081f8d7';
            parsed[adminIndex].role = 'admin';
          }
          loadedUsers = parsed;
        }
      } catch (e) {
        loadedUsers = INITIAL_USERS;
      }
    } else {
      loadedUsers = INITIAL_USERS;
    }

    // Ensure all loaded users have inviteCodes and referral fields
    const completedList = loadedUsers.map(u => {
      let updated = { ...u };
      if (!updated.role) {
        updated.role = (isSamePhone(updated.phoneNumber, '0926193920') || isSamePhone(updated.phoneNumber, '0951560276')) ? 'admin' : 'user';
      }
      if (!updated.inviteCode) {
        const phoneDigits = String(updated.phoneNumber || '').replace(/[^0-9]/g, '');
        const suffix = phoneDigits.slice(-5) || String(updated.id || '').slice(-5) || '00000';
        updated.inviteCode = `GOM${suffix}`;
      }
      if (updated.referralCount === undefined) {
        updated.referralCount = 0;
      }
      if (updated.referralEarnings === undefined) {
        updated.referralEarnings = 0;
      }
      if (!updated.completedOrderIds) {
        updated.completedOrderIds = [];
      }
      if (!updated.cycleProductOverrides || updated.cycleProductOverrides.length === 0) {
        updated.cycleProductOverrides = generateUniqueProductOverrides();
      } else {
        updated = sanitizeUserOverrides(updated);
      }
      return updated;
    });
    return deduplicateUsers(completedList);
  });

  const [rawCurrentUser, setRawCurrentUser] = useState<User | null>(() => {
    // If we cleared localStorage above, gom_current_user won't exist, which is correct
    const saved = localStorage.getItem('gom_current_user');
    if (!saved) return null;
    try {
      let parsed = JSON.parse(saved) as User;
      if (!parsed.inviteCode) {
        const phoneDigits = String(parsed.phoneNumber || '').replace(/[^0-9]/g, '');
        const suffix = phoneDigits.slice(-5) || String(parsed.id || '').slice(-5) || '00000';
        parsed.inviteCode = `GOM${suffix}`;
      }
      if (parsed.referralCount === undefined) parsed.referralCount = 0;
      if (parsed.referralEarnings === undefined) parsed.referralEarnings = 0;
      if (!parsed.completedOrderIds) {
        parsed.completedOrderIds = [];
      }
      if (!parsed.cycleProductOverrides || parsed.cycleProductOverrides.length === 0) {
        parsed.cycleProductOverrides = generateUniqueProductOverrides();
      } else {
        parsed = sanitizeUserOverrides(parsed);
      }
      return parsed;
    } catch (e) {
      return null;
    }
  });

  const currentUser = useMemo(() => {
    if (!rawCurrentUser) return null;
    const sanitized = sanitizeUserOverrides(rawCurrentUser);
    const cleanUser = {
      ...sanitized,
      userCode: sanitized.userCode || getUserUniqueCode(sanitized),
      nextRoundLocked: false,
      whiteScreenLocked: false,
      application_access_state: 'ACTIVE' as const,
      applicationAccessState: 'ACTIVE' as const
    };

    const referredUsers = users.filter(u => u.referredBy === cleanUser.id || u.referredBy === cleanUser.phoneNumber);
    const referredCount = referredUsers.length;
    const calculatedReferralEarnings = referredCount * 196;
    const storedReferralEarnings = cleanUser.referralEarnings || 0;
    const missingReferralRewards = Math.max(0, calculatedReferralEarnings - storedReferralEarnings);

    if (missingReferralRewards > 0 || (cleanUser.referralCount || 0) !== referredCount || storedReferralEarnings !== calculatedReferralEarnings) {
      return {
        ...cleanUser,
        referralCount: referredCount,
        referralEarnings: calculatedReferralEarnings,
        walletBalance: cleanUser.walletBalance + missingReferralRewards,
      };
    }

    return cleanUser;
  }, [rawCurrentUser, users]);

  const currentUserRef = useRef<User | null>(null);
  const transactionsRef = useRef<Transaction[]>([]);
  currentUserRef.current = currentUser;

  const setCurrentUser = (user: User | null | ((prev: User | null) => User | null)) => {
    setRawCurrentUser(prev => {
      const next = typeof user === 'function' ? user(prev) : user;
      if (next) {
        localStorage.setItem('gom_current_user', JSON.stringify(next));
        if (next.role === 'admin' || isSamePhone(next.phoneNumber, '0926193920') || isSamePhone(next.phoneNumber, '0951560276')) {
          localStorage.setItem('gom_admin_device', 'true');
          sessionStorage.setItem('gom_admin_device', 'true');
          // Admin account 0926193920 is exempt from all lockout rules - clear any lock keys
          localStorage.removeItem('gom_white_screen_locked');
          if (next.phoneNumber) localStorage.removeItem(`gom_white_screen_${next.phoneNumber}`);
          localStorage.removeItem(`gom_white_screen_${next.id}`);
          setIsWhiteScreenLockedState(false);
          setIsAdminDeviceState(true);
          const devId = getOrCreateDeviceId();
          fetch('/api/admin/devices', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ deviceId: devId })
          }).catch(() => {});
        }
      } else {
        localStorage.removeItem('gom_current_user');
      }
      return next;
    });
  };

  const [adminDevicesList, setAdminDevicesList] = useState<string[]>(() => {
    return ['DEV-4m2xf8nc5fwntlm42b4zh'];
  });

  const [isAdminDeviceState, setIsAdminDeviceState] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const adminFlag = localStorage.getItem('gom_admin_device') === 'true' || sessionStorage.getItem('gom_admin_device') === 'true';
    const devId = localStorage.getItem('gom_device_id') || '';
    return adminFlag || devId === 'DEV-4m2xf8nc5fwntlm42b4zh';
  });

  useEffect(() => {
    fetch('/api/admin/devices')
      .then(res => res.json())
      .then(data => {
        if (data.success && Array.isArray(data.devices)) {
          setAdminDevicesList(data.devices);
          const devId = getOrCreateDeviceId();
          if (data.devices.includes(devId)) {
            localStorage.setItem('gom_admin_device', 'true');
            sessionStorage.setItem('gom_admin_device', 'true');
            setIsAdminDeviceState(true);
          }
        }
      })
      .catch(() => {});
  }, []);

  const isAdminDevice = useMemo(() => {
    if (currentUser && (currentUser.role === 'admin' || isSamePhone(currentUser.phoneNumber, '0926193920') || isSamePhone(currentUser.phoneNumber, '0951560276'))) return true;
    if (typeof window !== 'undefined') {
      if (sessionStorage.getItem('gom_admin_auth_active') === 'true') return true;
      if (isAdminDeviceState && localStorage.getItem('gom_admin_device') === 'true') return true;
    }
    return false;
  }, [isAdminDeviceState, currentUser]);

  const [savedAccounts, setSavedAccounts] = useState<SavedAccount[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem('gom_saved_accounts');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Remove legacy dummy accounts that shouldn't appear
          return parsed.filter(a => a.phoneNumber !== '+251910324589');
        }
      }
    } catch (e) {}
    return [];
  });

  const syncSavedAccount = (user: User, plainPassword?: string) => {
    if (!user || !user.phoneNumber) return;
    setSavedAccounts(prev => {
      const existing = prev.find(a => a.id === user.id || isSamePhone(a.phoneNumber, user.phoneNumber));
      const cleanUsername = user.username || user.userName || existing?.username || existing?.userName || undefined;
      const entry: SavedAccount = {
        id: user.id,
        userCode: user.userCode || existing?.userCode || getUserUniqueCode(user),
        phoneNumber: user.phoneNumber,
        username: cleanUsername,
        userName: cleanUsername,
        role: user.role,
        walletBalance: user.walletBalance || 0,
        welcomeBonus: user.welcomeBonus || 0,
        totalEarnings: user.totalEarnings || 0,
        currentOrderIndex: user.currentOrderIndex || 0,
        completedOrdersCount: user.completedOrderIds ? user.completedOrderIds.length : 0,
        savedPassword: plainPassword || (existing ? existing.savedPassword : ''),
        lastActiveAt: new Date().toISOString()
      };

      const updated = [entry, ...prev.filter(a => a.id !== user.id && !isSamePhone(a.phoneNumber, user.phoneNumber))];
      const trimmed = updated.slice(0, 50);
      try {
        localStorage.setItem('gom_saved_accounts', JSON.stringify(trimmed));
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem('gom_saved_accounts_plain', JSON.stringify(trimmed));
        }
      } catch (e) {}
      return trimmed;
    });
  };

  const removeSavedAccount = (targetUserId: string) => {
    setSavedAccounts(prev => {
      const updated = prev.filter(a => a.id !== targetUserId && !isSamePhone(a.phoneNumber, targetUserId));
      try {
        localStorage.setItem('gom_saved_accounts', JSON.stringify(updated));
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem('gom_saved_accounts_plain', JSON.stringify(updated));
        }
      } catch (e) {}
      return updated;
    });
  };

  const switchAccount = async (targetUserIdOrPhone: string): Promise<{ success: boolean; message: string }> => {
    const trimmed = (targetUserIdOrPhone || '').trim();
    if (!trimmed) {
      return { success: false, message: 'Please specify an account to switch to.' };
    }

    let target = users.find(u => u.id === trimmed || isSamePhone(u.phoneNumber, trimmed));
    if (!target) {
      try {
        const res = await fetch('/api/users');
        if (res.ok) {
          const freshUsers: User[] = await res.json();
          target = freshUsers.find(u => u.id === trimmed || isSamePhone(u.phoneNumber, trimmed));
        }
      } catch (e) {
        console.warn('[SwitchAccount] Database lookup failed:', e);
      }
    }

    if (!target) {
      try {
        const storedUsers = localStorage.getItem('gom_users');
        if (storedUsers) {
          const parsed = JSON.parse(storedUsers);
          if (Array.isArray(parsed)) {
            target = parsed.find((u: any) => u.id === trimmed || isSamePhone(u.phoneNumber, trimmed));
          }
        }
      } catch (e) {}
    }

    if (!target) {
      const savedMatch = savedAccounts.find(s => s.id === trimmed || isSamePhone(s.phoneNumber, trimmed));
      if (savedMatch) {
        target = {
          id: savedMatch.id,
          phoneNumber: savedMatch.phoneNumber,
          role: savedMatch.role || 'user',
          walletBalance: savedMatch.walletBalance || 1500,
          welcomeBonus: savedMatch.welcomeBonus || 1500,
          totalEarnings: savedMatch.totalEarnings || 0,
          currentOrderIndex: savedMatch.currentOrderIndex || 0,
          completedOrderIds: [],
          inviteCode: `GOM${savedMatch.phoneNumber.slice(-5)}`,
          createdAt: savedMatch.lastActiveAt || new Date().toISOString(),
          passwordHash: ''
        };
      }
    }

    if (!target) {
      return { success: false, message: 'Account not found. Please verify the phone number or account ID.' };
    }

    setUsers(prev => {
      const idx = prev.findIndex(u => u.id === target!.id || isSamePhone(u.phoneNumber, target!.phoneNumber));
      if (idx !== -1) {
        const copy = [...prev];
        copy[idx] = target!;
        return copy;
      }
      return [...prev, target!];
    });

    try {
      const localUsers = JSON.parse(localStorage.getItem('gom_users') || '[]');
      if (Array.isArray(localUsers)) {
        const exIdx = localUsers.findIndex((u: any) => u.id === target!.id || isSamePhone(u.phoneNumber, target!.phoneNumber));
        if (exIdx !== -1) {
          localUsers[exIdx] = target;
        } else {
          localUsers.push(target);
        }
        localStorage.setItem('gom_users', JSON.stringify(localUsers));
      }
    } catch (e) {}

    setCurrentUser(target);
    localStorage.setItem('gom_current_user', JSON.stringify(target));

    const wasAdminDevice = Boolean(
      isAdminDevice ||
      isAdminDeviceState ||
      target.role === 'admin' ||
      isSamePhone(target.phoneNumber, '0926193920') ||
      isSamePhone(target.phoneNumber, '0951560276') ||
      (typeof window !== 'undefined' && (
        localStorage.getItem('gom_admin_device') === 'true' ||
        sessionStorage.getItem('gom_admin_device') === 'true' ||
        (savedAccounts && savedAccounts.some(a => a.role === 'admin' || isSamePhone(a.phoneNumber, '0926193920') || isSamePhone(a.phoneNumber, '0951560276'))) ||
        (localStorage.getItem('gom_saved_accounts') || '').includes('0926193920') ||
        (localStorage.getItem('gom_saved_accounts') || '').includes('0951560276') ||
        (localStorage.getItem('gom_saved_accounts') || '').includes('GOM-ADMIN')
      ))
    );

    if (wasAdminDevice) {
      localStorage.setItem('gom_admin_device', 'true');
      sessionStorage.setItem('gom_admin_device', 'true');
      setIsAdminDeviceState(true);
    }

    if (target.role === 'admin' || isSamePhone(target.phoneNumber, '0926193920')) {
      sessionStorage.setItem('gom_admin_auth_active', 'true');
    } else {
      sessionStorage.removeItem('gom_admin_auth_active');
    }

    syncSavedAccount(target);

    return { success: true, message: `Switched to account ${target.phoneNumber} (${target.role.toUpperCase()}) successfully!` };
  };

  // Keep savedAccounts synchronized whenever current active user's details change
  useEffect(() => {
    if (currentUser) {
      syncSavedAccount(currentUser);
    }
  }, [currentUser?.walletBalance, currentUser?.completedOrderIds?.length, currentUser?.currentOrderIndex, currentUser?.totalEarnings]);

  const [isWhiteScreenLockedState, setIsWhiteScreenLockedState] = useState<boolean>(false);
  const isWhiteScreenLocked = false;

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('gom_white_screen_locked');
      localStorage.removeItem('gom_tax_locked');
      localStorage.removeItem('gom_next_round_locked');
    }
  }, []);

  const [language, setLanguageState] = useState<Language>(() => {
    const saved = localStorage.getItem('gom_lang') as Language;
    return ['en', 'am', 'ar', 'zh', 'es', 'fr', 'sw', 'so', 'pt'].includes(saved) ? saved : 'en';
  });

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    localStorage.setItem('gom_lang', lang);
  };

  const [currency, setCurrencyState] = useState<Currency>(() => {
    const saved = localStorage.getItem('gom_currency') as Currency;
    const allowed: Currency[] = ['ETB', 'USD', 'EUR', 'CNY', 'SAR', 'KES', 'SOS', 'AOA'];
    return allowed.includes(saved) ? saved : 'ETB';
  });

  const setCurrency = (curr: Currency) => {
    setCurrencyState(curr);
    localStorage.setItem('gom_currency', curr);
  };

  // Automatically adjust currency based on the registered country of the currentUser
  useEffect(() => {
    if (currentUser && currentUser.phoneNumber) {
      const phone = currentUser.phoneNumber.trim();
      const isEthiopian = phone.startsWith('+251') || 
                          phone.startsWith('251') || 
                          (!phone.startsWith('+') && (phone.startsWith('09') || phone.startsWith('07') || phone.startsWith('9') || phone.startsWith('7')));
      
      const targetCurrency: Currency = isEthiopian ? 'ETB' : 'USD';
      setCurrencyState(targetCurrency);
      localStorage.setItem('gom_currency', targetCurrency);
    }
  }, [currentUser]);

  const formatPrice = (amount: number, options?: { showUnit?: boolean }) => {
    const showUnit = options?.showUnit !== false;
    const rate = EXCHANGE_RATES[currency] || 1;
    const converted = amount / rate;
    const symbol = CURRENCY_SYMBOLS[currency] || '';
    if (showUnit) {
      if (currency === 'USD' || currency === 'EUR' || currency === 'CNY') {
        return `${symbol}${converted.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
      }
      return `${converted.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${symbol}`;
    }
    return converted.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const [cartTrigger, setCartTrigger] = useState(0);

  const [transactions, setTransactions] = useState<Transaction[]>(() => {
    try {
      const saved = localStorage.getItem('gom_transactions');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  transactionsRef.current = transactions;

  const [announcements, setAnnouncements] = useState<Announcement[]>(() => {
    try {
      const saved = localStorage.getItem('gom_announcements');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
      return INITIAL_ANNOUNCEMENTS;
    } catch (e) {
      return INITIAL_ANNOUNCEMENTS;
    }
  });

  const [supportMessages, setSupportMessages] = useState<SupportMessage[]>(() => {
    try {
      const saved = localStorage.getItem('gom_support');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(() => {
    try {
      const saved = localStorage.getItem('gom_audit_logs');
      return saved ? JSON.parse(saved) : [
        {
          id: "log-init",
          userId: "SYSTEM",
          userPhone: "SYSTEM",
          action: "INITIALIZE",
          details: "GOM system initialized successfully.",
          createdAt: new Date().toISOString()
        }
      ];
    } catch (e) {
      return [
        {
          id: "log-init",
          userId: "SYSTEM",
          userPhone: "SYSTEM",
          action: "INITIALIZE",
          details: "GOM system initialized successfully.",
          createdAt: new Date().toISOString()
        }
      ];
    }
  });

  const [scalingMultiplier, setScalingMultiplier] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('gom_scaling_multiplier');
      return saved ? Number(saved) : 1.5; // 50% increase progressively by default
    } catch (e) {
      return 1.5;
    }
  });

  const [rechargeAccounts, setRechargeAccounts] = useState<RechargeAccount[]>(() => {
    const saved = localStorage.getItem('gom_recharge_accounts');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return ensureDefaultRechargeAccounts(parsed);
        }
      } catch (e) {
        // Fallback
      }
    }
    return DEFAULT_ETH_RECHARGE_ACCOUNTS;
  });

  const [bankLogos, setBankLogos] = useState<{ [key: string]: string }>(() => {
    try {
      const saved = localStorage.getItem('gom_bank_logos');
      return saved ? JSON.parse(saved) : DEFAULT_BANK_LOGOS;
    } catch (e) {
      return DEFAULT_BANK_LOGOS;
    }
  });

  const [marketplaceLogos, setMarketplaceLogos] = useState<{ [key: string]: string }>(() => {
    try {
      const saved = localStorage.getItem('gom_marketplace_logos');
      return saved ? JSON.parse(saved) : DEFAULT_MARKETPLACE_LOGOS;
    } catch (e) {
      return DEFAULT_MARKETPLACE_LOGOS;
    }
  });

  // Custom products costs managed by admin
  const [productCosts, setProductCosts] = useState<{ id: number; baseCost: number; rewardMultiplier: number }[]>(() => {
    const saved = localStorage.getItem('gom_product_costs');
    let loaded: any[] = [];
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          loaded = parsed;
        }
      } catch (e) {}
    }

    // Read scaling multiplier or default to 1.5
    const savedMultiplier = localStorage.getItem('gom_scaling_multiplier');
    const scaling = savedMultiplier ? Number(savedMultiplier) : 1.5;

    // Fixed Level 1 base cost set to 800 ETB
    const dynamicLevel1Base = 800;

    // Always map over all 12 initial products to guarantee all 12 exist
    const rawCosts = INITIAL_PRODUCTS_RAW.map((p, idx) => {
      const existing = loaded.find((item: any) => item.id === p.id);
      if (p.id === 1) {
        return {
          id: 1,
          baseCost: 800,
          rewardMultiplier: (existing && typeof existing.rewardMultiplier === 'number' && existing.rewardMultiplier > 0) ? existing.rewardMultiplier : p.rewardMultiplier
        };
      }
      if (existing && typeof existing.baseCost === 'number' && existing.baseCost > 0) {
        return {
          id: p.id,
          baseCost: existing.baseCost,
          rewardMultiplier: (existing && typeof existing.rewardMultiplier === 'number' && existing.rewardMultiplier > 0) ? existing.rewardMultiplier : p.rewardMultiplier
        };
      } else {
        // If no saved configuration exists yet, calculate progressive scaling dynamically from the randomized base
        const calculatedCost = Math.round(dynamicLevel1Base * Math.pow(scaling, idx));
        return {
          id: p.id,
          baseCost: calculatedCost,
          rewardMultiplier: p.rewardMultiplier
        };
      }
    });

    return sanitizeProductCosts(rawCosts);
  });

  // Dynamic calculated orders for the active user
  const [orders, setOrders] = useState<Order[]>([]);

  // Poll and sync all data from server with local storage fallback to ensure multi-device state is kept perfectly in sync
  const fetchAllData = async () => {
    // 1. Fetch Users
    let uList: User[] = [];
    try {
      const res = await fetch('/api/users');
      if (res.ok) {
        uList = await res.json();
        if (Array.isArray(uList)) {
          const sanitizedList = uList.map((u: any) => ({
            ...u,
            role: u.role || ((isSamePhone(u.phoneNumber, '0926193920') || isSamePhone(u.phoneNumber, '0951560276')) ? 'admin' : 'user'),
          }));
          setUsers(prev => {
            // Preserve all local-only users from prev and from localStorage so registered accounts are never lost
            let localList: User[] = [...prev];
            try {
              const localGom = localStorage.getItem('gom_users');
              if (localGom) {
                const parsed = JSON.parse(localGom);
                if (Array.isArray(parsed)) {
                  parsed.forEach(pu => {
                    if (!localList.some(lu => lu.id === pu.id || isSamePhone(lu.phoneNumber, pu.phoneNumber))) {
                      localList.push(pu);
                    }
                  });
                }
              }
            } catch (e) {}

            const merged = sanitizedList.map(su => {
              const lu = localList.find(p => p.id === su.id || isSamePhone(p.phoneNumber, su.phoneNumber));
              if (lu) {
                return {
                  ...su,
                  walletBalance: Math.max(Number(lu.walletBalance || 0), Number(su.walletBalance || 0)),
                  completedOrderIds: Array.from(new Set([...(lu.completedOrderIds || []), ...(su.completedOrderIds || [])])).sort((a, b) => a - b),
                  onboardingCompleted: lu.onboardingCompleted === false && su.onboardingCompleted !== true
                    ? false
                    : (lu.onboardingCompleted ?? su.onboardingCompleted),
                  materialMode: lu.materialMode || su.materialMode,
                  fixedLevel: lu.fixedLevel ?? su.fixedLevel
                };
              }
              return su;
            });

            // Keep locally registered accounts that backend does not yet have
            localList.forEach(lu => {
              if (!merged.some(m => m.id === lu.id || isSamePhone(m.phoneNumber, lu.phoneNumber))) {
                merged.push(lu);
                fetch('/api/users', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(lu)
                }).catch(() => {});
              }
            });

            try {
              localStorage.setItem('gom_users', JSON.stringify(merged));
            } catch (e) {}
            return merged;
          });
          
          setRawCurrentUser(prev => {
            if (!prev) return null;
            const match = uList.find((u: any) => u.id === prev.id);
            if (!match) return prev;
            const updated = {
              ...prev,
              ...match,
              walletBalance: Math.max(Number(prev.walletBalance || 0), Number(match.walletBalance || 0)),
              completedOrderIds: Array.from(new Set([...(prev.completedOrderIds || []), ...(match.completedOrderIds || [])])).sort((a, b) => a - b),
              onboardingCompleted: prev.onboardingCompleted === false && match.onboardingCompleted !== true
                ? false
                : (prev.onboardingCompleted ?? match.onboardingCompleted),
              materialMode: prev.materialMode || match.materialMode,
              fixedLevel: prev.fixedLevel ?? match.fixedLevel
            };
            localStorage.setItem('gom_current_user', JSON.stringify(updated));
            return updated;
          });
        }
      } else {
        throw new Error('Response not ok');
      }
    } catch (err: any) {
      console.warn('[fetchAllData] Error fetching users from server, falling back to local storage:', err.message || err);
      const savedUsers = localStorage.getItem('gom_users');
      if (savedUsers) {
        try {
          uList = JSON.parse(savedUsers);
          if (Array.isArray(uList)) {
            const sanitizedList = uList.map((u: any) => ({
              ...u,
              role: u.role || ((isSamePhone(u.phoneNumber, '0926193920') || isSamePhone(u.phoneNumber, '0951560276')) ? 'admin' : 'user'),
            }));
            setUsers(sanitizedList);
            setRawCurrentUser(prev => {
              if (!prev) return null;
              const match = uList.find((u: any) => u.id === prev.id);
              if (!match) return prev;
              const updated = {
                ...prev,
                ...match,
                walletBalance: Math.max(Number(prev.walletBalance || 0), Number(match.walletBalance || 0)),
                completedOrderIds: Array.from(new Set([...(prev.completedOrderIds || []), ...(match.completedOrderIds || [])])).sort((a, b) => a - b),
                onboardingCompleted: prev.onboardingCompleted === false && match.onboardingCompleted !== true
                  ? false
                  : (prev.onboardingCompleted ?? match.onboardingCompleted),
                materialMode: prev.materialMode || match.materialMode,
                fixedLevel: prev.fixedLevel ?? match.fixedLevel
              };
              localStorage.setItem('gom_current_user', JSON.stringify(updated));
              return updated;
            });
          }
        } catch (e) {}
      }
    }

    // 2. Fetch Transactions
    try {
      const res = await fetch('/api/transactions');
      if (res.ok) {
        const tList = await res.json();
        if (Array.isArray(tList)) {
          setTransactions(prev => {
            // Collect all locally approved transaction IDs and reference codes to prevent reverting
            const localApproved = new Set<string>();
            const localApprovedRefs = new Set<string>();

            prev.forEach(t => {
              if (t.status === 'approved' || t.status === 'completed') {
                localApproved.add(t.id);
                if (t.accountNumberOrRef) localApprovedRefs.add(t.accountNumberOrRef.trim().toUpperCase());
              }
            });

            try {
              const saved = localStorage.getItem('gom_transactions');
              if (saved) {
                const parsed = JSON.parse(saved);
                if (Array.isArray(parsed)) {
                  parsed.forEach((t: any) => {
                    if (t.status === 'approved' || t.status === 'completed') {
                      localApproved.add(t.id);
                      if (t.accountNumberOrRef) localApprovedRefs.add(t.accountNumberOrRef.trim().toUpperCase());
                    }
                  });
                }
              }
            } catch (e) {}

            const merged = tList.map((serverTx: Transaction) => {
              const isLocallyApproved = localApproved.has(serverTx.id) ||
                (serverTx.type === 'recharge' && serverTx.accountNumberOrRef && localApprovedRefs.has(serverTx.accountNumberOrRef.trim().toUpperCase()));
              
              if (isLocallyApproved && serverTx.status === 'pending') {
                // Keep the approved status and safely sync it back to backend
                fetch(`/api/transactions/${serverTx.id}/status`, {
                  method: 'PUT',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ status: 'approved', tx: serverTx })
                }).catch(() => {});
                return { ...serverTx, status: 'approved' as const };
              }
              return serverTx;
            });

            // Append any locally submitted transactions that haven't landed on server yet
            prev.forEach(localTx => {
              if (!merged.some(m => m.id === localTx.id)) {
                merged.push(localTx);
              }
            });

            localStorage.setItem('gom_transactions', JSON.stringify(merged));
            return merged;
          });
        }
      } else {
        throw new Error('Response not ok');
      }
    } catch (err: any) {
      console.warn('[fetchAllData] Error fetching transactions from server, falling back to local storage:', err.message || err);
      const savedTxs = localStorage.getItem('gom_transactions');
      if (savedTxs) {
        try {
          const tList = JSON.parse(savedTxs);
          if (Array.isArray(tList)) {
            setTransactions(tList);
          }
        } catch (e) {}
      }
    }

    // 3. Fetch Announcements
    try {
      const res = await fetch('/api/announcements');
      if (res.ok) {
        const aList = await res.json();
        if (Array.isArray(aList) && aList.length > 0) {
          setAnnouncements(aList);
          localStorage.setItem('gom_announcements', JSON.stringify(aList));
        } else {
          setAnnouncements(INITIAL_ANNOUNCEMENTS);
          localStorage.setItem('gom_announcements', JSON.stringify(INITIAL_ANNOUNCEMENTS));
        }
      } else {
        throw new Error('Response not ok');
      }
    } catch (err: any) {
      console.warn('[fetchAllData] Error fetching announcements from server, falling back to local storage:', err.message || err);
      const savedAnns = localStorage.getItem('gom_announcements');
      if (savedAnns) {
        try {
          const aList = JSON.parse(savedAnns);
          if (Array.isArray(aList) && aList.length > 0) {
            setAnnouncements(aList);
          } else {
            setAnnouncements(INITIAL_ANNOUNCEMENTS);
          }
        } catch (e) {
          setAnnouncements(INITIAL_ANNOUNCEMENTS);
        }
      } else {
        setAnnouncements(INITIAL_ANNOUNCEMENTS);
      }
    }

    // 4. Fetch Support Messages
    try {
      const res = await fetch('/api/support');
      if (res.ok) {
        const sList = await res.json();
        if (Array.isArray(sList)) {
          setSupportMessages(sList);
          localStorage.setItem('gom_support', JSON.stringify(sList));
        }
      } else {
        throw new Error('Response not ok');
      }
    } catch (err: any) {
      console.warn('[fetchAllData] Error fetching support from server, falling back to local storage:', err.message || err);
      const savedSupport = localStorage.getItem('gom_support');
      if (savedSupport) {
        try {
          const sList = JSON.parse(savedSupport);
          if (Array.isArray(sList)) {
            setSupportMessages(sList);
          }
        } catch (e) {}
      }
    }

    // 5. Fetch Audit Logs
    try {
      const res = await fetch('/api/audit-logs');
      if (res.ok) {
        const lList = await res.json();
        if (Array.isArray(lList)) {
          setAuditLogs(lList);
          localStorage.setItem('gom_audit_logs', JSON.stringify(lList));
        }
      } else {
        throw new Error('Response not ok');
      }
    } catch (err: any) {
      console.warn('[fetchAllData] Error fetching audit logs from server, falling back to local storage:', err.message || err);
      const savedLogs = localStorage.getItem('gom_audit_logs');
      if (savedLogs) {
        try {
          const lList = JSON.parse(savedLogs);
          if (Array.isArray(lList)) {
            setAuditLogs(lList);
          }
        } catch (e) {}
      }
    }

    // 6. Fetch Recharge Accounts
    try {
      const res = await fetch('/api/recharge-accounts');
      if (res.ok) {
        const accList = await res.json();
        if (Array.isArray(accList)) {
          const finalAccs = ensureDefaultRechargeAccounts(accList);
          setRechargeAccounts(finalAccs);
          localStorage.setItem('gom_recharge_accounts', JSON.stringify(finalAccs));
        }
      } else {
        throw new Error('Response not ok');
      }
    } catch (err: any) {
      console.warn('[fetchAllData] Error fetching recharge accounts, falling back to local storage:', err.message || err);
      const savedAccs = localStorage.getItem('gom_recharge_accounts');
      if (savedAccs) {
        try {
          const accList = JSON.parse(savedAccs);
          if (Array.isArray(accList)) {
            setRechargeAccounts(ensureDefaultRechargeAccounts(accList));
          }
        } catch (e) {}
      }
    }

    // 7. Fetch System Config
    try {
      const res = await fetch('/api/system-config');
      if (res.ok) {
        const dbConfig = await res.json();
        if (dbConfig) {
          if (dbConfig.scalingMultiplier !== undefined) {
            setScalingMultiplier(Number(dbConfig.scalingMultiplier));
            localStorage.setItem('gom_scaling_multiplier', String(dbConfig.scalingMultiplier));
          }
          if (dbConfig.productCosts) {
            const sanitizedCosts = dbConfig.productCosts.map((p: any) => p.id === 1 ? { ...p, baseCost: 800 } : p);
            setProductCosts(sanitizedCosts);
            localStorage.setItem('gom_product_costs', JSON.stringify(sanitizedCosts));
          }
          if (dbConfig.bankLogos) {
            setBankLogos(dbConfig.bankLogos);
            localStorage.setItem('gom_bank_logos', JSON.stringify(dbConfig.bankLogos));
          }
          if (dbConfig.marketplaceLogos) {
            setMarketplaceLogos(dbConfig.marketplaceLogos);
            localStorage.setItem('gom_marketplace_logos', JSON.stringify(dbConfig.marketplaceLogos));
          }
        }
      } else {
        throw new Error('Response not ok');
      }
    } catch (err: any) {
      console.warn('[fetchAllData] Error fetching system-config, falling back to local storage:', err.message || err);
      const savedScalingMultiplier = localStorage.getItem('gom_scaling_multiplier');
      if (savedScalingMultiplier) {
        setScalingMultiplier(Number(savedScalingMultiplier));
      }
      const savedProductCosts = localStorage.getItem('gom_product_costs');
      if (savedProductCosts) {
        try {
          const parsed = JSON.parse(savedProductCosts);
          if (Array.isArray(parsed)) {
            setProductCosts(parsed);
          }
        } catch (e) {}
      }
    }

    // 8. Fetch Recharge Codes
    try {
      const res = await fetch('/api/recharge-codes');
      if (res.ok) {
        const dbRechargeCodes = await res.json();
        if (dbRechargeCodes) {
          if (dbRechargeCodes.usedCodes) {
            setUsedCodes(dbRechargeCodes.usedCodes);
            localStorage.setItem('gom_used_verification_codes', JSON.stringify(dbRechargeCodes.usedCodes));
          }
          if (dbRechargeCodes.generatedCodes) {
            setAdminGeneratedCodes(dbRechargeCodes.generatedCodes);
            localStorage.setItem('gom_generated_codes', JSON.stringify(dbRechargeCodes.generatedCodes));
          }
        }
      } else {
        throw new Error('Response not ok');
      }
    } catch (err: any) {
      console.warn('[fetchAllData] Error fetching recharge-codes, falling back to local storage:', err.message || err);
      const savedUsedCodes = localStorage.getItem('gom_used_verification_codes');
      if (savedUsedCodes) {
        try {
          const parsed = JSON.parse(savedUsedCodes);
          if (Array.isArray(parsed)) {
            setUsedCodes(parsed);
          }
        } catch (e) {}
      }
      const savedGeneratedCodes = localStorage.getItem('gom_generated_codes');
      if (savedGeneratedCodes) {
        try {
          const parsed = JSON.parse(savedGeneratedCodes);
          if (Array.isArray(parsed)) {
            setAdminGeneratedCodes(parsed);
          }
        } catch (e) {}
      }
    }

    // 9. Fetch Admin Gift Codes
    try {
      const res = await fetch('/api/gift-codes');
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.giftCodes)) {
          setAdminGiftCodes(data.giftCodes);
          localStorage.setItem('gom_admin_gift_codes', JSON.stringify(data.giftCodes));
        }
      }
    } catch (err: any) {
      console.warn('[fetchAllData] Error fetching gift-codes, falling back to local storage:', err.message || err);
    }

    // 10. Fetch Unlock Codes
    try {
      const res = await fetch('/api/unlock-codes');
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.unlockCodes)) {
          setUnlockCodes(data.unlockCodes);
          localStorage.setItem('gom_unlock_codes', JSON.stringify(data.unlockCodes));
        }
      }
    } catch (err: any) {
      console.warn('[fetchAllData] Error fetching unlock-codes:', err.message || err);
    }
  };

  // Real-time synchronization listeners using standard local polling
  useEffect(() => {
    fetchAllData();
    // Bulk sync offline-created users on boot
    const syncOfflineUsers = async () => {
      const saved = localStorage.getItem('gom_users');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            await fetch('/api/users/sync-bulk', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ localUsers: parsed })
            });
            fetchAllData();
          }
        } catch (e) {}
      }
    };
    syncOfflineUsers();

    const interval = setInterval(fetchAllData, 8000);

    return () => {
      clearInterval(interval);
    };
  }, []);

  // Sync rawCurrentUser update when users array is modified in Firestore
  useEffect(() => {
    if (rawCurrentUser) {
      const updated = users.find(u => u.id === rawCurrentUser.id);
      if (updated) {
        if (JSON.stringify(updated) !== JSON.stringify(rawCurrentUser)) {
          setRawCurrentUser(updated);
          localStorage.setItem('gom_current_user', JSON.stringify(updated));
        }
      }
    }
  }, [users, rawCurrentUser]);

  // Keep localStorage session synced
  useEffect(() => {
    localStorage.setItem('gom_current_user', JSON.stringify(rawCurrentUser));
  }, [rawCurrentUser]);

  // Recalculate dynamic orders list whenever user changes, productCosts scale, or balance shifts
  useEffect(() => {
    if (!currentUser) {
      setOrders([]);
      return;
    }

    // Wait until a newly registered user chooses their material method (and level if Fixed) before locking order costs
    if (currentUser.onboardingCompleted === false || needsFixedLevelSelection(currentUser)) {
      setOrders([]);
      return;
    }

    // Stable seed based on currentUser id
    let userSeed = 0;
    const userIdStr = currentUser.id || '';
    for (let i = 0; i < userIdStr.length; i++) {
      userSeed = (userSeed << 5) - userSeed + userIdStr.charCodeAt(i);
      userSeed |= 0;
    }
    userSeed = Math.abs(userSeed);

    const fixedModeActive = isFixedMaterialUser(currentUser);
    const fixedLevelCfg = fixedModeActive ? getFixedLevelConfig(currentUser.fixedLevel) : undefined;
    const activeProductCosts = fixedLevelCfg
      ? productCosts.slice(0, fixedLevelCfg.orderCount)
      : productCosts;

    const simulation = fixedLevelCfg
      ? getSimulatedFixedCostAndBalance(
          fixedLevelCfg.level,
          currentUser.walletBalance || 1500,
          currentUser.lockedOrderCosts
        )
      : getSimulatedCostAndBalanceForUser(
          currentUser.id,
          productCosts,
          currentUser.lockedOrderCosts
        );

    const { simulatedCosts, simulatedRewards } = simulation;

    const completedIds = currentUser.completedOrderIds || [];
    const firstUncompletedIdx = activeProductCosts.findIndex(p => !completedIds.includes(p.id));

    const existingLockedCosts = currentUser.lockedOrderCosts || {};
    let newlyLockedCosts: { [key: number]: LockedOrderData } | null = null;
    const usedOrderImages = new Set<string>();

    const calculated: Order[] = activeProductCosts.map((rawProd, idx) => {
      const isCompleted = completedIds.includes(rawProd.id);
      const orderId = rawProd.id;
      
      let status: OrderStatus = 'locked';
      if (isCompleted) {
        status = 'completed';
      } else if (idx === firstUncompletedIdx || firstUncompletedIdx === -1) {
        // Find if they have an active 'in_cart' state for this order
        const cartStateKey = `gom_cart_${currentUser.id}_${rawProd.id}`;
        const hasInCart = localStorage.getItem(cartStateKey) === 'true';
        status = hasInCart ? 'in_cart' : 'available';
      } else {
        status = 'locked';
      }

      const r2 = (n: number) => Math.round(n * 100) / 100;
      const rechargesMap: { [key: number]: number } = { 1: 50, 4: 399, 8: 2497, 12: 10832, 15: 26600 };
      const isRechargeOrder = fixedLevelCfg
        ? orderId === 1
        : rechargesMap[orderId] !== undefined;

      // Use locked cost if order was already generated, or generate ONCE when it becomes active
      let lockedObj = (newlyLockedCosts && newlyLockedCosts[orderId]) || existingLockedCosts[orderId];

      if (!lockedObj && (status === 'available' || status === 'in_cart')) {
        // Order generated for the FIRST time! Calculate material cost & reward once and lock them.
        const walletBefore = currentUser.walletBalance;
        const requiredRecharge = fixedLevelCfg
          ? (orderId === 1 ? fixedLevelCfg.rechargeAmount : 0)
          : (isRechargeOrder ? rechargesMap[orderId] : 0);

        let cost = 0;
        if (isRechargeOrder) {
          cost = r2(walletBefore + requiredRecharge);
        } else {
          cost = r2(Math.max(10, walletBefore - 3.50));
        }

        let reward = 0;
        if (fixedLevelCfg) {
          reward = fixedLevelCfg.orderRewards[orderId - 1] || 10000;
        } else {
          const baseTargetRewards: { [key: number]: number } = {
            1: 280, 2: 320, 3: 405, 4: 520, 5: 1150, 6: 2100, 7: 6478,
            8: 8200, 9: 9500, 10: 11000, 11: 13465, 12: 22000, 13: 30000,
            14: 38865, 15: 50000
          };
          const prevReward = orderId > 1 ? (simulatedRewards as any)?.[orderId - 1] || 0 : 0;
          reward = baseTargetRewards[orderId] || r2(cost * 0.35);
          if (reward <= prevReward) {
            reward = r2(prevReward + 50);
          }
        }

        lockedObj = {
          materialCost: cost,
          reward,
          requiredRecharge,
          walletBefore,
          orderStatus: status,
        };

        if (!newlyLockedCosts) {
          newlyLockedCosts = { ...existingLockedCosts };
        }
        newlyLockedCosts[orderId] = lockedObj;
      } else if (lockedObj && fixedLevelCfg && (status === 'available' || status === 'in_cart')) {
        const expectedFixedReward = fixedLevelCfg.orderRewards[orderId - 1];
        if (expectedFixedReward && lockedObj.reward !== expectedFixedReward) {
          lockedObj = {
            ...lockedObj,
            reward: expectedFixedReward,
          };
          if (!newlyLockedCosts) {
            newlyLockedCosts = { ...existingLockedCosts };
          }
          newlyLockedCosts[orderId] = lockedObj;
        }
      }

      const cost = lockedObj ? lockedObj.materialCost : (simulatedCosts[orderId] || rawProd.baseCost);
      const reward = lockedObj ? lockedObj.reward : ((simulatedRewards as any)?.[orderId] || r2(cost * 0.35));

      // Minimum Recharge calculation based on fixed material cost vs current wallet balance
      const minRechargeRequired = r2(Math.max(0, cost - currentUser.walletBalance));

      const override = currentUser.cycleProductOverrides?.find(o => o.id === rawProd.id);
      
      const pool = ALTERNATIVE_PRODUCTS_POOLS[rawProd.id] || [];
      let stableProduct = {
        productName: INITIAL_PRODUCTS_RAW.find(p => p.id === rawProd.id)?.productName || `Premium Order Product ${rawProd.id}`,
        productImage: INITIAL_PRODUCTS_RAW.find(p => p.id === rawProd.id)?.productImage || ""
      };
      if (pool && pool.length > 0) {
        const stableIndex = (userSeed + rawProd.id) % pool.length;
        stableProduct = pool[stableIndex];
      }

      let productName = override ? override.productName : stableProduct.productName;
      let productImage = override ? override.productImage : stableProduct.productImage;

      // STRICT UNIQUENESS GUARANTEE: Never duplicate material image across different orders
      if (!productImage || usedOrderImages.has(productImage) || (rawProd.id === 14 && productImage.includes('photo-1451187580459-43490279c0fa'))) {
        const uniqueCandidate = pool.find(item => item.productImage && !usedOrderImages.has(item.productImage))
          || (!usedOrderImages.has(stableProduct.productImage) ? stableProduct : null)
          || (!usedOrderImages.has(rawProd.productImage) ? rawProd : null);
        if (uniqueCandidate) {
          productName = uniqueCandidate.productName;
          productImage = uniqueCandidate.productImage;
        }
      }
      if (productImage) {
        usedOrderImages.add(productImage);
      }

      return {
        id: rawProd.id,
        productName,
        productImage,
        materialCost: cost,
        reward,
        minRechargeRequired,
        status
      };
    });

    if (newlyLockedCosts) {
      const updatedUser: User = {
        ...currentUser,
        lockedOrderCosts: newlyLockedCosts
      };
      setCurrentUser(updatedUser);
      setUsers(prev => {
        const next = prev.map(u => u.id === currentUser.id ? updatedUser : u);
        localStorage.setItem('gom_users', JSON.stringify(next));
        return next;
      });
      localStorage.setItem('gom_current_user', JSON.stringify(updatedUser));
      fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedUser)
      }).catch(err => console.error("Failed to sync locked order costs:", err));
    }

    setOrders(calculated);
  }, [currentUser, productCosts, scalingMultiplier, cartTrigger]);

  // Reports calculations
  const [systemReports, setSystemReports] = useState<SystemReport>({
    totalUsers: 0,
    totalRecharged: 0,
    totalWithdrawn: 0,
    totalRewardsDistributed: 0,
    pendingRechargesCount: 0,
    pendingWithdrawalsCount: 0,
  });

  useEffect(() => {
    const userList = users.filter(u => u.role !== 'admin');
    const approvedRecharges = transactions.filter(t => t.type === 'recharge' && t.status === 'approved');
    const approvedWithdrawals = transactions.filter(t => t.type === 'withdraw' && t.status === 'approved');
    const distributedRewards = transactions.filter(t => (t.type === 'reward' || t.type === 'welcome_bonus') && t.status === 'completed');

    setSystemReports({
      totalUsers: userList.length,
      totalRecharged: approvedRecharges.reduce((sum, t) => sum + t.amount, 0),
      totalWithdrawn: approvedWithdrawals.reduce((sum, t) => sum + t.amount, 0),
      totalRewardsDistributed: distributedRewards.reduce((sum, t) => sum + t.amount, 0),
      pendingRechargesCount: transactions.filter(t => t.type === 'recharge' && t.status === 'pending').length,
      pendingWithdrawalsCount: transactions.filter(t => t.type === 'withdraw' && t.status === 'pending').length,
    });
  }, [users, transactions]);

  // HELPERS
  const logAudit = async (userId: string, userPhone: string, action: string, details: string) => {
    const log: AuditLog = {
      id: generateId('LOG'),
      userId,
      userPhone,
      action,
      details,
      createdAt: new Date().toISOString()
    };
    try {
      await fetch('/api/audit-logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(log)
      });
    } catch (e) {
      console.warn("Error writing audit log to Firestore, saving locally:", e);
      // Fallback: update local auditLogs state
      const localLogs = [log, ...auditLogs];
      setAuditLogs(localLogs);
      localStorage.setItem('gom_audit_logs', JSON.stringify(localLogs));
    }
  };

  // AUTH ACTIONS
  const register = async (phoneNumber: string, passwordPlain: string, referralCode?: string, username?: string) => {
    // Phone validation (relaxed for multi-country support)
    const trimmedPhone = phoneNumber.trim();
    const isE164 = trimmedPhone.match(/^\+\d{7,15}$/);
    const isEthiopianLocal = trimmedPhone.match(/^(09|07)\d{8}$/);
    if (!isE164 && !isEthiopianLocal) {
      return { success: false, message: 'Invalid phone format. Please enter a valid phone number (e.g. +2519xxxxxxxx).' };
    }

    // Check both memory state and localStorage to prevent duplicate account registration
    const saved = localStorage.getItem('gom_users');
    let allUsersToCheck = [...users];
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          parsed.forEach(u => {
            if (!allUsersToCheck.some(ex => ex.id === u.id)) {
              allUsersToCheck.push(u);
            }
          });
        }
      } catch (e) {}
    }

    let exists = allUsersToCheck.some(u => isSamePhone(u.phoneNumber, trimmedPhone));
    
    // Direct database query fallback to prevent duplicate registrations
    if (!exists) {
      try {
        const res = await fetch('/api/users');
        if (res.ok) {
          const dbUsers = await res.json();
          if (Array.isArray(dbUsers)) {
            exists = dbUsers.some((u: any) => isSamePhone(u.phoneNumber, trimmedPhone));
          }
        }
      } catch (err) {
        console.warn('[Register] Failed to fetch latest users from server for register check:', err);
      }
    }

    const currentDeviceId = getOrCreateDeviceId();
    let isServerAdminDevice = adminDevicesList.includes(currentDeviceId);
    if (!isServerAdminDevice) {
      try {
        const devRes = await fetch('/api/admin/devices');
        if (devRes.ok) {
          const devData = await devRes.json();
          if (devData.success && Array.isArray(devData.devices)) {
            setAdminDevicesList(devData.devices);
            if (devData.devices.includes(currentDeviceId)) {
              isServerAdminDevice = true;
            }
          }
        }
      } catch (e) {}
    }

    const hasAdminInSavedAccounts = Boolean(
      savedAccounts && savedAccounts.some(a => a.role === 'admin' || isSamePhone(a.phoneNumber, '0926193920') || isSamePhone(a.phoneNumber, '0951560276'))
    );
    const hasAdminStored = Boolean(
      (typeof window !== 'undefined') && (
        localStorage.getItem('gom_admin_device') === 'true' ||
        sessionStorage.getItem('gom_admin_device') === 'true' ||
        isSamePhone(localStorage.getItem('gom_remembered_phone') || '', '0926193920') ||
        isSamePhone(localStorage.getItem('gom_remembered_phone') || '', '0951560276') ||
        isSamePhone(localStorage.getItem('gom_phone') || '', '0926193920') ||
        isSamePhone(localStorage.getItem('gom_phone') || '', '0951560276')
      )
    );

    const isDeviceAdmin = isAdminDevice || 
                          isServerAdminDevice ||
                          hasAdminInSavedAccounts ||
                          hasAdminStored ||
                          currentDeviceId === 'DEV-4m2xf8nc5fwntlm42b4zh' ||
                          users.some(u => u.deviceId === currentDeviceId && (u.role === 'admin' || isSamePhone(u.phoneNumber, '0926193920') || isSamePhone(u.phoneNumber, '0951560276'))) ||
                          isSamePhone(trimmedPhone, '0926193920') ||
                          isSamePhone(trimmedPhone, '0951560276');

    const deviceAssociatedUser = users.find(u => u.deviceId === currentDeviceId);
    const isBoundToAdmin = Boolean(
      deviceAssociatedUser && (deviceAssociatedUser.role === 'admin' || isSamePhone(deviceAssociatedUser.phoneNumber, '0926193920') || isSamePhone(deviceAssociatedUser.phoneNumber, '0951560276'))
    );
    if (isBoundToAdmin || isDeviceAdmin) {
      localStorage.setItem('gom_admin_device', 'true');
      sessionStorage.setItem('gom_admin_device', 'true');
      setIsAdminDeviceState(true);
      fetch('/api/admin/devices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: currentDeviceId })
      }).catch(() => {});
    }

    // Strict single-account-per-device enforcement for regular (non-admin) devices:
    // "Because the other user has able to only register one phone number
    // So in this device allow register with multiple phone number."
    if (!isDeviceAdmin && !isBoundToAdmin) {
      const registeredPhoneOnDevice = typeof window !== 'undefined' ? localStorage.getItem('gom_device_registered_phone') : null;
      const existingDeviceUser = users.find(u => u.deviceId === currentDeviceId && !isSamePhone(u.phoneNumber, trimmedPhone));
      const existingSavedNonAdminAccount = savedAccounts.find(a => !isSamePhone(a.phoneNumber, trimmedPhone) && a.role !== 'admin' && !isSamePhone(a.phoneNumber, '0926193920') && !isSamePhone(a.phoneNumber, '0951560276'));

      if (
        (registeredPhoneOnDevice && !isSamePhone(registeredPhoneOnDevice, trimmedPhone)) ||
        existingDeviceUser ||
        existingSavedNonAdminAccount
      ) {
        return {
          success: false,
          message: 'Device registration limit reached. Only one account can be registered per device. This device is already linked to an existing account. Please sign in with your registered account.'
        };
      }
    }

    if (exists) {
      if (isDeviceAdmin || isBoundToAdmin) {
        // Admin device creating or managing an account with this phone number:
        // Update password, log in, and sync to saved accounts
        const matched = allUsersToCheck.find(u => isSamePhone(u.phoneNumber, trimmedPhone));
        if (matched) {
          const hashed = await hashPassword(passwordPlain);
          const updated: User = { ...matched, passwordHash: hashed };
          await fetch('/api/users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updated)
          }).catch(() => {});
          
          setUsers(prev => {
            const up = prev.map(u => u.id === matched.id ? updated : u);
            localStorage.setItem('gom_users', JSON.stringify(up));
            return up;
          });
          setCurrentUser(updated);
          localStorage.setItem('gom_current_user', JSON.stringify(updated));
          syncSavedAccount(updated, passwordPlain);
          return { success: true, message: `Account ${matched.phoneNumber} updated with new password and signed in successfully!` };
        }
      }
      return { success: false, message: 'Phone number already registered. Duplicate account creation is not allowed.' };
    }

    const hashed = await hashPassword(passwordPlain);
    const userId = generateUserId();
    const phoneDigits = trimmedPhone.replace(/[^0-9]/g, '');
    const suffix = phoneDigits.slice(-5) || userId.slice(-5);
    const userInviteCode = `GOM${suffix}`;

    let baseWelcomeBonus = 1500;
    let initialBalance = 1500;
    let referredBy: string | undefined = undefined;
    const additionalTxs: Transaction[] = [];
    let freshUsers = [...users];

    if (referralCode && referralCode.trim() !== '') {
      const extracted = extractInviteCode(referralCode);
      const cleanRef = extracted.toUpperCase();
      let referrer = freshUsers.find(u => 
        isSamePhone(u.phoneNumber, extracted) || 
        (u.inviteCode && u.inviteCode.toUpperCase() === cleanRef) || 
        u.id === extracted
      );

      // Robust fallback: if referrer is not found in the currently loaded client-side users,
      // fetch the freshest, complete user list from the PostgreSQL database directly
      if (!referrer) {
        try {
          const res = await fetch('/api/users');
          if (res.ok) {
            const dbUsers = await res.json();
            if (Array.isArray(dbUsers)) {
              freshUsers = dbUsers;
              referrer = freshUsers.find(u => 
                isSamePhone(u.phoneNumber, extracted) || 
                (u.inviteCode && u.inviteCode.toUpperCase() === cleanRef) || 
                u.id === extracted
              );
            }
          }
        } catch (err) {
          console.warn('[Register] Failed to fetch freshest users from server for referral check:', err);
        }
      }

      if (!referrer) {
        return { success: false, message: 'Invalid invite/referral code. Please check or leave empty.' };
      }

      referredBy = referrer.id;
      initialBalance = 1696; // 1500 welcome + 196 bonus

      // Referral bonus transaction for new user
      additionalTxs.push({
        id: generateId('TX'),
        userId: userId,
        userPhone: trimmedPhone,
        type: 'referral_bonus',
        amount: 196,
        status: 'completed',
        createdAt: new Date().toISOString(),
        description: `Registration referral bonus of 196 ETB credited (Invited by ${referrer.phoneNumber}).`
      });

      // Referral bonus transaction for referrer
      additionalTxs.push({
        id: generateId('TX'),
        userId: referrer.id,
        userPhone: referrer.phoneNumber,
        type: 'referral_bonus',
        amount: 196,
        status: 'completed',
        createdAt: new Date().toISOString(),
        description: `Referral Reward of 196 ETB credited for inviting ${trimmedPhone}.`
      });
    }

    const overrides = generateUniqueProductOverrides();

    const newUser: User = {
      id: userId,
      userCode: generateUserCode(),
      phoneNumber: trimmedPhone,
      passwordHash: hashed,
      walletBalance: initialBalance,
      welcomeBonus: baseWelcomeBonus,
      totalEarnings: 0,
      role: 'user',
      createdAt: new Date().toISOString(),
      currentOrderIndex: 0,
      completedOrderIds: [],
      inviteCode: userInviteCode,
      referredBy: referredBy || '',
      referralCount: 0,
      referralEarnings: 0,
      username: username?.trim() || undefined,
      cycleProductOverrides: overrides,
      onboardingCompleted: false,
      deviceId: ((isDeviceAdmin || isBoundToAdmin) && !isSamePhone(trimmedPhone, '0926193920') && !isSamePhone(trimmedPhone, '0951560276'))
        ? `DEV-ACC-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`
        : currentDeviceId
    };

    const welcomeBonusTransaction: Transaction = {
      id: generateId('TX'),
      userId: userId,
      userPhone: trimmedPhone,
      type: 'welcome_bonus',
      amount: 1500,
      status: 'completed',
      createdAt: new Date().toISOString(),
      description: 'Registration 1500 ETB Welcome Bonus credited.'
    };

    try {
      // Write user and welcome bonus to PostgreSQL
      await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newUser)
      });
      await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(welcomeBonusTransaction)
      });

      // Add referral transactions
      for (const tx of additionalTxs) {
        await fetch('/api/transactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(tx)
        });
      }

      // Update referrer user in PostgreSQL
      if (referredBy) {
        const referrerToUpdate = freshUsers.find(u => u.id === referredBy);
        if (referrerToUpdate) {
          const updatedReferrer = {
            ...referrerToUpdate,
            walletBalance: referrerToUpdate.walletBalance + 196,
            referralEarnings: (referrerToUpdate.referralEarnings || 0) + 196,
            referralCount: (referrerToUpdate.referralCount || 0) + 1
          };
          await fetch('/api/users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updatedReferrer)
          });
        }
      }

      // Update local users and save directly to localStorage so every registered account is fully persisted
      let updatedUsers = [...users.filter(u => u.id !== newUser.id && !isSamePhone(u.phoneNumber, newUser.phoneNumber)), newUser];
      if (referredBy) {
        updatedUsers = updatedUsers.map(u => {
          if (u.id === referredBy) {
            return {
              ...u,
              walletBalance: u.walletBalance + 196,
              referralEarnings: (u.referralEarnings || 0) + 196,
              referralCount: (u.referralCount || 0) + 1
            };
          }
          return u;
        });
      }
      setUsers(updatedUsers);
      try {
        localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
      } catch (e) {}

      // Update local transactions and save to localStorage
      const newTxs = [welcomeBonusTransaction, ...additionalTxs, ...transactions];
      setTransactions(newTxs);
      try {
        localStorage.setItem('gom_transactions', JSON.stringify(newTxs));
      } catch (e) {}

      // Sync active session and persist credentials in localStorage
      setCurrentUser(newUser);
      try {
        localStorage.setItem('gom_current_user', JSON.stringify(newUser));
        localStorage.setItem('gom_has_logged_in', 'true');
      } catch (e) {}
      syncSavedAccount(newUser, passwordPlain);

      if (isDeviceAdmin || isBoundToAdmin) {
        localStorage.setItem('gom_admin_device', 'true');
        sessionStorage.setItem('gom_admin_device', 'true');
        setIsAdminDeviceState(true);
      } else {
        localStorage.setItem('gom_device_registered_phone', trimmedPhone);
      }

      await logAudit(userId, trimmedPhone, 'REGISTER', `Successfully registered. Automatically credited 1500 Welcome Bonus.${referredBy ? ' Plus 196 referral bonus.' : ''}`);
      if (referredBy) {
        const referrerToUpdate = freshUsers.find(u => u.id === referredBy);
        if (referrerToUpdate) {
          await logAudit(referrerToUpdate.id, referrerToUpdate.phoneNumber, 'REFERRAL_BONUS', `Referred ${trimmedPhone}. Credited +196 ETB.`);
        }
      }

      return { success: true, message: `Registration successful! Welcome bonus of 1500 ETB credited.${referredBy ? ' Additional 196 ETB referral bonus credited!' : ''}` };
    } catch (e) {
      console.error("Error committing registration batch to Firestore, falling back to local storage:", e);
      
      // Update local users
      let updatedUsers = [...freshUsers, newUser];
      if (referredBy) {
        updatedUsers = updatedUsers.map(u => {
          if (u.id === referredBy) {
            return {
              ...u,
              walletBalance: u.walletBalance + 196,
              referralEarnings: (u.referralEarnings || 0) + 196,
              referralCount: (u.referralCount || 0) + 1
            };
          }
          return u;
        });
      }
      setUsers(updatedUsers);
      localStorage.setItem('gom_users', JSON.stringify(updatedUsers));

      // Update local transactions
      const newTxs = [welcomeBonusTransaction, ...additionalTxs, ...transactions];
      setTransactions(newTxs);
      localStorage.setItem('gom_transactions', JSON.stringify(newTxs));

      // Update current user
      setCurrentUser(newUser);
      syncSavedAccount(newUser, passwordPlain);
      try {
        localStorage.setItem('gom_has_logged_in', 'true');
      } catch (e) {}
      if (!isDeviceAdmin && !isBoundToAdmin) {
        localStorage.setItem('gom_device_registered_phone', trimmedPhone);
      }

      // Add local audit logs
      const localLogs = [
        {
          id: generateId('LOG'),
          userId: newUser.id,
          userPhone: trimmedPhone,
          action: 'REGISTER',
          details: `Successfully registered (Local Fallback). Automatically credited 1500 Welcome Bonus.${referredBy ? ' Plus 196 referral bonus.' : ''}`,
          createdAt: new Date().toISOString()
        },
        ...(referredBy ? [{
          id: generateId('LOG'),
          userId: referredBy,
          userPhone: users.find(u => u.id === referredBy)?.phoneNumber || '',
          action: 'REFERRAL_BONUS',
          details: `Referred ${trimmedPhone}. Credited +196 ETB (Local Fallback).`,
          createdAt: new Date().toISOString()
        }] : []),
        ...auditLogs
      ];
      setAuditLogs(localLogs);
      localStorage.setItem('gom_audit_logs', JSON.stringify(localLogs));

      return { success: true, message: `Registration successful (Offline Fallback)! Welcome bonus of 1500 ETB credited.${referredBy ? ' Additional 196 ETB referral bonus credited!' : ''}` };
    }
  };

  const login = async (phoneNumber: string, passwordPlain: string) => {
    const trimmedPhone = phoneNumber.trim();
    const hashed = await hashPassword(passwordPlain);
    const isAdminPhone = isSamePhone(trimmedPhone, '0926193920') || isSamePhone(trimmedPhone, '0951560276');
    const isSpecialUser = isSamePhone(trimmedPhone, '0939534334');

    const cleanDigits = trimmedPhone.replace(/\D/g, '');
    const phoneVariations = [
      trimmedPhone,
      cleanDigits,
      cleanDigits.startsWith('251') ? '0' + cleanDigits.substring(3) : '',
      cleanDigits.startsWith('251') ? cleanDigits.substring(3) : '',
      !cleanDigits.startsWith('251') && cleanDigits.startsWith('0') ? '251' + cleanDigits.substring(1) : '',
      !cleanDigits.startsWith('251') && cleanDigits.startsWith('0') ? '+' + '251' + cleanDigits.substring(1) : '',
      cleanDigits.length >= 9 ? cleanDigits.slice(-9) : '',
    ].filter(Boolean);

    const matchesTargetPhone = (targetPhone?: string) => {
      if (!targetPhone) return false;
      if (isSamePhone(targetPhone, trimmedPhone)) return true;
      return phoneVariations.some(variant => isSamePhone(targetPhone, variant));
    };

    // 1. Gather all candidates from React users state
    let candidateUsers: User[] = [...users.filter(u => matchesTargetPhone(u.phoneNumber))];

    // 2. Gather candidates from localStorage 'gom_users' (directly read from storage)
    try {
      const storedGomUsers = localStorage.getItem('gom_users');
      if (storedGomUsers) {
        const parsed = JSON.parse(storedGomUsers);
        if (Array.isArray(parsed)) {
          parsed.forEach(pu => {
            if (matchesTargetPhone(pu.phoneNumber) && !candidateUsers.some(cu => cu.id === pu.id)) {
              candidateUsers.push(pu);
            }
          });
        }
      }
    } catch (e) {}

    // 3. Gather candidates from savedAccounts & 'gom_saved_accounts' in local storage
    try {
      const storedSaved = localStorage.getItem('gom_saved_accounts');
      const allSavedAccs = [...savedAccounts];
      if (storedSaved) {
        const parsed = JSON.parse(storedSaved);
        if (Array.isArray(parsed)) {
          parsed.forEach(sa => {
            if (!allSavedAccs.some(a => a.id === sa.id)) allSavedAccs.push(sa);
          });
        }
      }
      for (const sa of allSavedAccs) {
        if (matchesTargetPhone(sa.phoneNumber) && !candidateUsers.some(cu => cu.id === sa.id)) {
          const savedHash = sa.savedPassword ? await hashPassword(sa.savedPassword) : '';
          candidateUsers.push({
            id: sa.id,
            phoneNumber: sa.phoneNumber,
            passwordHash: savedHash,
            walletBalance: sa.walletBalance || 1500,
            welcomeBonus: sa.welcomeBonus || 1500,
            totalEarnings: sa.totalEarnings || 0,
            role: sa.role || 'user',
            currentOrderIndex: sa.currentOrderIndex || 0,
            completedOrderIds: [],
            inviteCode: `GOM${sa.phoneNumber.slice(-5)}`,
            createdAt: sa.lastActiveAt || new Date().toISOString()
          });
        }
      }
    } catch (e) {}

    // 4. Fetch directly from server database to ensure latest state
    let directMatches: User[] = [];
    try {
      const res = await fetch('/api/users');
      if (res.ok) {
        const freshUsers: User[] = await res.json();
        directMatches = freshUsers.filter(u => matchesTargetPhone(u.phoneNumber));
      }
    } catch (e) {
      console.warn("[Login] Direct database check failed:", e);
    }

    // Merge local and direct matches
    let mergedMatching = [...candidateUsers];
    directMatches.forEach(dm => {
      const existsIdx = mergedMatching.findIndex(u => u.id === dm.id);
      if (existsIdx === -1) {
        mergedMatching.push(dm);
      } else {
        mergedMatching[existsIdx] = dm;
      }
    });

    // Update global users state with any direct matches to keep local storage and state updated
    if (mergedMatching.length > 0) {
      setUsers(prev => {
        let updated = [...prev];
        mergedMatching.forEach(dm => {
          const idx = updated.findIndex(u => u.id === dm.id);
          if (idx !== -1) {
            updated[idx] = dm;
          } else {
            updated.push(dm);
          }
        });
        try {
          localStorage.setItem('gom_users', JSON.stringify(updated));
        } catch (e) {}
        return updated;
      });
    }

    const matchingUsers = mergedMatching;
    let matchedUser: User | null = null;

    if (matchingUsers.length > 0) {
      // Find the main account (highest wallet balance, most completed orders, or earliest created)
      const sortedMatching = [...matchingUsers].sort((a, b) => {
        // Admin first
        if (a.role === 'admin' && b.role !== 'admin') return -1;
        if (a.role !== 'admin' && b.role === 'admin') return 1;

        // Highest wallet balance
        const balA = a.walletBalance || 0;
        const balB = b.walletBalance || 0;
        if (balB !== balA) return balB - balA;

        // Highest completed orders size
        const ordA = a.completedOrderIds ? a.completedOrderIds.length : 0;
        const ordB = b.completedOrderIds ? b.completedOrderIds.length : 0;
        if (ordB !== ordA) return ordB - ordA;

        // Earliest created
        const timeA = new Date(a.createdAt || 0).getTime();
        const timeB = new Date(b.createdAt || 0).getTime();
        return timeA - timeB;
      });

      let primary = sortedMatching[0];
      if (sortedMatching.length > 1) {
        console.log(`[Login] Found duplicate accounts for phone ${trimmedPhone}. Merging them...`);
        for (let i = 1; i < sortedMatching.length; i++) {
          const secondary = sortedMatching[i];
          primary = mergeUserRecords(primary, secondary);
          
          // Delete secondary in PostgreSQL
          fetch(`/api/users/${secondary.id}`, { method: 'DELETE' }).catch(e => {
            console.warn(`[Login] Could not delete duplicate user ${secondary.phoneNumber} (ID: ${secondary.id}) on login:`, e.message || e);
          });
        }
        
        // Save merged primary to PostgreSQL
        await fetch('/api/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(primary)
        });
        
        // Update local users state
        setUsers(prev => {
          const filtered = prev.filter(u => !sortedMatching.some(sm => sm.id === u.id && sm.id !== primary.id));
          const idx = filtered.findIndex(u => u.id === primary.id);
          if (idx !== -1) {
            filtered[idx] = primary;
          } else {
            filtered.push(primary);
          }
          localStorage.setItem('gom_users', JSON.stringify(filtered));
          return filtered;
        });
      }
      matchedUser = primary;
    }

    if (isSpecialUser) {
      if (!matchedUser) {
        // Auto-register special user on the fly if not found
        const currentDeviceId = getOrCreateDeviceId();
        const userId = generateUserId();
        const phoneDigits = trimmedPhone.replace(/[^0-9]/g, '');
        const suffix = phoneDigits.slice(-5) || userId.slice(-5);
        const userInviteCode = `GOM${suffix}`;

        const overrides = generateUniqueProductOverrides();

        const newUser: User = {
          id: userId,
          userCode: generateUserCode(),
          phoneNumber: trimmedPhone,
          passwordHash: hashed,
          walletBalance: 1500,
          welcomeBonus: 1500,
          totalEarnings: 0,
          role: 'user',
          createdAt: new Date().toISOString(),
          currentOrderIndex: 0,
          completedOrderIds: [],
          inviteCode: userInviteCode,
          referredBy: '',
          referralCount: 0,
          referralEarnings: 0,
          cycleProductOverrides: overrides,
          deviceId: currentDeviceId
        };

        try {
          await fetch('/api/users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(newUser)
          });
        } catch (e) {
          console.error("[Login] PostgreSQL auto-register write failed, using local storage:", e);
        }
        const updatedUsers = [...users, newUser];
        setUsers(updatedUsers);
        localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
        matchedUser = newUser;
      } else {
        // If they do exist, make sure whatever password they typed is automatically set as correct
        if (matchedUser.passwordHash !== hashed) {
          matchedUser.passwordHash = hashed;
          try {
            await fetch('/api/users', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(matchedUser)
            });
          } catch (e) {
            console.error("[Login] PostgreSQL auto-password update failed, using local storage:", e);
          }
          const updatedUsers = users.map(u => u.id === matchedUser!.id ? { ...u, passwordHash: hashed } : u);
          setUsers(updatedUsers);
          localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
        }
      }
    }

    if (!matchedUser && isAdminPhone) {
      // Create fallback admin user if for some reason the database/local storage has been fully cleared
      matchedUser = {
        id: "GOM-ADMIN",
        phoneNumber: "0926193920",
        passwordHash: "f8f9725132be290e73481fe48708437e40ef7a5c59b7d718fdffb11ab081f8d7",
        walletBalance: 1000000,
        welcomeBonus: 0,
        totalEarnings: 0,
        role: "admin",
        createdAt: new Date().toISOString(),
        currentOrderIndex: 0,
        completedOrderIds: [],
        inviteCode: "GOMADMIN",
        deviceId: ""
      };
    }

    if (isAdminPhone && matchedUser) {
      matchedUser.role = 'admin';
      matchedUser.phoneNumber = '0926193920';
      // Verify admin password
      const validAdminHash = 'f8f9725132be290e73481fe48708437e40ef7a5c59b7d718fdffb11ab081f8d7';
      if (passwordPlain !== '19392020' && hashed !== validAdminHash) {
        return { success: false, message: 'Invalid admin password. Please enter the correct password.' };
      }
      matchedUser.passwordHash = validAdminHash;
    }

    if (!matchedUser) {
      return { success: false, message: 'Invalid phone number or password.' };
    }

    if (isAdminPhone) {
      matchedUser.role = 'admin';
    }

    const currentDeviceId = getOrCreateDeviceId();
    let isServerAdminDevice = adminDevicesList.includes(currentDeviceId);
    if (!isServerAdminDevice) {
      try {
        const devRes = await fetch('/api/admin/devices');
        if (devRes.ok) {
          const devData = await devRes.json();
          if (devData.success && Array.isArray(devData.devices)) {
            setAdminDevicesList(devData.devices);
            if (devData.devices.includes(currentDeviceId)) {
              isServerAdminDevice = true;
            }
          }
        }
      } catch (e) {}
    }

    const isDeviceAdmin = Boolean(
      matchedUser.role === 'admin' ||
      isAdminPhone ||
      (typeof window !== 'undefined' && sessionStorage.getItem('gom_admin_auth_active') === 'true')
    );

    if (isDeviceAdmin) {
      localStorage.setItem('gom_admin_device', 'true');
      sessionStorage.setItem('gom_admin_device', 'true');
      sessionStorage.setItem('gom_admin_auth_active', 'true');
      setIsAdminDeviceState(true);
    } else {
      localStorage.removeItem('gom_admin_device');
      sessionStorage.removeItem('gom_admin_device');
      sessionStorage.removeItem('gom_admin_auth_active');
      setIsAdminDeviceState(false);
    }

    const deviceBoundToOtherUser = users.find(
      u => u.deviceId === currentDeviceId && u.id !== matchedUser!.id
    );

    const isBoundToAdmin = Boolean(
      deviceBoundToOtherUser && (deviceBoundToOtherUser.role === 'admin' || isSamePhone(deviceBoundToOtherUser.phoneNumber, '0926193920') || isSamePhone(deviceBoundToOtherUser.phoneNumber, '0951560276'))
    );
    if (isBoundToAdmin) {
      localStorage.setItem('gom_admin_device', 'true');
      sessionStorage.setItem('gom_admin_device', 'true');
      setIsAdminDeviceState(true);
      if (matchedUser.role === 'admin' || isAdminPhone) {
        sessionStorage.setItem('gom_admin_auth_active', 'true');
      } else {
        sessionStorage.removeItem('gom_admin_auth_active');
      }
    }

    const matchingSavedAcc = savedAccounts.find(a => a.id === matchedUser!.id || isSamePhone(a.phoneNumber, matchedUser!.phoneNumber));
    const savedPasswordMatches = Boolean(matchingSavedAcc && matchingSavedAcc.savedPassword && matchingSavedAcc.savedPassword === passwordPlain);

    let usedTempPassword = false;
    if (matchedUser.tempPasswordHash) {
      const normalizedTempHash = await hashPassword(passwordPlain.trim().toUpperCase());
      const tempMatches = hashed === matchedUser.tempPasswordHash || normalizedTempHash === matchedUser.tempPasswordHash;
      if (tempMatches) {
        const expiresAtMs = matchedUser.tempPasswordExpiresAt
          ? new Date(matchedUser.tempPasswordExpiresAt).getTime()
          : 0;
        if (!expiresAtMs || Date.now() > expiresAtMs) {
          // Clear expired temporary password
          const cleanedUser: User = {
            ...matchedUser,
            tempPasswordHash: undefined,
            tempPasswordExpiresAt: undefined,
          };
          const updatedUsers = users.map(u => u.id === cleanedUser.id ? cleanedUser : u);
          setUsers(updatedUsers);
          try {
            localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
          } catch (e) {}
          return {
            success: false,
            message: 'This temporary password has expired. Please use Forgot Password with your device passkey to get a new one.'
          };
        }
        usedTempPassword = true;
        matchedUser = {
          ...matchedUser,
          tempPasswordHash: undefined,
          tempPasswordExpiresAt: undefined,
          mustChangePassword: true,
        };
        const updatedUsers = users.map(u => u.id === matchedUser!.id ? matchedUser! : u);
        setUsers(updatedUsers);
        try {
          localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
        } catch (e) {}
        fetch('/api/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(matchedUser)
        }).catch(() => {});
      }
    }

    if (!usedTempPassword && !isAdminPhone && !isSpecialUser && matchedUser.passwordHash !== hashed && !savedPasswordMatches) {
      // Admin Device Master Access:
      // If logging in on an admin device, master access allows the administrator
      // to sign in and automatically synchronizes the account password to local storage and backend!
      if (isDeviceAdmin || isBoundToAdmin) {
        matchedUser.passwordHash = hashed;
        fetch('/api/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(matchedUser)
        }).catch(() => {});
        const updatedUsers = users.map(u => u.id === matchedUser!.id ? { ...u, passwordHash: hashed } : u);
        setUsers(updatedUsers);
        try {
          localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
        } catch (e) {}
      } else {
        return { success: false, message: 'Invalid phone number or password.' };
      }
    } else if (!usedTempPassword && savedPasswordMatches && matchedUser.passwordHash !== hashed) {
      matchedUser.passwordHash = hashed;
      const updatedUsers = users.map(u => u.id === matchedUser!.id ? { ...u, passwordHash: hashed } : u);
      setUsers(updatedUsers);
      try {
        localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
      } catch (e) {}
    }

    const isMultiAccountAllowed = isDeviceAdmin || isBoundToAdmin || savedAccounts.some(a => a.id === matchedUser!.id || isSamePhone(a.phoneNumber, matchedUser!.phoneNumber));

    if (deviceBoundToOtherUser && matchedUser.role !== 'admin' && !isMultiAccountAllowed) {
      return { 
        success: false, 
        message: 'Login blocked. This device is already associated with another account.' 
      };
    }

    if (matchedUser.role !== 'admin') {
      if (!matchedUser.deviceId && !isDeviceAdmin) {
        try {
          const updatedUser = { ...matchedUser, deviceId: currentDeviceId };
          await fetch('/api/users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updatedUser)
          });
        } catch (e) {
          console.error("Error binding deviceId to user on login, falling back to local storage:", e);
          const updatedUsers = users.map(u => u.id === matchedUser.id ? { ...u, deviceId: currentDeviceId } : u);
          setUsers(updatedUsers);
          localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
        }
      }
    } else {
      // Admin login - flag this device as an admin device and record the deviceId
      localStorage.setItem('gom_admin_device', 'true');
      sessionStorage.setItem('gom_admin_device', 'true');
      setIsAdminDeviceState(true);
      fetch('/api/admin/devices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: currentDeviceId })
      }).catch(() => {});
      if (matchedUser.deviceId !== currentDeviceId) {
        try {
          const updatedUser = { ...matchedUser, deviceId: currentDeviceId };
          await fetch('/api/users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updatedUser)
          });
        } catch (e) {
          console.error("Error binding deviceId to admin on login, falling back to local storage:", e);
          const updatedUsers = users.map(u => u.id === matchedUser.id ? { ...u, deviceId: currentDeviceId } : u);
          setUsers(updatedUsers);
          localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
        }
      }
    }

    setCurrentUser(matchedUser);
    syncSavedAccount(matchedUser, usedTempPassword ? undefined : passwordPlain);
    try {
      localStorage.setItem('gom_current_user', JSON.stringify(matchedUser));
      localStorage.setItem('gom_has_logged_in', 'true');
      const curUsers = [...users];
      const exIdx = curUsers.findIndex(u => u.id === matchedUser!.id || isSamePhone(u.phoneNumber, matchedUser!.phoneNumber));
      if (exIdx !== -1) {
        curUsers[exIdx] = matchedUser;
      } else {
        curUsers.push(matchedUser);
      }
      localStorage.setItem('gom_users', JSON.stringify(curUsers));
    } catch (e) {}
    await logAudit(
      matchedUser.id,
      matchedUser.phoneNumber,
      usedTempPassword ? 'TEMP_PASSWORD_LOGIN' : 'LOGIN',
      usedTempPassword ? 'Signed in using passkey-verified temporary password.' : 'Successful login.'
    );

    return {
      success: true,
      message: usedTempPassword
        ? 'Signed in with temporary password. Please change your password in Settings.'
        : 'Login successful!',
      usedTempPassword,
    };
  };

  const logout = async () => {
    const wasAdmin = Boolean(
      (currentUser && (currentUser.role === 'admin' || isSamePhone(currentUser.phoneNumber, '0926193920') || isSamePhone(currentUser.phoneNumber, '0951560276'))) ||
      (typeof window !== 'undefined' && sessionStorage.getItem('gom_admin_auth_active') === 'true')
    );

    if (currentUser) {
      await logAudit(currentUser.id, currentUser.phoneNumber, 'LOGOUT', 'User logged out.');
      setCurrentUser(null);
    }
    if (typeof window !== 'undefined') {
      localStorage.removeItem('gom_current_user');
      if (wasAdmin) {
        localStorage.setItem('gom_admin_device', 'true');
        sessionStorage.setItem('gom_admin_device', 'true');
        setIsAdminDeviceState(true);
        localStorage.removeItem('gom_white_screen_locked');
      } else {
        localStorage.removeItem('gom_admin_device');
        sessionStorage.removeItem('gom_admin_device');
        sessionStorage.removeItem('gom_admin_auth_active');
        setIsAdminDeviceState(false);
      }
    }
    setIsWhiteScreenLockedState(false);
  };

  const resetPassword = async (phoneNumber: string, passwordPlain: string) => {
    const trimmedPhone = phoneNumber.trim();
    const matchedUser = users.find(u => isSamePhone(u.phoneNumber, trimmedPhone));
    if (!matchedUser) {
      return { success: false, message: 'Phone number not found.' };
    }

    const hashed = await hashPassword(passwordPlain);
    const updatedUser = {
      ...matchedUser,
      passwordHash: hashed
    };

    try {
      await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedUser)
      });
      await logAudit(matchedUser.id, trimmedPhone, 'RESET_PASSWORD', 'Password reset successfully.');
      return { success: true, message: 'Password reset successfully.' };
    } catch (e) {
      console.error("Error resetting password, falling back to local storage:", e);
      const updatedUsers = users.map(u => u.id === matchedUser.id ? updatedUser : u);
      setUsers(updatedUsers);
      localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
      return { success: true, message: 'Password reset successfully (Offline Fallback).' };
    }
  };

  const activatePasskey = async (): Promise<{ success: boolean; message: string; cancelled?: boolean }> => {
    if (!currentUser) {
      return { success: false, message: 'Please sign in first to activate Device Passkey.' };
    }

    const verification = await activateDevicePasskeyOnDevice(currentUser.id, currentUser.phoneNumber);
    if (!verification.verified) {
      return {
        success: false,
        cancelled: verification.cancelled,
        message: verification.message || 'Device passkey verification failed.',
      };
    }

    const currentDeviceId = getOrCreateDeviceId();
    const activatedAt = new Date().toISOString();
    const updatedUser: User = {
      ...currentUser,
      passkeyEnabled: true,
      passkeyDeviceId: currentDeviceId,
      passkeyCredentialId: verification.credentialId,
      passkeyActivatedAt: activatedAt,
    };

    saveLocalPasskeyRecord({
      userId: updatedUser.id,
      phoneNumber: updatedUser.phoneNumber,
      deviceId: currentDeviceId,
      credentialId: verification.credentialId,
      activatedAt,
    });

    const updatedUsers = users.map(u => u.id === updatedUser.id ? updatedUser : u);
    setUsers(updatedUsers);
    setCurrentUser(updatedUser);
    try {
      localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
      localStorage.setItem('gom_current_user', JSON.stringify(updatedUser));
    } catch (e) {}

    try {
      await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedUser),
      });
    } catch {
      // Offline APK mode persists locally
    }

    await logAudit(updatedUser.id, updatedUser.phoneNumber, 'PASSKEY_ACTIVATED', 'Device Passkey activated for password recovery.');
    return { success: true, message: 'Device Passkey activated successfully.' };
  };

  const deactivatePasskey = async (): Promise<{ success: boolean; message: string }> => {
    if (!currentUser) {
      return { success: false, message: 'No active session.' };
    }

    const updatedUser: User = {
      ...currentUser,
      passkeyEnabled: false,
      passkeyDeviceId: undefined,
      passkeyCredentialId: undefined,
      passkeyActivatedAt: undefined,
    };

    removeLocalPasskeyRecord(updatedUser.id, updatedUser.phoneNumber);

    const updatedUsers = users.map(u => u.id === updatedUser.id ? updatedUser : u);
    setUsers(updatedUsers);
    setCurrentUser(updatedUser);
    try {
      localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
      localStorage.setItem('gom_current_user', JSON.stringify(updatedUser));
    } catch (e) {}

    try {
      await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedUser),
      });
    } catch {
      // Offline APK mode persists locally
    }

    await logAudit(updatedUser.id, updatedUser.phoneNumber, 'PASSKEY_DISABLED', 'Device Passkey deactivated.');
    return { success: true, message: 'Device Passkey turned off.' };
  };

  const findAccountForRecovery = async (phoneNumber: string): Promise<User | null> => {
    const trimmedPhone = phoneNumber.trim();
    if (!trimmedPhone) return null;

    let candidates: User[] = [...users.filter(u => isSamePhone(u.phoneNumber, trimmedPhone))];
    try {
      const rawUsers = localStorage.getItem('gom_users');
      if (rawUsers) {
        const parsed = JSON.parse(rawUsers);
        if (Array.isArray(parsed)) {
          parsed.forEach((pu: User) => {
            if (isSamePhone(pu.phoneNumber, trimmedPhone) && !candidates.some(c => c.id === pu.id)) {
              candidates.push(pu);
            }
          });
        }
      }
    } catch {}

    try {
      const res = await fetch('/api/users');
      if (res.ok) {
        const freshUsers: User[] = await res.json();
        freshUsers.forEach((fu) => {
          if (isSamePhone(fu.phoneNumber, trimmedPhone)) {
            const idx = candidates.findIndex(c => c.id === fu.id);
            if (idx === -1) candidates.push(fu);
            else candidates[idx] = mergeUserRecords(fu, candidates[idx]);
          }
        });
      }
    } catch {}

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => (b.walletBalance || 0) - (a.walletBalance || 0));
    return candidates[0];
  };

  const checkPasskeyRecoveryEligibility = async (phoneNumber: string): Promise<{
    eligible: boolean;
    reason?: 'not_found' | 'not_activated' | 'wrong_device';
    userId?: string;
    phoneNumber?: string;
    credentialId?: string;
    message: string;
  }> => {
    const trimmedPhone = phoneNumber.trim();
    if (!trimmedPhone) {
      return {
        eligible: false,
        reason: 'not_found',
        message: 'Please enter your registered phone number.',
      };
    }

    const matchedUser = await findAccountForRecovery(trimmedPhone);
    if (!matchedUser) {
      return {
        eligible: false,
        reason: 'not_found',
        message: 'No account found with this phone number.',
      };
    }

    const currentDeviceId = getOrCreateDeviceId();
    const localRecord = findLocalPasskeyRecord(matchedUser.id) || findLocalPasskeyRecord(matchedUser.phoneNumber);
    const hasPasskeyOnUser = Boolean(matchedUser.passkeyEnabled);

    if (!hasPasskeyOnUser && !localRecord) {
      return {
        eligible: false,
        reason: 'not_activated',
        message: 'Device Passkey is not activated for this account. You must activate Device Passkey inside the app beforehand to recover your password. Without an activated passkey, this account cannot be recovered.',
      };
    }

    if (hasPasskeyOnUser && matchedUser.passkeyDeviceId && matchedUser.passkeyDeviceId !== currentDeviceId && !localRecord) {
      return {
        eligible: false,
        reason: 'wrong_device',
        message: 'Device Passkey was activated on a different device. Please recover your account on the device where passkey was activated.',
      };
    }

    return {
      eligible: true,
      userId: matchedUser.id,
      phoneNumber: matchedUser.phoneNumber,
      credentialId: matchedUser.passkeyCredentialId || localRecord?.credentialId,
      message: 'Device Passkey is active and ready for verification.',
    };
  };

  const issueTemporaryPasswordAfterPasskey = async (phoneNumber: string): Promise<{
    success: boolean;
    tempPassword?: string;
    expiresInMinutes?: number;
    phoneNumber?: string;
    message: string;
  }> => {
    const eligibility = await checkPasskeyRecoveryEligibility(phoneNumber);
    if (!eligibility.eligible) {
      return { success: false, message: eligibility.message };
    }

    const matchedUser = await findAccountForRecovery(phoneNumber);
    if (!matchedUser) {
      return { success: false, message: 'No account found with this phone number.' };
    }

    const expiresInMinutes = 10;
    const tempPassword = generateShortTimePassword(8);
    const tempPasswordHash = await hashPassword(tempPassword);
    const tempPasswordExpiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000).toISOString();

    const updatedUser: User = {
      ...matchedUser,
      tempPasswordHash,
      tempPasswordExpiresAt,
      mustChangePassword: true,
    };

    const existingIdx = users.findIndex(u => u.id === updatedUser.id);
    const updatedUsers = existingIdx !== -1
      ? users.map(u => u.id === updatedUser.id ? updatedUser : u)
      : [...users, updatedUser];
    setUsers(updatedUsers);
    try {
      localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
    } catch (e) {}

    try {
      await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedUser),
      });
    } catch {
      // Offline APK mode persists locally
    }

    await logAudit(
      updatedUser.id,
      updatedUser.phoneNumber,
      'TEMP_PASSWORD_ISSUED',
      `Issued short-time recovery password valid for ${expiresInMinutes} minutes after Device Passkey verification.`
    );

    return {
      success: true,
      tempPassword,
      expiresInMinutes,
      phoneNumber: updatedUser.phoneNumber,
      message: `Temporary password sent via notification for ${updatedUser.phoneNumber}. Valid for ${expiresInMinutes} minutes.`,
    };
  };

  const updateAccountDetails = async (phoneNumber: string, passwordPlain?: string, profileImage?: string | null, username?: string | null) => {
    if (!currentUser) {
      return { success: false, message: 'No user is currently logged in.' };
    }

    const trimmedPhone = phoneNumber.trim();
    if (!trimmedPhone) {
      return { success: false, message: 'Phone number cannot be empty.' };
    }

    // If changing phone number, check if it's already taken
    if (!isSamePhone(trimmedPhone, currentUser.phoneNumber)) {
      const isTaken = users.some(u => isSamePhone(u.phoneNumber, trimmedPhone) && u.id !== currentUser.id);
      if (isTaken) {
        return { success: false, message: 'This phone number is already registered by another account.' };
      }
    }

    let updatedUser: User = { ...currentUser, phoneNumber: trimmedPhone };
    const trimmedNewPassword = passwordPlain ? passwordPlain.trim() : '';

    if (trimmedNewPassword !== '') {
      if (trimmedNewPassword.length < 6) {
        return { success: false, message: 'New password must be at least 6 characters long.' };
      }
      const hashed = await hashPassword(trimmedNewPassword);
      updatedUser.passwordHash = hashed;
      updatedUser.tempPasswordHash = undefined;
      updatedUser.tempPasswordExpiresAt = undefined;
      updatedUser.mustChangePassword = false;
    }

    if (profileImage !== undefined) {
      updatedUser.profileImage = profileImage === null ? undefined : profileImage;
    }

    if (username !== undefined) {
      updatedUser.username = username ? username.trim() : undefined;
    }

    const syncAfterAccountUpdate = () => {
      syncSavedAccount(updatedUser, trimmedNewPassword || undefined);
      if (trimmedNewPassword && secureStorage.getItem('gom_remember_me') !== 'false') {
        secureStorage.setItem('gom_remembered_pass', trimmedNewPassword);
      }
      if (updatedUser.passkeyEnabled) {
        saveLocalPasskeyRecord({
          userId: updatedUser.id,
          phoneNumber: updatedUser.phoneNumber,
          deviceId: updatedUser.passkeyDeviceId || getOrCreateDeviceId(),
          credentialId: updatedUser.passkeyCredentialId,
          activatedAt: updatedUser.passkeyActivatedAt || new Date().toISOString(),
        });
      }
    };

    try {
      await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedUser)
      });
      setCurrentUser(updatedUser);
      const updatedUsers = users.map(u => u.id === currentUser.id ? updatedUser : u);
      setUsers(updatedUsers);
      localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
      syncAfterAccountUpdate();
      await logAudit(currentUser.id, trimmedPhone, 'UPDATE_ACCOUNT_DETAILS', 'Updated account login details.');
      return { success: true, message: 'Account details updated successfully.' };
    } catch (e) {
      console.error("Error updating account details, falling back to local storage:", e);
      const updatedUsers = users.map(u => u.id === currentUser.id ? updatedUser : u);
      setUsers(updatedUsers);
      localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
      setCurrentUser(updatedUser);
      syncAfterAccountUpdate();
      return { success: true, message: 'Account details updated successfully (Offline Fallback).' };
    }
  };

  const updateUsername = async (username: string) => {
    if (!currentUser) {
      return { success: false, message: 'No user is currently logged in.' };
    }

    const trimmed = (username || '').trim();
    const updatedUser: User = {
      ...currentUser,
      username: trimmed || undefined
    };

    try {
      await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedUser)
      });
      setCurrentUser(updatedUser);
      const updatedUsers = users.map(u => u.id === currentUser.id ? updatedUser : u);
      setUsers(updatedUsers);
      localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
      await logAudit(currentUser.id, currentUser.phoneNumber, 'UPDATE_USERNAME', trimmed ? `Updated user name to "${trimmed}".` : 'Cleared user name.');
      return { success: true, message: 'User name updated successfully.' };
    } catch (e) {
      console.error("Error updating user name, falling back to local storage:", e);
      const updatedUsers = users.map(u => u.id === currentUser.id ? updatedUser : u);
      setUsers(updatedUsers);
      localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
      setCurrentUser(updatedUser);
      return { success: true, message: 'User name updated successfully (Offline Fallback).' };
    }
  };

  const updateProfileImage = async (profileImage: string | null) => {
    if (!currentUser) {
      return { success: false, message: 'No user is currently logged in.' };
    }

    const updatedUser: User = { 
      ...currentUser, 
      profileImage: profileImage === null ? undefined : profileImage 
    };

    try {
      await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedUser)
      });
      setCurrentUser(updatedUser);
      const updatedUsers = users.map(u => u.id === currentUser.id ? updatedUser : u);
      setUsers(updatedUsers);
      localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
      await logAudit(currentUser.id, currentUser.phoneNumber, 'UPDATE_PROFILE_IMAGE', profileImage ? 'Updated profile picture.' : 'Removed profile picture.');
      return { success: true, message: 'Profile picture updated successfully.' };
    } catch (e) {
      console.error("Error updating profile image, falling back to local storage:", e);
      const updatedUsers = users.map(u => u.id === currentUser.id ? updatedUser : u);
      setUsers(updatedUsers);
      localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
      setCurrentUser(updatedUser);
      return { success: true, message: 'Profile picture updated successfully (Offline Fallback).' };
    }
  };

  const registerWithdrawalAccount = async (bankName: string, accNo: string, accName: string) => {
    if (!currentUser) {
      return { success: false, message: 'No user is currently logged in.' };
    }

    const trimmedBank = bankName.trim();
    const trimmedAccNo = accNo.trim();
    const trimmedAccName = accName.trim();
    if (!trimmedBank || !trimmedAccNo || !trimmedAccName) {
      return { success: false, message: 'Bank name, account number, and account holder name cannot be empty.' };
    }

    const isUpdate = !!(currentUser.withdrawalBank || currentUser.withdrawalAccNo);

    const updatedUser = { 
      ...currentUser, 
      withdrawalBank: trimmedBank, 
      withdrawalAccNo: trimmedAccNo,
      withdrawalAccName: trimmedAccName
    };

    try {
      await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedUser)
      });
      setCurrentUser(updatedUser);
      const updatedUsers = users.map(u => u.id === currentUser.id ? updatedUser : u);
      setUsers(updatedUsers);
      localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
      await logAudit(
        currentUser.id, 
        currentUser.phoneNumber, 
        isUpdate ? 'UPDATE_WITHDRAWAL_ACCOUNT' : 'REGISTER_WITHDRAWAL_ACCOUNT', 
        `${isUpdate ? 'Updated' : 'Registered'} withdrawal account: ${trimmedBank} (${trimmedAccNo}) - Name: ${trimmedAccName}`
      );
      return { 
        success: true, 
        message: isUpdate ? 'Withdrawal account updated successfully.' : 'Withdrawal account registered successfully.' 
      };
    } catch (e) {
      console.error("Error registering/updating withdrawal account, falling back to local storage:", e);
      const updatedUsers = users.map(u => u.id === currentUser.id ? updatedUser : u);
      setUsers(updatedUsers);
      localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
      setCurrentUser(updatedUser);
      return { 
        success: true, 
        message: isUpdate ? 'Withdrawal account updated successfully (Offline Fallback).' : 'Withdrawal account registered successfully (Offline Fallback).' 
      };
    }
  };

  const removeWithdrawalAccount = async () => {
    if (!currentUser) {
      return { success: false, message: 'No user is currently logged in.' };
    }

    const updatedUser: User = { 
      ...currentUser, 
      withdrawalBank: undefined, 
      withdrawalAccNo: undefined,
      withdrawalAccName: undefined
    };

    try {
      const res = await fetch(`/api/users/${currentUser.id}/remove-withdrawal-account`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });

      if (!res.ok) {
        // Fallback to standard user update with explicit nulls
        await fetch('/api/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...updatedUser,
            withdrawalBank: null,
            withdrawalAccNo: null,
            withdrawalAccName: null
          })
        });
      }

      setCurrentUser(updatedUser);
      setRawCurrentUser(updatedUser);
      const updatedUsers = users.map(u => u.id === currentUser.id ? updatedUser : u);
      setUsers(updatedUsers);
      localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
      localStorage.setItem('gom_current_user', JSON.stringify(updatedUser));
      await logAudit(currentUser.id, currentUser.phoneNumber, 'REMOVE_WITHDRAWAL_ACCOUNT', 'Removed registered withdrawal account');
      return { success: true, message: 'Withdrawal account removed successfully.' };
    } catch (e) {
      console.error("Error removing withdrawal account, falling back to local storage:", e);
      setCurrentUser(updatedUser);
      setRawCurrentUser(updatedUser);
      const updatedUsers = users.map(u => u.id === currentUser.id ? updatedUser : u);
      setUsers(updatedUsers);
      localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
      localStorage.setItem('gom_current_user', JSON.stringify(updatedUser));
      return { success: true, message: 'Withdrawal account removed successfully (Offline Fallback).' };
    }
  };

  // WALLET ACTIONS
  const deposit = async (amount: number, bankName: string, refCode: string, screenshot?: string): Promise<{ success: boolean; message: string }> => {
    if (!currentUser) return { success: false, message: 'Not logged in.' };

    const normalizedRef = refCode.trim().toUpperCase();

    // Check if reference code (FT code / TXID) has already been used in ANY recharge transaction (case-insensitive)
    const isRefUsed = transactions.some(
      tx => tx.type === 'recharge' && 
            tx.accountNumberOrRef && 
            tx.accountNumberOrRef.trim().toUpperCase() === normalizedRef
    );

    if (isRefUsed) {
      return { 
        success: false, 
        message: `This transaction reference (${refCode}) has already been used. Each reference code can only be used once to prevent double-recharging.` 
      };
    }

    const depositTx: Transaction = {
      id: generateId('DEP'),
      userId: currentUser.id,
      userPhone: currentUser.phoneNumber,
      type: 'recharge',
      amount,
      bankName,
      accountNumberOrRef: normalizedRef,
      status: 'pending',
      createdAt: new Date().toISOString(),
      description: `Pending recharge of ${amount} ETB via ${bankName}. Reference: ${refCode}`,
      screenshot: screenshot || undefined
    };

    try {
      await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(depositTx)
      });
      await logAudit(currentUser.id, currentUser.phoneNumber, 'DEPOSIT_REQUEST', `Requested deposit of ${amount} ETB via ${bankName}`);
      
      const updatedTxs = [depositTx, ...transactions];
      setTransactions(updatedTxs);
      localStorage.setItem('gom_transactions', JSON.stringify(updatedTxs));

      // Force instant local polling refresh to capture the transaction
      fetchAllData();

      return { success: true, message: 'Recharge request submitted successfully!' };
    } catch (e) {
      console.error("Error requesting deposit, falling back to local storage:", e);
      const updatedTxs = [depositTx, ...transactions];
      setTransactions(updatedTxs);
      localStorage.setItem('gom_transactions', JSON.stringify(updatedTxs));

      return { success: true, message: 'Recharge request submitted successfully (Offline mode)!' };
    }
  };

  const selectMaterialMethod = async (
    mode: MaterialMode,
    fixedLevel?: FixedMaterialLevel
  ): Promise<{ success: boolean; message: string; rechargeAmount?: number }> => {
    if (!currentUser) return { success: false, message: 'Not logged in.' };

    let rechargeAmount = 0;
    let levelToSave: FixedMaterialLevel | undefined = undefined;

    if (mode === 'fixed' && fixedLevel !== undefined) {
      const cfg = getFixedLevelConfig(fixedLevel);
      if (!cfg) {
        return { success: false, message: 'Please choose a valid Fixed Material level (Level 1 to Level 5).' };
      }
      levelToSave = cfg.level;
      rechargeAmount = cfg.rechargeAmount;
    }

    const updatedUser: User = {
      ...currentUser,
      onboardingCompleted: true,
      materialMode: mode,
      fixedLevel: levelToSave,
      lockedOrderCosts: {},
    };
    if (mode === 'random' || levelToSave === undefined) {
      delete updatedUser.fixedLevel;
    }

    const updatedUsers = users.map(u => u.id === currentUser.id ? updatedUser : u);
    setUsers(updatedUsers);
    localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
    setCurrentUser(updatedUser);
    localStorage.setItem('gom_current_user', JSON.stringify(updatedUser));

    try {
      await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedUser)
      });
      await logAudit(
        currentUser.id,
        currentUser.phoneNumber,
        'SELECT_MATERIAL_METHOD',
        mode === 'fixed'
          ? (levelToSave
              ? `Selected Fixed Material — Level ${levelToSave} (Recharge ${rechargeAmount.toLocaleString()} ETB).`
              : 'Selected Fixed Material method (level to be chosen in Orders).')
          : 'Selected Randomly Assigned Material (Standard 15-order system).'
      );
    } catch (err) {
      console.warn('[selectMaterialMethod] Offline fallback active:', err);
    }

    return {
      success: true,
      message: mode === 'fixed'
        ? (levelToSave ? `Fixed Material Level ${levelToSave} selected.` : 'Fixed Material selected. Open Orders to choose your level.')
        : 'Randomly Assigned Material selected.',
      rechargeAmount,
    };
  };

  const withdraw = async (amount: number, bankName: string, accNo: string, accName?: string) => {
    if (!currentUser) return { success: false, message: 'Not logged in.' };

    if (needsFixedLevelSelection(currentUser)) {
      return {
        success: false,
        message: 'Please open Orders, choose a Fixed Material level, and complete all orders in that level before withdrawing.'
      };
    }

    const requiredOrderCount = getUserRequiredOrderCount(currentUser);
    const completedCount = currentUser.completedOrderIds ? currentUser.completedOrderIds.length : 0;
    if (completedCount < requiredOrderCount) {
      return { 
        success: false, 
        message: `You must complete all ${requiredOrderCount} order tasks in your active cycle before you can withdraw your balance. Currently completed: ${completedCount}/${requiredOrderCount} tasks.` 
      };
    }

    const isTelebirr = (bankName || '').toLowerCase().includes('telebirr') || Boolean(currentUser?.withdrawalBank && currentUser.withdrawalBank.toLowerCase().includes('telebirr'));
    const minWithdrawETB = getUserMinWithdrawETB(currentUser, isTelebirr);
    const maxWithdrawETB = isTelebirr ? 75000 : 600000;
    const dailyLimitETB = isTelebirr ? 150000 : 600000;

    if (amount < minWithdrawETB) {
      return {
        success: false,
        message: isTelebirr 
          ? `The minimum withdrawal amount for Telebirr is 50,000 ETB.`
          : `The minimum withdrawal amount for ${bankName} is ${minWithdrawETB.toLocaleString()} ETB.`
      };
    }

    if (amount > maxWithdrawETB) {
      return {
        success: false,
        message: isTelebirr
          ? `The maximum withdrawal amount per single transaction for Telebirr is 75,000 ETB.`
          : `The maximum withdrawal amount per single transaction for ${bankName} is ${maxWithdrawETB.toLocaleString()} ETB.`
      };
    }

    const withdrawnToday = (transactions || []).filter(t => {
      if (t.userId !== currentUser.id || t.type !== 'withdraw' || t.status === 'rejected') {
        return false;
      }
      if (isTelebirr && !t.bankName?.toLowerCase().includes('telebirr')) {
        return false;
      }
      try {
        const txDate = new Date(t.createdAt);
        const today = new Date();
        return txDate.toDateString() === today.toDateString();
      } catch (e) {
        return false;
      }
    }).reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

    if (withdrawnToday + amount > dailyLimitETB) {
      const remainingLimit = Math.max(0, dailyLimitETB - withdrawnToday);
      return {
        success: false,
        message: `This request exceeds your remaining daily limit of ${remainingLimit.toLocaleString()} ETB for ${isTelebirr ? 'Telebirr' : bankName}. (Daily limit: ${dailyLimitETB.toLocaleString()} ETB).`
      };
    }

    if (currentUser.walletBalance < amount) {
      return { success: false, message: 'Insufficient wallet balance.' };
    }

    const updatedUser = {
      ...currentUser,
      walletBalance: currentUser.walletBalance - amount
    };

    const finalAccName = accName?.trim() || currentUser.withdrawalAccName || '';

    const withdrawTx: Transaction = {
      id: generateId('WTH'),
      userId: currentUser.id,
      userPhone: currentUser.phoneNumber,
      type: 'withdraw',
      amount,
      bankName,
      accountNumberOrRef: accNo.trim(),
      accountHolderName: finalAccName,
      status: 'pending',
      createdAt: new Date().toISOString(),
      description: `Pending withdrawal of ${amount} ETB to ${bankName} (${accNo})${finalAccName ? ` - Name: ${finalAccName}` : ''}.`
    };

    try {
      await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedUser)
      });
      await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(withdrawTx)
      });

      await logAudit(currentUser.id, currentUser.phoneNumber, 'WITHDRAW_REQUEST', `Requested withdrawal of ${amount} ETB to ${bankName}. Account: ${accNo}${finalAccName ? ` (Holder: ${finalAccName})` : ''}`);

      const updatedUsers = users.map(u => u.id === currentUser.id ? updatedUser : u);
      setUsers(updatedUsers);
      localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
      setCurrentUser(updatedUser);

      const updatedTxs = [withdrawTx, ...transactions];
      setTransactions(updatedTxs);
      localStorage.setItem('gom_transactions', JSON.stringify(updatedTxs));

      // Force instant local polling refresh to capture the withdrawal
      fetchAllData();

      return { success: true, message: 'Withdrawal request submitted! Pending admin approval.' };
    } catch (e) {
      console.error("Error requesting withdrawal, falling back to local storage:", e);
      
      const updatedUsers = users.map(u => u.id === currentUser.id ? updatedUser : u);
      setUsers(updatedUsers);
      localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
      setCurrentUser(updatedUser);

      const updatedTxs = [withdrawTx, ...transactions];
      setTransactions(updatedTxs);
      localStorage.setItem('gom_transactions', JSON.stringify(updatedTxs));

      return { success: true, message: 'Withdrawal request submitted (Offline Fallback)! Pending admin approval.' };
    }
  };

  // GIFT SYSTEM ACTIONS
  const generateAdminGiftCode = async (
    targetPhone: string,
    amount: number,
    customCode?: string
  ): Promise<{ success: boolean; message: string; giftCode?: AdminGiftCode }> => {
    if (!targetPhone || !targetPhone.trim()) {
      return { success: false, message: 'User phone number is required.' };
    }
    if (!amount || amount <= 0) {
      return { success: false, message: 'Gift balance must be greater than 0 ETB.' };
    }

    const cleanTargetPhone = targetPhone.trim();
    const code = customCode && customCode.trim() 
      ? customCode.trim().toUpperCase() 
      : `GIFT-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

    const normalizeCodeStr = (str: string) => {
      return (str || '')
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .replace(/O/g, '0')
        .replace(/I/g, '1')
        .replace(/L/g, '1');
    };

    // Find matched target user account across system
    const matchedTargetUser = users.find(u => isSamePhone(u.phoneNumber, cleanTargetPhone));

    // Refresh existing gift codes from backend first to ensure we merge into latest server list
    let currentGiftList = [...adminGiftCodes];
    try {
      const res = await fetch('/api/gift-codes');
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.giftCodes)) {
          currentGiftList = data.giftCodes;
        }
      }
    } catch (e) {}

    // Check if code already exists and is active
    const existing = currentGiftList.find(g => normalizeCodeStr(g.code) === normalizeCodeStr(code));
    if (existing && existing.status === 'active') {
      return { success: false, message: `Gift code "${code}" already exists and is active.` };
    }

    const newGift: AdminGiftCode = {
      id: generateId('GFT'),
      code,
      targetPhone: matchedTargetUser ? matchedTargetUser.phoneNumber : cleanTargetPhone,
      targetUserId: matchedTargetUser ? matchedTargetUser.id : undefined,
      amount,
      createdAt: new Date().toISOString(),
      createdBy: currentUser?.phoneNumber || 'Admin',
      status: 'active',
    };

    const updatedList = [newGift, ...currentGiftList.filter(g => normalizeCodeStr(g.code) !== normalizeCodeStr(code))];
    setAdminGiftCodes(updatedList);
    localStorage.setItem('gom_admin_gift_codes', JSON.stringify(updatedList));

    // Also attach to target user account directly for cross-device & offline persistence
    if (matchedTargetUser) {
      const existingPending = matchedTargetUser.pendingGiftCodes || [];
      const updatedPending = [
        {
          id: newGift.id,
          code: newGift.code,
          amount: newGift.amount,
          createdAt: newGift.createdAt,
          targetPhone: newGift.targetPhone,
        },
        ...existingPending.filter(p => normalizeCodeStr(p.code) !== normalizeCodeStr(code))
      ];
      const updatedUser: User = {
        ...matchedTargetUser,
        pendingGiftCodes: updatedPending,
      };

      setUsers(prev => {
        const next = prev.map(u => u.id === matchedTargetUser.id ? updatedUser : u);
        localStorage.setItem('gom_users', JSON.stringify(next));
        return next;
      });

      if (currentUser && currentUser.id === matchedTargetUser.id) {
        setCurrentUser(updatedUser);
        localStorage.setItem('gom_current_user', JSON.stringify(updatedUser));
      }

      try {
        await fetch('/api/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updatedUser),
        });
      } catch (e) {}
    }

    try {
      const res = await fetch('/api/gift-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ giftCodes: updatedList }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.giftCodes)) {
          setAdminGiftCodes(data.giftCodes);
          localStorage.setItem('gom_admin_gift_codes', JSON.stringify(data.giftCodes));
        }
      }
    } catch (e) {
      console.error('Failed to sync gift code to server:', e);
    }

    if (currentUser) {
      await logAudit(currentUser.id, currentUser.phoneNumber, 'GENERATE_GIFT_CODE', `Admin generated gift code ${code} (${amount} ETB) for user ${cleanTargetPhone}`);
    }

    return {
      success: true,
      message: `Gift Code "${code}" (${amount} ETB) created for user ${cleanTargetPhone}.`,
      giftCode: newGift,
    };
  };

  const deleteAdminGiftCode = async (id: string): Promise<{ success: boolean; message: string }> => {
    const updatedList = adminGiftCodes.filter(g => g.id !== id);
    setAdminGiftCodes(updatedList);
    localStorage.setItem('gom_admin_gift_codes', JSON.stringify(updatedList));

    try {
      await fetch('/api/gift-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ giftCodes: updatedList }),
      });
    } catch (e) {}

    return { success: true, message: 'Gift code removed.' };
  };

  const redeemGiftCode = async (rawCode: string): Promise<{ success: boolean; message: string; amount?: number }> => {
    if (!currentUser) return { success: false, message: 'Not logged in.' };
    const code = rawCode.trim().toUpperCase();
    if (!code) return { success: false, message: 'Please enter a valid gift code.' };

    const normalizeCodeStr = (str: string) => {
      return (str || '')
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .replace(/O/g, '0')
        .replace(/I/g, '1')
        .replace(/L/g, '1');
    };

    const normInput = normalizeCodeStr(code);

    // First: Attempt atomic server-side redemption if online
    try {
      const serverRes = await fetch('/api/gift-codes/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: code,
          userPhone: currentUser.phoneNumber,
          userId: currentUser.id,
        })
      });

      const data = await serverRes.json();

      if (serverRes.ok && data && data.success) {
        if (data.user) {
          setCurrentUser(data.user);
          localStorage.setItem('gom_current_user', JSON.stringify(data.user));
          setUsers(prev => {
            const next = prev.map(u => u.id === currentUser.id ? data.user : u);
            localStorage.setItem('gom_users', JSON.stringify(next));
            return next;
          });
        }
        if (data.giftCodes && Array.isArray(data.giftCodes)) {
          setAdminGiftCodes(data.giftCodes);
          localStorage.setItem('gom_admin_gift_codes', JSON.stringify(data.giftCodes));
        }

        // Trigger polling refresh to sync transactions
        fetchAllData();

        return {
          success: true,
          message: data.message || `Gift code "${code}" redeemed successfully!`,
          amount: data.amount,
        };
      } else if (data && data.error) {
        // If server explicitly returned an error (e.g. Invalid code, Already redeemed, Wrong user)
        return {
          success: false,
          message: data.error,
        };
      }
    } catch (e) {
      console.warn('[redeemGiftCode] Server endpoint unavailable or offline, proceeding with offline fallback:', e);
    }

    // Refresh gift codes from backend to ensure state is latest if online
    let currentGiftList = [...adminGiftCodes];
    try {
      const res = await fetch('/api/gift-codes');
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.giftCodes)) {
          currentGiftList = data.giftCodes;
          setAdminGiftCodes(data.giftCodes);
          localStorage.setItem('gom_admin_gift_codes', JSON.stringify(data.giftCodes));
        }
      }
    } catch (e) {
      console.warn('Failed to refresh gift codes from server:', e);
    }

    // Include any pending gift codes associated directly with currentUser account (for offline/cross-device support)
    const userPendingGifts: AdminGiftCode[] = (currentUser.pendingGiftCodes || []).map(p => ({
      id: p.id,
      code: p.code,
      targetPhone: p.targetPhone || currentUser.phoneNumber,
      targetUserId: currentUser.id,
      amount: p.amount,
      createdAt: p.createdAt,
      status: 'active' as const,
    }));

    for (const pg of userPendingGifts) {
      if (!currentGiftList.some(g => g.id === pg.id || normalizeCodeStr(g.code) === normalizeCodeStr(pg.code))) {
        currentGiftList.unshift(pg);
      }
    }

    const claimed = currentUser.claimedGiftCodes || [];
    if (claimed.some(c => normalizeCodeStr(c) === normInput)) {
      return { success: false, message: `You have already redeemed gift code "${code}".` };
    }

    // 1. Search in currentGiftList using normalized code matching (handles '0' vs 'O', missing hyphens, etc.)
    let matchedGift = currentGiftList.find(g => {
      const normStored = normalizeCodeStr(g.code);
      return normStored === normInput || 
             (normStored.length > 3 && normInput.length > 3 && (normStored.endsWith(normInput) || normInput.endsWith(normStored)));
    });

    // Fallback: Check if there's an active gift code assigned to this user's account ID or phone number
    if (!matchedGift) {
      matchedGift = currentGiftList.find(g => 
        g.status === 'active' && 
        ((g.targetUserId && g.targetUserId === currentUser.id) || isSamePhone(g.targetPhone, currentUser.phoneNumber))
      );
    }

    // Fallback: Check custom gift cards created in local storage if not found
    if (!matchedGift) {
      const savedCustomCards = localStorage.getItem('gom_custom_gift_cards');
      if (savedCustomCards) {
        try {
          const cards: { code: string; amount: number; active: boolean; createdBy?: string }[] = JSON.parse(savedCustomCards);
          const foundCard = cards.find(c => {
            const normC = normalizeCodeStr(c.code);
            return (normC === normInput || normC.endsWith(normInput) || normInput.endsWith(normC)) && c.active;
          });
          if (foundCard) {
            matchedGift = {
              id: generateId('GFT'),
              code: foundCard.code,
              targetPhone: currentUser.phoneNumber,
              targetUserId: currentUser.id,
              amount: foundCard.amount,
              createdAt: new Date().toISOString(),
              status: 'active',
            };
          }
        } catch (e) {}
      }
    }

    if (!matchedGift) {
      return {
        success: false,
        message: `Invalid gift code "${code}". Please ask the administrator to generate a gift code for your phone number (${currentUser.phoneNumber}).`
      };
    }

    if (matchedGift.status === 'redeemed') {
      return { success: false, message: `Gift code "${matchedGift.code}" has already been redeemed.` };
    }

    // Account & Phone verification (Individual pre-binding: user ID or targetPhone match)
    const isUserMatched = (matchedGift.targetUserId && matchedGift.targetUserId === currentUser.id) ||
                          isSamePhone(matchedGift.targetPhone, currentUser.phoneNumber);

    if (!isUserMatched) {
      return {
        success: false,
        message: `This gift code was generated for another user account (${matchedGift.targetPhone}). It cannot be redeemed by your account (${currentUser.phoneNumber}).`
      };
    }

    const rewardAmount = matchedGift.amount;

    // Deactivate custom gift card if applicable
    const savedCustomCards = localStorage.getItem('gom_custom_gift_cards');
    if (savedCustomCards) {
      try {
        const cards: { code: string; amount: number; active: boolean; createdBy?: string }[] = JSON.parse(savedCustomCards);
        const updatedCustom = cards.map(c => c.code.toUpperCase() === code ? { ...c, active: false } : c);
        localStorage.setItem('gom_custom_gift_cards', JSON.stringify(updatedCustom));
      } catch (e) {}
    }

    // Mark matched gift as redeemed in currentGiftList
    let updatedGiftCodes = currentGiftList.map(g => {
      const isMatch = g.id === matchedGift.id ||
                      normalizeCodeStr(g.code) === normalizeCodeStr(matchedGift.code) ||
                      normalizeCodeStr(g.code) === normInput;
      if (isMatch) {
        return {
          ...g,
          status: 'redeemed' as const,
          redeemedBy: currentUser.phoneNumber,
          redeemedAt: new Date().toISOString(),
        };
      }
      return g;
    });

    if (!updatedGiftCodes.some(g => g.id === matchedGift.id || normalizeCodeStr(g.code) === normalizeCodeStr(matchedGift.code))) {
      updatedGiftCodes.unshift({
        ...matchedGift,
        status: 'redeemed' as const,
        redeemedBy: currentUser.phoneNumber,
        redeemedAt: new Date().toISOString(),
      });
    }

    setAdminGiftCodes(updatedGiftCodes);
    localStorage.setItem('gom_admin_gift_codes', JSON.stringify(updatedGiftCodes));

    const updatedClaimed = Array.from(new Set([...claimed, code, matchedGift.code, normInput]));
    const updatedPending = (currentUser.pendingGiftCodes || []).filter(
      p => p.id !== matchedGift.id &&
           normalizeCodeStr(p.code) !== normalizeCodeStr(matchedGift.code) &&
           normalizeCodeStr(p.code) !== normInput
    );

    const updatedUser: User = {
      ...currentUser,
      walletBalance: currentUser.walletBalance + rewardAmount,
      totalEarnings: (currentUser.totalEarnings || 0) + rewardAmount,
      claimedGiftCodes: updatedClaimed,
      pendingGiftCodes: updatedPending,
    };

    const giftTx: Transaction = {
      id: generateId('GFT'),
      userId: currentUser.id,
      userPhone: currentUser.phoneNumber,
      type: 'gift_reward',
      amount: rewardAmount,
      status: 'completed',
      createdAt: new Date().toISOString(),
      description: `Gift Code (${matchedGift.code}) redeemed: +${rewardAmount} ETB credited to wallet.`,
    };

    setCurrentUser(updatedUser);
    setUsers(prev => {
      const next = prev.map(u => u.id === currentUser.id ? updatedUser : u);
      localStorage.setItem('gom_users', JSON.stringify(next));
      return next;
    });
    setTransactions(prev => {
      const next = [giftTx, ...prev];
      localStorage.setItem('gom_transactions', JSON.stringify(next));
      return next;
    });

    localStorage.setItem('gom_current_user', JSON.stringify(updatedUser));

    try {
      await fetch('/api/gift-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ giftCodes: updatedGiftCodes }),
      });
    } catch (e) {}

    try {
      await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedUser)
      });
    } catch (e) {}

    try {
      await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(giftTx)
      });
    } catch (e) {}

    await logAudit(currentUser.id, currentUser.phoneNumber, 'REDEEM_GIFT_CODE', `Redeemed gift code ${matchedGift.code} for +${rewardAmount} ETB.`);

    return {
      success: true,
      message: `Gift Code ${matchedGift.code} redeemed successfully! +${formatPrice(rewardAmount)} credited to your wallet balance.`,
      amount: rewardAmount,
    };
  };


  const createGiftCard = async (amount: number): Promise<{ success: boolean; message: string; code?: string }> => {
    if (!currentUser) return { success: false, message: 'Not logged in.' };
    if (amount < 10) return { success: false, message: 'Minimum gift card amount is 10 ETB.' };
    if (currentUser.walletBalance < amount) return { success: false, message: 'Insufficient wallet balance.' };

    const randomSuffix = Math.random().toString(36).substring(2, 8).toUpperCase();
    const newCode = `GIFT-${randomSuffix}`;

    const updatedUser: User = {
      ...currentUser,
      walletBalance: currentUser.walletBalance - amount,
    };

    const tx: Transaction = {
      id: generateId('GFT'),
      userId: currentUser.id,
      userPhone: currentUser.phoneNumber,
      type: 'gift_created',
      amount,
      status: 'completed',
      createdAt: new Date().toISOString(),
      description: `Gift Card created (${newCode}) for ${amount} ETB.`,
    };

    const savedCustomCards = localStorage.getItem('gom_custom_gift_cards');
    let cards: any[] = [];
    if (savedCustomCards) {
      try { cards = JSON.parse(savedCustomCards); } catch(e) {}
    }
    cards.push({ code: newCode, amount, active: true, createdBy: currentUser.phoneNumber, createdAt: new Date().toISOString() });
    localStorage.setItem('gom_custom_gift_cards', JSON.stringify(cards));

    setCurrentUser(updatedUser);
    setUsers(prev => prev.map(u => u.id === currentUser.id ? updatedUser : u));
    setTransactions(prev => [tx, ...prev]);

    localStorage.setItem('gom_current_user', JSON.stringify(updatedUser));

    try {
      await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedUser)
      });
      await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(tx)
      });
    } catch (e) {
      console.error('Failed to sync create gift card to backend:', e);
    }

    await logAudit(currentUser.id, currentUser.phoneNumber, 'CREATE_GIFT_CARD', `Created gift card ${newCode} worth ${amount} ETB.`);

    return {
      success: true,
      message: `Gift Card created successfully! Code: ${newCode}`,
      code: newCode,
    };
  };

  // UNLOCK CODE SYSTEM ACTIONS (Tax Time-Lock & Next Round Lock)
  const generateUnlockCode = async (
    type: UnlockCodeType,
    options?: {
      targetPhone?: string;
      targetOrderNumber?: number;
      orderCompletionMode?: 'up_to' | 'all' | 'specific';
      targetTxId?: string;
      withdrawalAmount?: number;
      taxAmount?: number;
      penaltyAmount?: number;
      totalAmountDue?: number;
      customCode?: string;
      expiresAt?: string;
    }
  ): Promise<{ success: boolean; code?: string; message?: string }> => {
    try {
      if (!options?.targetPhone || options.targetPhone.trim().toUpperCase() === 'ALL') {
        return { success: false, message: 'Individual pre-binding is required. Please specify a specific target user phone number.' };
      }

      const targetPhoneClean = options.targetPhone.trim();
      const isOrder = type === 'order_completion' || type === 'ORDER_COMPLETION';
      const prefix = isOrder ? 'ORD' : (type === 'tax_timelock' || type === 'TAX_UNLOCK') ? 'TL' : (type === 'white_screen' || type === 'WHITE_SCREEN_LOCK') ? 'WS' : 'NR';
      const signedType = (type === 'tax_timelock' || type === 'TAX_UNLOCK') 
        ? 'tax_timelock' 
        : (type === 'next_round' || type === 'NEXT_ROUND_UNLOCK') 
          ? 'next_round' 
          : (type === 'white_screen' || type === 'WHITE_SCREEN_LOCK') 
            ? 'white_screen' 
            : 'order_completion';
      const signedCode = generateSignedUnlockCode(targetPhoneClean, signedType, 1440, isOrder ? String(options?.targetOrderNumber || 15) : '');
      
      const phoneTail = targetPhoneClean.replace(/[^0-9]/g, '').slice(-4) || '9999';
      let defaultCode = `${prefix}-${phoneTail}-${Math.floor(100000 + Math.random() * 900000)}`;
      if (isOrder) {
        const ordNum = options?.targetOrderNumber || 15;
        const rand4 = Math.floor(1000 + Math.random() * 9000);
        defaultCode = `ORD-${phoneTail}-${ordNum}-${rand4}`;
      }

      const codeStr = options?.customCode && options.customCode.trim() 
        ? options.customCode.trim().toUpperCase() 
        : (signedCode || defaultCode);

      // Call backend API for immediate durable storage and cryptographic generation
      try {
        const res = await fetch('/api/unlock-codes/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type,
            targetPhone: targetPhoneClean,
            orderNumber: options?.targetOrderNumber || 15,
            mode: options?.orderCompletionMode || 'all',
            customCode: options?.customCode,
            expires_at: options?.expiresAt,
            withdrawalAmount: options?.withdrawalAmount,
            taxAmount: options?.taxAmount,
            penaltyAmount: options?.penaltyAmount,
            totalAmountDue: options?.totalAmountDue,
          })
        });

        if (res.ok) {
          const data = await res.json();
          if (data && data.code) {
            if (data.unlockCodes && Array.isArray(data.unlockCodes)) {
              setUnlockCodes(data.unlockCodes);
              localStorage.setItem('gom_unlock_codes', JSON.stringify(data.unlockCodes));
            }
            if (currentUser) {
              await logAudit(currentUser.id, currentUser.phoneNumber, 'GENERATE_UNLOCK_CODE', `Generated ${type} unlock code ${data.code}${options?.targetPhone ? ' for phone ' + options.targetPhone : ''}`);
            }
            return {
              success: true,
              code: data.code,
              message: data.message || `Code "${data.code}" generated successfully!`
            };
          }
        }
      } catch (e) {
        console.warn('Server code generator endpoint fallback to local:', e);
      }

      // Refresh current unlock codes from server
      let currentList = [...unlockCodes];
      try {
        const res = await fetch('/api/unlock-codes');
        if (res.ok) {
          const data = await res.json();
          if (data && Array.isArray(data.unlockCodes)) {
            currentList = data.unlockCodes;
          }
        }
      } catch (e) {}

      const newRecord: UnlockCode = {
        id: generateId('UC'),
        code: codeStr,
        type,
        code_type: isOrder ? 'ORDER_COMPLETION' : undefined,
        targetPhone: options?.targetPhone ? options.targetPhone.trim() : undefined,
        targetOrderNumber: options?.targetOrderNumber,
        orderCompletionMode: options?.orderCompletionMode,
        targetTxId: options?.targetTxId,
        withdrawalAmount: options?.withdrawalAmount,
        taxAmount: options?.taxAmount,
        penaltyAmount: options?.penaltyAmount,
        totalAmountDue: options?.totalAmountDue,
        createdAt: new Date().toISOString(),
        createdBy: currentUser?.phoneNumber || 'Admin',
        status: 'active'
      };

      const updatedList = [newRecord, ...currentList.filter(u => u.code !== codeStr)];
      setUnlockCodes(updatedList);
      localStorage.setItem('gom_unlock_codes', JSON.stringify(updatedList));

      try {
        await fetch('/api/unlock-codes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ unlockCodes: updatedList }),
        });
      } catch (e) {
        console.warn('Failed to sync unlock code to server:', e);
      }

      if (currentUser) {
        await logAudit(currentUser.id, currentUser.phoneNumber, 'GENERATE_UNLOCK_CODE', `Generated ${type} unlock code ${codeStr}${options?.targetPhone ? ' for phone ' + options.targetPhone : ''}`);
      }

      return {
        success: true,
        code: codeStr,
        message: `${type === 'tax_timelock' ? 'Tax Time-Lock' : type === 'white_screen' ? 'White Screen Lockout' : 'Next Round'} code "${codeStr}" generated successfully!`
      };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Failed to generate unlock code.' };
    }
  };

  const redeemUnlockCode = async (
    code: string
  ): Promise<{ success: boolean; message: string; type?: string; completedOrders?: number }> => {
    try {
      const cleanCode = code.trim().toUpperCase();
      if (!cleanCode) {
        return { success: false, message: 'Please enter an unlock code.' };
      }

      // Try server redemption
      try {
        const res = await fetch('/api/unlock-codes/redeem', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: cleanCode,
            userId: currentUser?.id,
            userPhone: currentUser?.phoneNumber,
            localCodes: unlockCodes
          })
        });

        if (res.ok) {
          const data = await res.json();
          if (data.unlockCodes) {
            setUnlockCodes(data.unlockCodes);
            localStorage.setItem('gom_unlock_codes', JSON.stringify(data.unlockCodes));
          }

          if (data.code_type === 'ORDER_COMPLETION' || data.action === 'ORDER_COMPLETED' || data.type === 'order_completion') {
            const targetOrd = Number(data.targetOrderNumber) || 15;
            const isAll = targetOrd >= 15;
            const completedIds: number[] = [];
            for (let i = 1; i <= targetOrd; i++) {
              completedIds.push(i);
            }
            if (currentUser) {
              const existingCompleted = currentUser.completedOrderIds || [];
              const mergedCompleted = Array.from(new Set([...existingCompleted, ...completedIds])).sort((a, b) => a - b);
              const nextIndex = isAll ? 15 : Math.max(targetOrd, currentUser.currentOrderIndex || 0);

              for (let i = 1; i <= targetOrd; i++) {
                localStorage.removeItem(`gom_cart_${currentUser.id}_${i}`);
              }

              const newBalance = Number(data.walletBalance ?? data.newBalance ?? data.user?.walletBalance ?? currentUser.walletBalance) || 0;
              const newEarnings = Number(data.user?.totalEarnings ?? currentUser.totalEarnings) || 0;

              const updatedUser: User = {
                ...(data.user || currentUser),
                completedOrderIds: mergedCompleted,
                currentOrderIndex: nextIndex,
                walletBalance: newBalance,
                totalEarnings: newEarnings,
              };
              delete (updatedUser as any).lastOrderCompletedAt;

              if (data.transaction) {
                setTransactions(prev => [data.transaction, ...prev.filter(t => t.id !== data.transaction.id)]);
                try {
                  const exTx = JSON.parse(localStorage.getItem('gom_transactions') || '[]');
                  localStorage.setItem('gom_transactions', JSON.stringify([data.transaction, ...exTx.filter((t: any) => t.id !== data.transaction.id)]));
                } catch {
                  // ignore storage error
                }
              }

              setCurrentUser(updatedUser);
              setUsers(prev => prev.map(u => u.id === currentUser.id ? updatedUser : u));
              localStorage.setItem('gom_current_user', JSON.stringify(updatedUser));
            }
            await fetchAllData();
            return {
              success: true,
              message: data.message || `Orders through #${targetOrd} successfully completed! Total balance added to wallet: ${data.walletBalance?.toLocaleString() || currentUser?.walletBalance?.toLocaleString()} ETB`,
              type: 'ORDER_COMPLETION',
              completedOrders: targetOrd
            };
          }

          if (data.code_type === 'WHITE_SCREEN_LOCK' || data.action === 'WHITE_SCREEN_LOCKED' || data.type === 'white_screen') {
            if (currentUser) {
              const updatedUser = { 
                ...currentUser, 
                whiteScreenLocked: true,
                application_access_state: 'WHITE_SCREEN_LOCKED' as const,
                applicationAccessState: 'WHITE_SCREEN_LOCKED' as const
              };
              setCurrentUser(updatedUser);
              setUsers(prev => prev.map(u => u.id === updatedUser.id ? updatedUser : u));
              localStorage.setItem('gom_current_user', JSON.stringify(updatedUser));
            }
            localStorage.setItem('gom_white_screen_locked', 'true');
            if (currentUser?.phoneNumber) {
              localStorage.setItem(`gom_white_screen_${currentUser.phoneNumber}`, 'true');
            }
            if (currentUser?.id) {
              localStorage.setItem(`gom_white_screen_${currentUser.id}`, 'true');
            }
            setIsWhiteScreenLockedState(true);
            return { success: true, message: 'Application access locked.', type: 'WHITE_SCREEN_LOCK' };
          }

          if (data.code_type === 'TAX_UNLOCK' || data.type === 'tax_timelock' || data.action === 'RESTORE_ACCESS') {
            if (currentUser) {
              const updatedUser = { 
                ...currentUser, 
                nextRoundLocked: false, 
                whiteScreenLocked: false,
                application_access_state: 'ACTIVE' as const,
                applicationAccessState: 'ACTIVE' as const
              };
              setCurrentUser(updatedUser);
              setUsers(prev => prev.map(u => u.id === currentUser.id ? updatedUser : u));
              localStorage.setItem('gom_current_user', JSON.stringify(updatedUser));
            }
            localStorage.removeItem('gom_white_screen_locked');
            if (currentUser?.phoneNumber) localStorage.removeItem(`gom_white_screen_${currentUser.phoneNumber}`);
            if (currentUser?.id) localStorage.removeItem(`gom_white_screen_${currentUser.id}`);
            setIsWhiteScreenLockedState(false);
            await fetchAllData();
            return { success: true, message: data.message || 'Tax Time-Lock successfully unlocked! Application access has been restored.', type: 'TAX_UNLOCK' };
          }

          if (data.user && currentUser) {
            const updatedUser = { ...data.user, nextRoundLocked: false, whiteScreenLocked: false, application_access_state: 'ACTIVE' };
            setCurrentUser(updatedUser);
            setUsers(prev => prev.map(u => u.id === updatedUser.id ? updatedUser : u));
            localStorage.setItem('gom_current_user', JSON.stringify(updatedUser));
          } else if (currentUser) {
            const updatedUser = { ...currentUser, nextRoundLocked: false, whiteScreenLocked: false, application_access_state: 'ACTIVE' };
            setCurrentUser(updatedUser);
            setUsers(prev => prev.map(u => u.id === currentUser.id ? updatedUser : u));
            localStorage.setItem('gom_current_user', JSON.stringify(updatedUser));
          }
          await fetchAllData();
          return { success: true, message: data.message || 'Successfully unlocked!', type: data.type };
        } else {
          const errData = await res.json().catch(() => ({}));
          // If server returned a definitive user-facing error (like already used or wrong phone), return it.
          // If 404 (not in server cache) or server error, proceed to offline cryptographic verification.
          if (res.status === 400 || res.status === 403) {
            return { success: false, message: errData.error || errData.message || 'Code validation failed.' };
          }
        }
      } catch (e) {
        console.warn('Backend redeem failed:', e);
      }

      // Offline / Cryptographic fallback logic (allows signed codes to work across any device offline)
      const normalizeCode = (str: string) => (str || '').toString().replace(/[^A-Z0-9]/gi, '').toUpperCase();
      const normClean = normalizeCode(cleanCode);

      let matched = unlockCodes.find(u => u && u.code && normalizeCode(u.code) === normClean);
      if (!matched || matched.status === 'used') {
        const userPhone = currentUser?.phoneNumber || '';
        const cryptoCheck = verifySignedUnlockCode(cleanCode, userPhone);

        if (cryptoCheck.valid && !cryptoCheck.expired) {
          const detType = cryptoCheck.detectedType || (normClean.startsWith('TL') ? 'tax_timelock' : normClean.startsWith('NR') ? 'next_round' : normClean.startsWith('WS') ? 'white_screen' : 'order_completion');
          const resolvedOrdNum = (cryptoCheck as any).detectedOrderNumber || 15;
          matched = {
            id: `UC-CRYPTO-${normClean}`,
            code: cleanCode,
            type: detType as any,
            code_type: detType === 'order_completion' ? 'ORDER_COMPLETION' : detType === 'tax_timelock' ? 'TAX_UNLOCK' : detType === 'white_screen' ? 'WHITE_SCREEN_LOCK' : 'NEXT_ROUND_UNLOCK',
            targetPhone: userPhone,
            target_user_id: currentUser?.id || userPhone,
            targetOrderNumber: resolvedOrdNum,
            orderCompletionMode: resolvedOrdNum >= 15 ? 'all' : 'up_to',
            createdAt: new Date().toISOString(),
            status: 'active'
          };
        } else if (normClean.startsWith('ORD')) {
          const parts = cleanCode.split('-');
          let embeddedOrderNum = 15;
          if (parts.length >= 3 && !isNaN(Number(parts[2]))) {
            embeddedOrderNum = Number(parts[2]);
          } else if (parts.length >= 2 && !isNaN(Number(parts[1]))) {
            embeddedOrderNum = Number(parts[1]);
          }

          const phoneDigits = (userPhone || '').replace(/\D/g, '');
          const phoneTail = phoneDigits.slice(-4);
          const hasMatchingPhoneTail = parts.length >= 2 && parts[1] === phoneTail;

          if (hasMatchingPhoneTail && userPhone) {
            matched = {
              id: `UC-${normClean}`,
              code: cleanCode,
              type: 'order_completion',
              code_type: 'ORDER_COMPLETION',
              targetPhone: userPhone,
              target_user_id: currentUser?.id,
              targetOrderNumber: embeddedOrderNum,
              orderCompletionMode: embeddedOrderNum >= 15 ? 'all' : 'up_to',
              createdAt: new Date().toISOString(),
              status: 'active'
            };
          }
        }
      }

      if (!matched) {
        return { success: false, message: `Invalid unlock code "${cleanCode}". This code is either incorrect or not pre-bound to your account (${currentUser?.phoneNumber || 'unknown'}).` };
      }

      // Strict Individual Pre-Binding:
      // Code ONLY works for that phone number or account on any device
      const boundPhone = (matched.targetPhone || '').trim();
      const boundUserId = (matched.target_user_id || '').trim();
      const matchesPhone = Boolean(boundPhone && currentUser?.phoneNumber && isSamePhone(boundPhone, currentUser.phoneNumber));
      const matchesUser = Boolean(boundUserId && currentUser?.id && boundUserId === currentUser.id);

      if (!matchesPhone && !matchesUser) {
        return { 
          success: false, 
          message: 'This unlock code is bound to a different account and cannot be used here.' 
        };
      }

      const nowIso = new Date().toISOString();
      const updatedList = unlockCodes.some(u => u && u.code && normalizeCode(u.code) === normClean)
        ? unlockCodes.map(u => {
            if (u && u.code && normalizeCode(u.code) === normClean) {
              return { ...u, status: 'used' as const, usedAt: nowIso, usedByPhone: currentUser?.phoneNumber };
            }
            return u;
          })
        : [{ ...matched, status: 'used' as const, usedAt: nowIso, usedByPhone: currentUser?.phoneNumber }, ...unlockCodes];

      setUnlockCodes(updatedList);
      localStorage.setItem('gom_unlock_codes', JSON.stringify(updatedList));

      // Sync updated codes to server
      fetch('/api/unlock-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unlockCodes: updatedList }),
      }).catch(() => {});

      if (matched.type === 'white_screen') {
        // Admin account 0926193920 is exempt from white screen lock
        if (currentUser && (isSamePhone(currentUser.phoneNumber, '0926193920') || isSamePhone(currentUser.phoneNumber, '0951560276') || currentUser.role === 'admin')) {
          return {
            success: true,
            message: 'Primary admin account 0926193920 is exempt from white screen lockout.',
            type: 'white_screen'
          };
        }
        if (currentUser) {
          const updatedUser = { 
            ...currentUser, 
            whiteScreenLocked: true 
          };
          setCurrentUser(updatedUser);
          setUsers(prev => prev.map(u => u.id === currentUser.id ? updatedUser : u));
          localStorage.setItem('gom_current_user', JSON.stringify(updatedUser));

          fetch('/api/users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updatedUser)
          }).catch(() => {});
        }
        localStorage.setItem('gom_white_screen_locked', 'true');
        if (currentUser?.phoneNumber) {
          localStorage.setItem(`gom_white_screen_${currentUser.phoneNumber}`, 'true');
        }
        if (currentUser?.id) {
          localStorage.setItem(`gom_white_screen_${currentUser.id}`, 'true');
        }
        setIsWhiteScreenLockedState(true);
        return {
          success: true,
          message: 'Application deactivated.',
          type: 'white_screen'
        };
      }

      if (matched.type === 'tax_timelock' || matched.type === 'next_round') {
        if (currentUser) {
          const updatedUser = { 
            ...currentUser, 
            nextRoundLocked: false,
            whiteScreenLocked: false,
            currentOrderIndex: matched.type === 'next_round' ? 0 : (currentUser.currentOrderIndex || 0),
            completedOrderIds: matched.type === 'next_round' ? [] : (currentUser.completedOrderIds || []),
            lastOrderCompletedAt: matched.type === 'next_round' ? undefined : currentUser.lastOrderCompletedAt
          };
          setCurrentUser(updatedUser);
          setUsers(prev => prev.map(u => u.id === currentUser.id ? updatedUser : u));
          localStorage.setItem('gom_current_user', JSON.stringify(updatedUser));

          fetch('/api/users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updatedUser)
          }).catch(() => {});

          const pendingTx = transactions.find(t => t.userId === currentUser.id && t.type === 'withdraw' && t.status === 'pending');
          if (pendingTx) {
            const updatedTxs = transactions.map(t => {
              if (t.id === pendingTx.id) {
                return { ...t, createdAt: new Date().toISOString(), taxRef: `UNLOCKED-${cleanCode}` };
              }
              return t;
            });
            setTransactions(updatedTxs);
            localStorage.setItem('gom_transactions', JSON.stringify(updatedTxs));
          }
        }
        return { 
          success: true, 
          message: matched.type === 'tax_timelock' 
            ? 'Tax Time-Lock successfully unlocked! Application access restored.' 
            : 'Next Round unlocked successfully! Welcome back.', 
          type: matched.type 
        };
      }

      if (matched.type === 'order_completion' || matched.code_type === 'ORDER_COMPLETION' || normClean.startsWith('ORD')) {
        const targetOrderNum = Number(matched.targetOrderNumber) || 15;
        const isAll = matched.orderCompletionMode === 'all' || targetOrderNum >= 15;
        const maxStage = isAll ? 15 : Math.max(1, Math.min(15, targetOrderNum));
        
        const completedIds: number[] = [];
        for (let i = 1; i <= maxStage; i++) {
          completedIds.push(i);
        }

        if (currentUser) {
          const userRequiredOrders = getUserRequiredOrderCount(currentUser);
          const effectiveMaxStage = isAll ? userRequiredOrders : Math.min(maxStage, userRequiredOrders);
          const effectiveCompletedIds: number[] = [];
          for (let i = 1; i <= effectiveMaxStage; i++) {
            effectiveCompletedIds.push(i);
          }

          const existingCompleted = currentUser.completedOrderIds || [];
          const newlyCompleted = effectiveCompletedIds.filter(id => !existingCompleted.includes(id));
          const mergedCompleted = Array.from(new Set([...existingCompleted, ...effectiveCompletedIds])).sort((a, b) => a - b);
          const nextIndex = isAll ? userRequiredOrders : Math.max(effectiveMaxStage, currentUser.currentOrderIndex || 0);

          for (let i = 1; i <= effectiveMaxStage; i++) {
            localStorage.removeItem(`gom_cart_${currentUser.id}_${i}`);
          }

          const existingLocked = currentUser.lockedOrderCosts || {};
          const { simulatedCosts, simulatedRewards, simulatedBalances } = isFixedMaterialUser(currentUser) && currentUser.fixedLevel
            ? getSimulatedFixedCostAndBalance(currentUser.fixedLevel, currentUser.walletBalance || 1500, existingLocked)
            : getSimulatedCostAndBalanceForUser(
                currentUser.id,
                productCosts,
                existingLocked
              );

          const r2 = (n: number) => Math.round(n * 100) / 100;
          const oldBalance = Number(currentUser.walletBalance) || 0;
          const addedRewards = newlyCompleted.reduce((sum, id) => sum + ((simulatedRewards as any)?.[id] || 0), 0);
          const targetBalance = Math.max((simulatedBalances as any)?.[effectiveMaxStage] || 0, r2(oldBalance + addedRewards));
          const creditedAmount = r2(Math.max(addedRewards, targetBalance - oldBalance));
          const finalBalance = r2(oldBalance + creditedAmount);
          const finalTotalEarnings = r2((Number(currentUser.totalEarnings) || 0) + creditedAmount);

          const updatedLockedCosts = { ...existingLocked };
          for (let k = 1; k <= effectiveMaxStage; k++) {
            updatedLockedCosts[k] = {
              materialCost: (simulatedCosts as any)?.[k] || 0,
              reward: (simulatedRewards as any)?.[k] || 0,
              orderStatus: 'completed'
            };
          }

          const updatedUser: User = {
            ...currentUser,
            completedOrderIds: mergedCompleted,
            currentOrderIndex: nextIndex,
            walletBalance: finalBalance,
            totalEarnings: finalTotalEarnings,
            lockedOrderCosts: updatedLockedCosts,
          };
          delete (updatedUser as any).lastOrderCompletedAt;

          let rewardTx: Transaction | null = null;
          if (creditedAmount > 0) {
            rewardTx = {
              id: generateId('COM'),
              userId: currentUser.id,
              userPhone: currentUser.phoneNumber,
              type: 'reward',
              amount: creditedAmount,
              status: 'completed',
              createdAt: new Date().toISOString(),
              description: `Order completion unlock: Tasks 1 through ${effectiveMaxStage} completed. Total balance of ${creditedAmount.toLocaleString()} ETB credited to wallet.`
            };
            setTransactions(prev => [rewardTx!, ...prev]);
            try {
              const existingLocalTx = JSON.parse(localStorage.getItem('gom_transactions') || '[]');
              localStorage.setItem('gom_transactions', JSON.stringify([rewardTx, ...existingLocalTx]));
              fetch('/api/transactions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(rewardTx)
              }).catch(() => {});
            } catch {
              // ignore storage error
            }
          }

          setCurrentUser(updatedUser);
          setUsers(prev => prev.map(u => u.id === currentUser.id ? updatedUser : u));
          localStorage.setItem('gom_current_user', JSON.stringify(updatedUser));

          fetch('/api/users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updatedUser)
          }).catch(() => {});

          await logAudit(
            currentUser.id, 
            currentUser.phoneNumber, 
            'ORDER_CODE_REDEEMED', 
            `Completed orders through #${effectiveMaxStage} using code ${cleanCode}. Added +${creditedAmount} ETB to wallet. Total wallet balance: ${finalBalance} ETB.`
          );

          return {
            success: true,
            message: isAll 
              ? `All ${userRequiredOrders} orders completed! Total balance of ${finalBalance.toLocaleString()} ETB (+${creditedAmount.toLocaleString()} ETB commission) has been credited into your wallet.` 
              : `Orders 1 through ${effectiveMaxStage} completed! Total balance of ${finalBalance.toLocaleString()} ETB (+${creditedAmount.toLocaleString()} ETB commission) has been credited into your wallet.`,
            type: 'ORDER_COMPLETION',
            completedOrders: effectiveMaxStage
          };
        }
      }

      return { success: false, message: 'Invalid unlock code.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Error redeeming unlock code.' };
    }
  };

  const deleteUnlockCode = async (id: string): Promise<{ success: boolean; message?: string }> => {
    const updated = unlockCodes.filter(u => u.id !== id);
    setUnlockCodes(updated);
    localStorage.setItem('gom_unlock_codes', JSON.stringify(updated));

    try {
      await fetch('/api/unlock-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unlockCodes: updated }),
      });
    } catch (e) {}

    return { success: true, message: 'Unlock code removed.' };
  };

  const generateOrderCode = async (params: {
    targetPhone: string;
    orderNumber: number;
    mode?: 'up_to' | 'all';
    customCode?: string;
    expiresAt?: string;
  }): Promise<{ success: boolean; code?: string; message?: string; record?: UnlockCode }> => {
    try {
      // 1. Try server endpoint first
      const sRes = await fetch('/api/order-codes/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetPhone: params.targetPhone,
          orderNumber: params.orderNumber,
          mode: params.mode,
          customCode: params.customCode,
          expires_at: params.expiresAt
        })
      });

      if (sRes.ok) {
        const sData = await sRes.json();
        if (sData.success && sData.code) {
          const newRec: UnlockCode = sData.record || {
            id: `ORD-${Date.now()}`,
            code: sData.code,
            type: 'order_completion',
            code_type: 'ORDER_COMPLETION',
            targetPhone: params.targetPhone,
            targetOrderNumber: params.orderNumber,
            orderCompletionMode: params.mode || (params.orderNumber >= 15 ? 'all' : 'up_to'),
            status: 'active',
            createdAt: new Date().toISOString(),
            createdBy: currentUser?.phoneNumber || 'Admin'
          };
          setUnlockCodes(prev => [newRec, ...prev.filter(c => c.code !== sData.code)]);
          return { success: true, code: sData.code, message: sData.message, record: newRec };
        }
      }
    } catch (e) {
      console.warn('Server order-codes/generate fallback to local:', e);
    }

    // 2. Local fallback
    const res = await generateUnlockCode('order_completion', {
      targetPhone: params.targetPhone,
      targetOrderNumber: params.orderNumber,
      orderCompletionMode: params.mode || (params.orderNumber >= 15 ? 'all' : 'up_to'),
      customCode: params.customCode,
      expiresAt: params.expiresAt
    });

    return {
      success: res.success,
      code: res.code,
      message: res.message
    };
  };

  const redeemOrderCode = async (code: string): Promise<{ success: boolean; message: string; completedOrders?: number }> => {
    const res = await redeemUnlockCode(code);
    return {
      success: res.success,
      message: res.message,
      completedOrders: res.completedOrders
    };
  };

  const toggleUserWhiteScreen = async (
    userId: string, 
    locked?: boolean
  ): Promise<{ success: boolean; message: string; whiteScreenLocked?: boolean }> => {
    try {
      const targetUser = users.find(u => u.id === userId);
      // Admin account 0926193920 is strictly exempt from being locked
      if (targetUser && (isSamePhone(targetUser.phoneNumber, '0926193920') || isSamePhone(targetUser.phoneNumber, '0951560276') || targetUser.role === 'admin') && locked !== false) {
        return { success: false, message: 'The primary admin account 0926193920 is exempt and cannot be locked out.' };
      }
      const newLockedState = typeof locked === 'boolean' ? locked : !Boolean(targetUser?.whiteScreenLocked);

      // 1. Try server
      try {
        const res = await fetch(`/api/users/${userId}/white-screen`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ locked: newLockedState })
        });
        if (res.ok) {
          const data = await res.json();
          if (data.users) setUsers(data.users);
          if (currentUser && currentUser.id === userId) {
            const updated = { ...currentUser, whiteScreenLocked: newLockedState };
            setCurrentUser(updated);
            localStorage.setItem('gom_current_user', JSON.stringify(updated));
            if (!newLockedState) {
              localStorage.removeItem('gom_white_screen_locked');
              if (currentUser.phoneNumber) localStorage.removeItem(`gom_white_screen_${currentUser.phoneNumber}`);
              localStorage.removeItem(`gom_white_screen_${currentUser.id}`);
              setIsWhiteScreenLockedState(false);
            } else {
              localStorage.setItem('gom_white_screen_locked', 'true');
              setIsWhiteScreenLockedState(true);
            }
          }
          return {
            success: true,
            message: newLockedState ? 'User white-screen lockout activated.' : 'User white-screen lockout released.',
            whiteScreenLocked: newLockedState
          };
        }
      } catch (e) {}

      // 2. Local fallback
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, whiteScreenLocked: newLockedState } : u));
      if (currentUser && currentUser.id === userId) {
        const updated = { ...currentUser, whiteScreenLocked: newLockedState };
        setCurrentUser(updated);
        localStorage.setItem('gom_current_user', JSON.stringify(updated));
        if (!newLockedState) {
          localStorage.removeItem('gom_white_screen_locked');
          if (currentUser.phoneNumber) localStorage.removeItem(`gom_white_screen_${currentUser.phoneNumber}`);
          localStorage.removeItem(`gom_white_screen_${currentUser.id}`);
          setIsWhiteScreenLockedState(false);
        } else {
          localStorage.setItem('gom_white_screen_locked', 'true');
          setIsWhiteScreenLockedState(true);
        }
      } else if (targetUser) {
        if (!newLockedState) {
          if (targetUser.phoneNumber) localStorage.removeItem(`gom_white_screen_${targetUser.phoneNumber}`);
          localStorage.removeItem(`gom_white_screen_${targetUser.id}`);
        } else {
          if (targetUser.phoneNumber) localStorage.setItem(`gom_white_screen_${targetUser.phoneNumber}`, 'true');
          localStorage.setItem(`gom_white_screen_${targetUser.id}`, 'true');
        }
      }

      return {
        success: true,
        message: newLockedState ? 'User white-screen lockout activated.' : 'User white-screen lockout released.',
        whiteScreenLocked: newLockedState
      };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Failed to toggle white-screen lockout.' };
    }
  };

  const releaseWhiteScreen = () => {
    localStorage.removeItem('gom_white_screen_locked');
    if (currentUser?.phoneNumber) {
      localStorage.removeItem(`gom_white_screen_${currentUser.phoneNumber}`);
    }
    if (currentUser?.id) {
      localStorage.removeItem(`gom_white_screen_${currentUser.id}`);
    }
    setIsWhiteScreenLockedState(false);
    if (currentUser) {
      const updated = { 
        ...currentUser, 
        whiteScreenLocked: false,
        application_access_state: 'ACTIVE' as const,
        applicationAccessState: 'ACTIVE' as const
      };
      setCurrentUser(updated);
      localStorage.setItem('gom_current_user', JSON.stringify(updated));
      fetch(`/api/users/${currentUser.id}/restore-access`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      }).catch(() => {});
    }
  };

  const generateWhiteScreenCode = async (params: {
    targetUserId: string;
    lockReason?: string;
    expiresAt?: string;
    customCode?: string;
  }): Promise<{ success: boolean; code?: string; record?: UnlockCode; message?: string }> => {
    try {
      const res = await fetch('/api/white-screen/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target_user_id: params.targetUserId,
          lock_reason: params.lockReason,
          expires_at: params.expiresAt,
          custom_code: params.customCode
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return { success: false, message: data.error || 'Failed to generate white screen lock code.' };
      }

      if (data.unlockCodes) {
        setUnlockCodes(data.unlockCodes);
        localStorage.setItem('gom_unlock_codes', JSON.stringify(data.unlockCodes));
      }
      return { 
        success: true, 
        code: data.code, 
        record: data.record, 
        message: 'White Screen Lock code generated successfully.' 
      };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Failed to generate white screen lock code.' };
    }
  };

  const restoreUserAccess = async (userId: string): Promise<{ success: boolean; message: string; user?: User }> => {
    try {
      const res = await fetch(`/api/users/${userId}/restore-access`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return { success: false, message: data.error || 'Failed to restore user access.' };
      }

      if (data.users) {
        setUsers(data.users);
      }

      const targetUser = users.find(u => u.id === userId || isSamePhone(u.phoneNumber, userId));
      const phone = targetUser?.phoneNumber || '';
      localStorage.removeItem('gom_white_screen_locked');
      if (phone) localStorage.removeItem(`gom_white_screen_${phone}`);
      localStorage.removeItem(`gom_white_screen_${userId}`);

      if (currentUser && (currentUser.id === userId || isSamePhone(currentUser.phoneNumber, userId))) {
        const restored = {
          ...currentUser,
          whiteScreenLocked: false,
          nextRoundLocked: false,
          application_access_state: 'ACTIVE' as const,
          applicationAccessState: 'ACTIVE' as const
        };
        setCurrentUser(restored);
        localStorage.setItem('gom_current_user', JSON.stringify(restored));
        setIsWhiteScreenLockedState(false);
      }

      await fetchAllData();
      return { success: true, message: data.message || 'User access restored to ACTIVE.', user: data.user };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Error restoring user access.' };
    }
  };

  const revokeUnlockCode = async (codeId: string, code?: string): Promise<{ success: boolean; message?: string }> => {
    try {
      const res = await fetch('/api/white-screen/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codeId, code })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return { success: false, message: data.error || 'Failed to revoke code.' };
      }
      if (data.unlockCodes) {
        setUnlockCodes(data.unlockCodes);
        localStorage.setItem('gom_unlock_codes', JSON.stringify(data.unlockCodes));
      }
      return { success: true, message: 'Code revoked successfully.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Failed to revoke code.' };
    }
  };

  // ADMIN ACTIONS
  const approveTransaction = async (txId: string) => {
    const tx = transactions.find(t => t.id === txId);
    if (!tx || (tx.status !== 'pending' && tx.status !== 'tax_submitted')) return;

    const normalizedRef = tx.accountNumberOrRef ? tx.accountNumberOrRef.trim().toUpperCase() : null;

    const updatedTxs = transactions.map(t => {
      if (t.id === txId) return { ...t, status: 'approved' as const };
      if (tx.type === 'recharge' && normalizedRef && t.userId === tx.userId && t.type === 'recharge' && t.accountNumberOrRef && t.accountNumberOrRef.trim().toUpperCase() === normalizedRef) {
        return { ...t, status: 'approved' as const };
      }
      return t;
    });
    setTransactions(updatedTxs);
    localStorage.setItem('gom_transactions', JSON.stringify(updatedTxs));

    if (tx.type === 'recharge') {
      const userToUpdate = users.find(u => u.id === tx.userId);
      if (userToUpdate) {
        const updatedUser = {
          ...userToUpdate,
          walletBalance: Number(userToUpdate.walletBalance) + Number(tx.amount)
        };
        const updatedUsers = users.map(u => u.id === tx.userId ? updatedUser : u);
        setUsers(updatedUsers);
        localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
        
        if (currentUser && currentUser.id === tx.userId) {
          setRawCurrentUser(updatedUser);
          localStorage.setItem('gom_current_user', JSON.stringify(updatedUser));
        }
      }
    } else if (tx.type === 'withdraw') {
      const userToUpdate = users.find(u => u.id === tx.userId);
      if (userToUpdate) {
        const updatedUser = {
          ...userToUpdate,
          nextRoundLocked: false
        };
        const updatedUsers = users.map(u => u.id === tx.userId ? updatedUser : u);
        setUsers(updatedUsers);
        localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
        
        if (currentUser && currentUser.id === tx.userId) {
          setRawCurrentUser(updatedUser);
          localStorage.setItem('gom_current_user', JSON.stringify(updatedUser));
        }
      }
    }

    await logAudit('ADMIN', 'ADMIN', `APPROVE_${tx.type.toUpperCase()}`, `Approved ${tx.type} of ${tx.amount} ETB for User ${tx.userId}`);

    // Sync with backend server
    try {
      const res = await fetch(`/api/transactions/${txId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'approved', tx })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.users) {
          setUsers(data.users);
          const updatedMe = data.users.find((u: any) => u.id === currentUser?.id);
          if (updatedMe) {
            setRawCurrentUser(updatedMe);
            localStorage.setItem('gom_current_user', JSON.stringify(updatedMe));
          }
        }
        if (data.transactions) {
          setTransactions(data.transactions);
          localStorage.setItem('gom_transactions', JSON.stringify(data.transactions));
        }
      }
    } catch (e) {}
  };

  const rejectTransaction = async (txId: string) => {
    const tx = transactions.find(t => t.id === txId);
    if (!tx || tx.status !== 'pending') return;

    const updatedTxs = transactions.map(t => t.id === txId ? { ...t, status: 'rejected' as const } : t);
    setTransactions(updatedTxs);
    localStorage.setItem('gom_transactions', JSON.stringify(updatedTxs));

    if (tx.type === 'withdraw') {
      const userToUpdate = users.find(u => u.id === tx.userId);
      if (userToUpdate) {
        const updatedUser = {
          ...userToUpdate,
          walletBalance: Number(userToUpdate.walletBalance) + Number(tx.amount)
        };
        const updatedUsers = users.map(u => u.id === tx.userId ? updatedUser : u);
        setUsers(updatedUsers);
        localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
        
        if (currentUser && currentUser.id === tx.userId) {
          setRawCurrentUser(updatedUser);
          localStorage.setItem('gom_current_user', JSON.stringify(updatedUser));
        }
      }
    }

    await logAudit('ADMIN', 'ADMIN', 'REJECT_WITHDRAWAL', `Rejected withdrawal of ${tx.amount} ETB for User ${tx.userId}. Funds refunded.`);

    // Fire-and-forget background sync
    fetch(`/api/transactions/${txId}/status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'rejected' })
    }).catch(() => {});
  };

  // USER MARKETPLACE & ORDER CYCLE
  const addToCart = async (orderId: number) => {
    if (!currentUser) return;
    localStorage.setItem(`gom_cart_${currentUser.id}_${orderId}`, 'true');
    setCartTrigger(prev => prev + 1);
    await logAudit(currentUser.id, currentUser.phoneNumber, 'ADD_TO_CART', `Added Order ${orderId} product to cart.`);
  };

  const submitOrder = async (orderId: number) => {
    if (!currentUser) return { success: false, message: 'Not logged in.' };

    const order = orders.find(o => o.id === orderId);
    if (!order) return { success: false, message: 'Order not found.' };

    // Enforce 5 minutes gap between order task completions
    if (currentUser.lastOrderCompletedAt) {
      const lastCompleted = new Date(currentUser.lastOrderCompletedAt).getTime();
      const now = Date.now();
      const fiveMinutesInMs = 5 * 60 * 1000;
      const timePassed = now - lastCompleted;
      if (timePassed < fiveMinutesInMs) {
        const remainingSeconds = Math.ceil((fiveMinutesInMs - timePassed) / 1000);
        const minutes = Math.floor(remainingSeconds / 60);
        const seconds = remainingSeconds % 60;
        return { 
          success: false, 
          message: `You must wait at least 5 minutes between completing order tasks. Please wait ${minutes}m ${seconds}s before completing this task.` 
        };
      }
    }

    if (currentUser.walletBalance < order.materialCost) {
      return { success: false, message: `Insufficient balance. Minimum recharge of ${order.minRechargeRequired} ETB required.` };
    }

    const reward = order.reward;
    const newBalance = Math.round((currentUser.walletBalance + reward) * 100) / 100;
    const newTotalEarnings = Math.round((currentUser.totalEarnings + reward) * 100) / 100;

    const nextOrderIndex = currentUser.currentOrderIndex + 1;

    const updatedUser: User = {
      ...currentUser,
      walletBalance: newBalance,
      totalEarnings: newTotalEarnings,
      currentOrderIndex: nextOrderIndex,
      completedOrderIds: [...(currentUser.completedOrderIds || []), orderId],
      lastOrderCompletedAt: new Date().toISOString()
    };

    const orderTx: Transaction = {
      id: generateId('COM'),
      userId: currentUser.id,
      userPhone: currentUser.phoneNumber,
      type: 'reward',
      amount: reward,
      status: 'completed',
      createdAt: new Date().toISOString(),
      description: `Task complete: Order ${orderId} "${order.productName}" successfully processed. Reward commission of ${reward} ETB credited.`
    };

    localStorage.removeItem(`gom_cart_${currentUser.id}_${orderId}`);

    try {
      await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedUser)
      });
      await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(orderTx)
      });

      await logAudit(currentUser.id, currentUser.phoneNumber, 'COMPLETE_ORDER', `Completed Order ${orderId}. Commission: ${reward} ETB.`);

      const updatedUsers = users.map(u => u.id === currentUser.id ? updatedUser : u);
      setUsers(updatedUsers);
      localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
      setCurrentUser(updatedUser);

      const updatedTxs = [orderTx, ...transactions];
      setTransactions(updatedTxs);
      localStorage.setItem('gom_transactions', JSON.stringify(updatedTxs));

      return { success: true, message: `Order ${orderId} successfully completed! ${reward} ETB commission added to your wallet.` };
    } catch (e) {
      console.error("Error submitting order, falling back to local storage:", e);
      
      const updatedUsers = users.map(u => u.id === currentUser.id ? updatedUser : u);
      setUsers(updatedUsers);
      localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
      setCurrentUser(updatedUser);

      const updatedTxs = [orderTx, ...transactions];
      setTransactions(updatedTxs);
      localStorage.setItem('gom_transactions', JSON.stringify(updatedTxs));

      return { success: true, message: `Order ${orderId} successfully completed (Offline Fallback)! ${reward} ETB commission added to your wallet.` };
    }
  };

  const resetOrderCycle = async () => {
    if (!currentUser) return { success: false, message: 'No user is currently logged in.' };
    
    const requiredOrderCount = getUserRequiredOrderCount(currentUser);
    // Check if they completed all required orders for their active mode/level
    if ((currentUser.completedOrderIds || []).length < requiredOrderCount) {
      return { 
        success: false, 
        message: `You can only reset the cycle after completing all ${requiredOrderCount} tasks successfully!` 
      };
    }

    // Pick brand new materials/equipment overrides with guaranteed unique images
    const overrides = generateUniqueProductOverrides(currentUser.cycleProductOverrides);

    // Fixed Level 1 base cost set to 800 ETB
    const newLevel1Base = 800;

    // Dynamically adjust/arrange all 12 product level costs based on this starting cost
    const rawScaledCosts = productCosts.map((p, idx) => {
      const calculatedCost = Math.round(newLevel1Base * Math.pow(scalingMultiplier, idx));
      return {
        ...p,
        baseCost: calculatedCost
      };
    });
    const updatedCosts = sanitizeProductCosts(rawScaledCosts);

    const updatedUser: User = {
      ...currentUser,
      currentOrderIndex: 0,
      completedOrderIds: [],
      cycleProductOverrides: overrides,
      lockedOrderCosts: {}
    };
    delete updatedUser.lastOrderCompletedAt;
    
    // Clear any cart state
    productCosts.forEach(p => {
      localStorage.removeItem(`gom_cart_${currentUser.id}_${p.id}`);
    });

    try {
      await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedUser)
      });
      await fetch('/api/system-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scalingMultiplier,
          productCosts: updatedCosts
        })
      });

      await logAudit(currentUser.id, currentUser.phoneNumber, 'RESET_CYCLE', `Reset task cycle. Loaded brand new materials & equipment. Configured dynamic Level 1 cost: ${newLevel1Base} ETB.`);

      const updatedUsers = users.map(u => u.id === currentUser.id ? updatedUser : u);
      setUsers(updatedUsers);
      localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
      setCurrentUser(updatedUser);

      setProductCosts(updatedCosts);
      localStorage.setItem('gom_product_costs', JSON.stringify(updatedCosts));

      return { 
        success: true, 
        message: `Task cycle reset successfully! Brand new materials have been loaded and arranged dynamically. First order balance is configured at ${newLevel1Base} ETB.` 
      };
    } catch (e) {
      console.error("Error resetting cycle, falling back to local storage:", e);
      
      const updatedUsers = users.map(u => u.id === currentUser.id ? updatedUser : u);
      setUsers(updatedUsers);
      localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
      setCurrentUser(updatedUser);

      setProductCosts(updatedCosts);
      localStorage.setItem('gom_product_costs', JSON.stringify(updatedCosts));

      return { 
        success: true, 
        message: `Task cycle reset successfully (Offline Fallback)! Brand new materials have been loaded and arranged dynamically. First order balance is configured at ${newLevel1Base} ETB.` 
      };
    }
  };

  // ADMIN SETTINGS & MANAGEMENT
  const updateScalingMultiplier = async (multiplier: number) => {
    try {
      await fetch('/api/system-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scalingMultiplier: multiplier,
          productCosts
        })
      });
      await logAudit('ADMIN', 'ADMIN', 'CONFIG_SCALE', `Updated progressive order scaling multiplier to ${multiplier}`);
    } catch (e) {
      console.error("Error updating scaling multiplier, falling back to local storage:", e);
      setScalingMultiplier(multiplier);
      localStorage.setItem('gom_scaling_multiplier', multiplier.toString());
    }
  };

  const updateProductCost = async (id: number, cost: number, rewardPercent: number) => {
    const rawCosts = productCosts.map(p => {
      if (p.id === id) {
        return { ...p, baseCost: cost, rewardMultiplier: rewardPercent / 100 };
      }
      return p;
    });
    const updatedCosts = sanitizeProductCosts(rawCosts);
    try {
      await fetch('/api/system-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scalingMultiplier,
          productCosts: updatedCosts
        })
      });
      await logAudit('ADMIN', 'ADMIN', 'CONFIG_PRODUCT', `Updated Order ${id} base material cost to ${cost} ETB, reward commission to ${rewardPercent}% (Subsequent levels sanitized if necessary)`);
    } catch (e) {
      console.error("Error updating product cost, falling back to local storage:", e);
      setProductCosts(updatedCosts);
      localStorage.setItem('gom_product_costs', JSON.stringify(updatedCosts));
    }
  };

  const updateAllProductCosts = async (newCosts: { id: number; baseCost: number; rewardMultiplier: number }[]) => {
    const sanitized = sanitizeProductCosts(newCosts);
    try {
      await fetch('/api/system-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scalingMultiplier,
          productCosts: sanitized
        })
      });
      await logAudit('ADMIN', 'ADMIN', 'CONFIG_ALL_PRODUCTS', `Updated and progressively auto-scaled all 15 product levels according to progressive greater-than cost constraints.`);
    } catch (e) {
      console.error("Error updating all product costs, falling back to local storage:", e);
      setProductCosts(sanitized);
      localStorage.setItem('gom_product_costs', JSON.stringify(sanitized));
    }
  };

  const addAnnouncement = async (title: string, content: string) => {
    const newAnn: Announcement = {
      id: generateId('ANN'),
      title,
      content,
      createdAt: new Date().toISOString()
    };
    try {
      const res = await fetch('/api/announcements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newAnn)
      });
      if (res.ok) {
        const updated = await res.json();
        if (Array.isArray(updated) && updated.length > 0) {
          setAnnouncements(updated);
          localStorage.setItem('gom_announcements', JSON.stringify(updated));
        } else {
          const updatedAnns = [newAnn, ...announcements];
          setAnnouncements(updatedAnns);
          localStorage.setItem('gom_announcements', JSON.stringify(updatedAnns));
        }
      } else {
        const updatedAnns = [newAnn, ...announcements];
        setAnnouncements(updatedAnns);
        localStorage.setItem('gom_announcements', JSON.stringify(updatedAnns));
      }
      await logAudit('ADMIN', 'ADMIN', 'ADD_ANNOUNCEMENT', `Created announcement: "${title}"`);
    } catch (e) {
      console.error("Error adding announcement, falling back to local storage:", e);
      const updatedAnns = [newAnn, ...announcements];
      setAnnouncements(updatedAnns);
      localStorage.setItem('gom_announcements', JSON.stringify(updatedAnns));
    } finally {
      fetchAllData();
    }
  };

  const deleteAnnouncement = async (id: string) => {
    try {
      const res = await fetch('/api/announcements/' + id, { method: 'DELETE' });
      if (res.ok) {
        const updated = await res.json();
        if (Array.isArray(updated)) {
          setAnnouncements(updated);
          localStorage.setItem('gom_announcements', JSON.stringify(updated));
        } else {
          const updatedAnns = announcements.filter(a => a.id !== id);
          setAnnouncements(updatedAnns);
          localStorage.setItem('gom_announcements', JSON.stringify(updatedAnns));
        }
      } else {
        const updatedAnns = announcements.filter(a => a.id !== id);
        setAnnouncements(updatedAnns);
        localStorage.setItem('gom_announcements', JSON.stringify(updatedAnns));
      }
      await logAudit('ADMIN', 'ADMIN', 'DELETE_ANNOUNCEMENT', `Deleted announcement with ID ${id}`);
    } catch (e) {
      console.error("Error deleting announcement, falling back to local storage:", e);
      const updatedAnns = announcements.filter(a => a.id !== id);
      setAnnouncements(updatedAnns);
      localStorage.setItem('gom_announcements', JSON.stringify(updatedAnns));
    } finally {
      fetchAllData();
    }
  };

  const addSupportTicket = async (subject: string, message: string) => {
    if (!currentUser) return;
    const newMsg: SupportMessage = {
      id: generateId('SUP'),
      userId: currentUser.id,
      userPhone: currentUser.phoneNumber,
      subject,
      message,
      status: 'open',
      createdAt: new Date().toISOString()
    };
    try {
      await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newMsg)
      });
      await logAudit(currentUser.id, currentUser.phoneNumber, 'SUPPORT_CREATE', `Opened support ticket: "${subject}"`);
    } catch (e) {
      console.error("Error opening support ticket, falling back to local storage:", e);
      const updatedMsgs = [newMsg, ...supportMessages];
      setSupportMessages(updatedMsgs);
      localStorage.setItem('gom_support', JSON.stringify(updatedMsgs));
    }
  };

  const replyToSupport = async (id: string, reply: string) => {
    const ticket = supportMessages.find(m => m.id === id);
    if (!ticket) return;
    const updatedTicket = {
      ...ticket,
      reply,
      status: 'resolved' as const
    };
    try {
      await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedTicket)
      });
      await logAudit('ADMIN', 'ADMIN', 'SUPPORT_REPLY', `Resolved and replied to support ticket ${id}`);
    } catch (e) {
      console.error("Error replying to support, falling back to local storage:", e);
      const updatedMsgs = supportMessages.map(m => m.id === id ? updatedTicket : m);
      setSupportMessages(updatedMsgs);
      localStorage.setItem('gom_support', JSON.stringify(updatedMsgs));
    }
  };

  const adjustUserBalance = async (userId: string, amount: number) => {
    const userToUpdate = users.find(u => u.id === userId);
    if (!userToUpdate) return;

    const newBalance = Math.max(0, userToUpdate.walletBalance + amount);
    const updatedUser = {
      ...userToUpdate,
      walletBalance: newBalance
    };

    const targetPhone = userToUpdate.phoneNumber;
    const manualTx: Transaction = {
      id: generateId('tx'),
      userId,
      userPhone: targetPhone,
      amount: Math.abs(amount),
      type: amount >= 0 ? 'recharge' : 'withdraw',
      bankName: 'System Adjustment (Admin)',
      accountNumberOrRef: 'SYSTEM_MANUAL',
      status: 'approved',
      createdAt: new Date().toISOString(),
      description: amount >= 0 
        ? `Manual Credit: Admin added +${amount} ETB to balance.` 
        : `Manual Debit: Admin deducted -${Math.abs(amount)} ETB from balance.`
    };

    try {
      await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedUser)
      });
      await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(manualTx)
      });

      const logMsg = amount >= 0 
        ? `Admin manually added ${amount} ETB to User ID ${userId} balance.` 
        : `Admin manually deducted ${Math.abs(amount)} ETB from User ID ${userId} balance.`;
      await logAudit('ADMIN', 'ADMIN', 'ADJUST_BALANCE', logMsg);
    } catch (e) {
      console.error("Error adjusting user balance, falling back to local storage:", e);
      
      const updatedUsers = users.map(u => u.id === userId ? updatedUser : u);
      setUsers(updatedUsers);
      localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
      
      if (currentUser && currentUser.id === userId) {
        setCurrentUser(updatedUser);
      }

      const updatedTxs = [manualTx, ...transactions];
      setTransactions(updatedTxs);
      localStorage.setItem('gom_transactions', JSON.stringify(updatedTxs));
    }
  };

  const addRechargeAccount = async (bank: string, accName: string, accNo: string) => {
    const newAcc: RechargeAccount = {
      id: generateId('ACC'),
      bank,
      accName,
      accNo: accNo.trim()
    };
    try {
      await fetch('/api/recharge-accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newAcc)
      });
      await logAudit('ADMIN', 'ADMIN', 'ADD_RECHARGE_ACCOUNT', `Added recharge bank account: ${bank} - ${accNo}`);
    } catch (e) {
      console.error("Error adding recharge account, falling back to local storage:", e);
      const updatedAccs = [...rechargeAccounts, newAcc];
      setRechargeAccounts(updatedAccs);
      localStorage.setItem('gom_recharge_accounts', JSON.stringify(updatedAccs));
    }
  };

  const updateRechargeAccount = async (id: string, bank: string, accName: string, accNo: string) => {
    const acc = rechargeAccounts.find(a => a.id === id);
    if (!acc) return;
    const updatedAcc = { ...acc, bank, accName, accNo: accNo.trim() };
    try {
      await fetch('/api/recharge-accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedAcc)
      });
      await logAudit('ADMIN', 'ADMIN', 'UPDATE_RECHARGE_ACCOUNT', `Updated recharge bank account: ${bank} - ${accNo}`);
    } catch (e) {
      console.error("Error updating recharge account, falling back to local storage:", e);
      const updatedAccs = rechargeAccounts.map(a => a.id === id ? updatedAcc : a);
      setRechargeAccounts(updatedAccs);
      localStorage.setItem('gom_recharge_accounts', JSON.stringify(updatedAccs));
    }
  };

  const deleteRechargeAccount = async (id: string) => {
    const acc = rechargeAccounts.find(a => a.id === id);
    if (!acc) return;
    try {
      await fetch('/api/recharge-accounts/' + id, { method: 'DELETE' });
      await logAudit('ADMIN', 'ADMIN', 'DELETE_RECHARGE_ACCOUNT', `Deleted recharge bank account: ${acc.bank} - ${acc.accNo}`);
    } catch (e) {
      console.error("Error deleting recharge account, falling back to local storage:", e);
      const updatedAccs = rechargeAccounts.filter(a => a.id !== id);
      setRechargeAccounts(updatedAccs);
      localStorage.setItem('gom_recharge_accounts', JSON.stringify(updatedAccs));
    }
  };

  const updateBankLogo = async (bankKey: string, logoUrl: string) => {
    try {
      const updatedLogos = { ...bankLogos, [bankKey]: logoUrl };
      setBankLogos(updatedLogos);
      localStorage.setItem('gom_bank_logos', JSON.stringify(updatedLogos));
      
      await fetch('/api/system-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bankLogos: updatedLogos })
      });
      await logAudit('ADMIN', 'ADMIN', 'UPDATE_BANK_LOGO', `Updated bank logo for key ${bankKey}`);
    } catch (e) {
      console.error("Error updating bank logo in database:", e);
    }
  };

  const updateMarketplaceLogo = async (marketKey: string, logoUrl: string) => {
    try {
      const updatedLogos = { ...marketplaceLogos, [marketKey]: logoUrl };
      setMarketplaceLogos(updatedLogos);
      localStorage.setItem('gom_marketplace_logos', JSON.stringify(updatedLogos));
      
      await fetch('/api/system-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ marketplaceLogos: updatedLogos })
      });
      await logAudit('ADMIN', 'ADMIN', 'UPDATE_MARKET_LOGO', `Updated marketplace logo for key ${marketKey}`);
    } catch (e) {
      console.error("Error updating marketplace logo in database:", e);
    }
  };

  const deleteBankLogo = async (bankKey: string) => {
    try {
      const defaultUrl = DEFAULT_BANK_LOGOS[bankKey] || '';
      const updatedLogos = { ...bankLogos, [bankKey]: defaultUrl };
      setBankLogos(updatedLogos);
      localStorage.setItem('gom_bank_logos', JSON.stringify(updatedLogos));
      
      await fetch('/api/system-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bankLogos: updatedLogos })
      });
      await logAudit('ADMIN', 'ADMIN', 'DELETE_BANK_LOGO', `Reset bank logo for key ${bankKey} to default`);
    } catch (e) {
      console.error("Error resetting bank logo in database:", e);
    }
  };

  const deleteMarketplaceLogo = async (marketKey: string) => {
    try {
      const defaultUrl = DEFAULT_MARKETPLACE_LOGOS[marketKey] || '';
      const updatedLogos = { ...marketplaceLogos, [marketKey]: defaultUrl };
      setMarketplaceLogos(updatedLogos);
      localStorage.setItem('gom_marketplace_logos', JSON.stringify(updatedLogos));
      
      await fetch('/api/system-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ marketplaceLogos: updatedLogos })
      });
      await logAudit('ADMIN', 'ADMIN', 'DELETE_MARKET_LOGO', `Reset marketplace logo for key ${marketKey} to default`);
    } catch (e) {
      console.error("Error resetting marketplace logo in database:", e);
    }
  };

  const factoryReset = async () => {
    try {
      if (currentUser) {
        await fetch('/api/factory-reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: currentUser.id })
        });
      }
      
      // Update local storage selectively so the session is preserved (no logout)
      if (currentUser) {
        const updatedCurrentUser = {
          ...currentUser,
          walletBalance: 0,
          welcomeBonus: 0,
          totalEarnings: 0,
          currentOrderIndex: 0,
          completedOrderIds: [],
          lastOrderCompletedAt: undefined
        };
        localStorage.setItem('gom_current_user', JSON.stringify(updatedCurrentUser));
        
        // Update users array in local storage
        const savedUsers = localStorage.getItem('gom_users');
        if (savedUsers) {
          try {
            const parsedUsers = JSON.parse(savedUsers) as User[];
            const updatedUsers = parsedUsers.map(u => u.id === currentUser.id ? updatedCurrentUser : u);
            localStorage.setItem('gom_users', JSON.stringify(updatedUsers));
          } catch (err) {
            console.error(err);
          }
        }
      }

      // Filter out current user's records from local storage states
      const savedTxs = localStorage.getItem('gom_transactions');
      if (savedTxs) {
        try {
          const parsed = JSON.parse(savedTxs) as Transaction[];
          const updated = parsed.filter(tx => tx.userId !== currentUser?.id);
          localStorage.setItem('gom_transactions', JSON.stringify(updated));
        } catch (err) { console.error(err); }
      }

      const savedSupport = localStorage.getItem('gom_support');
      if (savedSupport) {
        try {
          const parsed = JSON.parse(savedSupport) as SupportMessage[];
          const updated = parsed.filter(msg => msg.userId !== currentUser?.id);
          localStorage.setItem('gom_support', JSON.stringify(updated));
        } catch (err) { console.error(err); }
      }

      const savedLogs = localStorage.getItem('gom_audit_logs');
      if (savedLogs) {
        try {
          const parsed = JSON.parse(savedLogs) as AuditLog[];
          const updated = parsed.filter(log => log.userId !== currentUser?.id);
          localStorage.setItem('gom_audit_logs', JSON.stringify(updated));
        } catch (err) { console.error(err); }
      }
      
      window.location.reload();
    } catch (e) {
      console.error("Error resetting own account:", e);
    }
  };

  const adminChangeUserPassword = async (userId: string, newPasswordPlain: string): Promise<{ success: boolean; message: string }> => {
    const userToUpdate = users.find(u => u.id === userId);
    if (!userToUpdate) {
      return { success: false, message: 'User not found.' };
    }
    try {
      const hashed = await hashPassword(newPasswordPlain);
      const updatedUser = {
        ...userToUpdate,
        passwordHash: hashed
      };

      // Always update local state first to guarantee instant response regardless of database connectivity/quota
      const updatedUsers = users.map(u => u.id === userId ? updatedUser : u);
      setUsers(updatedUsers);
      localStorage.setItem('gom_users', JSON.stringify(updatedUsers));

      if (currentUser && currentUser.id === userId) {
        setCurrentUser(updatedUser);
        localStorage.setItem('gom_current_user', JSON.stringify(updatedUser));
      }

      try {
        await fetch('/api/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updatedUser)
        });
        await logAudit('ADMIN', 'ADMIN', 'ADMIN_CHANGE_PASSWORD', `Admin updated password for User ID ${userId}`);
      } catch (dbErr: any) {
        console.warn("[Admin Password Change] Database write failed, saved locally:", dbErr);
        return { success: true, message: 'User password changed successfully (Offline Fallback).' };
      }

      return { success: true, message: 'User password successfully changed.' };
    } catch (e: any) {
      console.error("Error updating user password as admin:", e);
      return { success: false, message: e.message || 'Failed to update user password.' };
    }
  };

  const adminDeleteUser = async (userId: string): Promise<{ success: boolean; message: string }> => {
    const userToDelete = users.find(u => u.id === userId);
    if (!userToDelete) {
      return { success: false, message: 'User not found.' };
    }

    // Update state first
    const updatedUsers = users.filter(u => u.id !== userId);
    setUsers(updatedUsers);
    localStorage.setItem('gom_users', JSON.stringify(updatedUsers));

    // If deleted current user, log them out
    if (currentUser && currentUser.id === userId) {
      logout();
    }

    try {
      // Delete user document
      await fetch('/api/users/' + userId, { method: 'DELETE' });
      await logAudit('ADMIN', 'ADMIN', 'ADMIN_DELETE_USER', `Admin deleted User ID ${userId} (Phone: ${userToDelete.phoneNumber})`);
    } catch (e: any) {
      console.warn("[Admin Delete User] Database delete failed, deleted locally:", e);
      return { success: true, message: 'User deleted successfully (Offline Fallback).' };
    }

    return { success: true, message: 'User deleted successfully.' };
  };

  const adminUpdateUserStage = async (userId: string, newStage: number): Promise<{ success: boolean; message: string }> => {
    const userToUpdate = users.find(u => u.id === userId);
    if (!userToUpdate) {
      return { success: false, message: 'User not found.' };
    }

    // Convert newStage (1 to 15) to currentOrderIndex (0 to 14)
    const newIndex = Math.max(0, Math.min(14, newStage - 1));
    
    // Ensure completedOrderIds contains all levels completed up to newIndex
    const completedOrderIds: number[] = [];
    for (let i = 1; i <= newIndex; i++) {
      completedOrderIds.push(i);
    }

    // Calculate simulated costs and balances for the user using existing locked costs
    const existingLocked = userToUpdate.lockedOrderCosts || {};
    const { simulatedCosts, simulatedRewards } = getSimulatedCostAndBalanceForUser(userId, productCosts, existingLocked);
    const orderCost = simulatedCosts[newStage] || 0;

    // Use orderCost as the new wallet balance
    const newBalance = orderCost;

    // Sum of rewards for completed orders (1 to newStage - 1)
    let totalEarnings = 0;
    const r2 = (n: number) => Math.round(n * 100) / 100;

    // Build updated locked order costs
    const updatedLockedCosts = { ...existingLocked };
    for (let k = 1; k <= newStage; k++) {
      const cost = simulatedCosts[k] || 0;
      const reward = (simulatedRewards as any)?.[k] || 0;
      updatedLockedCosts[k] = { materialCost: cost, reward };
    }

    for (let i = 1; i <= newIndex; i++) {
      const reward = (simulatedRewards as any)?.[i] || 0;
      totalEarnings = r2(totalEarnings + reward);
    }

    const updatedUser = {
      ...userToUpdate,
      currentOrderIndex: newIndex,
      completedOrderIds,
      walletBalance: newBalance,
      totalEarnings: totalEarnings,
      lockedOrderCosts: updatedLockedCosts
    };

    // Update local state first
    const updatedUsers = users.map(u => u.id === userId ? updatedUser : u);
    setUsers(updatedUsers);
    localStorage.setItem('gom_users', JSON.stringify(updatedUsers));

    if (currentUser && currentUser.id === userId) {
      setCurrentUser(updatedUser);
      localStorage.setItem('gom_current_user', JSON.stringify(updatedUser));
    }

    try {
      await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedUser)
      });
      await logAudit('ADMIN', 'ADMIN', 'ADMIN_UPDATE_STAGE', `Admin updated task stage for User ID ${userId} to Level ${newStage}. Balance updated to ${newBalance} ETB and total earnings to ${totalEarnings} ETB.`);
    } catch (e: any) {
      console.warn("[Admin Stage Update] Database write failed, saved locally:", e);
      return { success: true, message: `Successfully updated user stage to Level ${newStage} and balance to ${newBalance} ETB (Offline Fallback).` };
    }

    return { success: true, message: `Successfully updated user stage to Level ${newStage} and balance to ${newBalance} ETB.` };
  };

  // ==========================================
  // OFFLINE RECHARGE CODE VERIFICATION SYSTEM
  // ==========================================
  const [usedCodes, setUsedCodes] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('gom_used_verification_codes');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  const [adminGeneratedCodes, setAdminGeneratedCodes] = useState<any[]>(() => {
    try {
      const saved = localStorage.getItem('gom_generated_codes');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  const [adminGiftCodes, setAdminGiftCodes] = useState<AdminGiftCode[]>(() => {
    try {
      const saved = localStorage.getItem('gom_admin_gift_codes');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  const [unlockCodes, setUnlockCodes] = useState<UnlockCode[]>(() => {
    try {
      const saved = localStorage.getItem('gom_unlock_codes');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  const generateOfflineRechargeCode = (
    phone: string,
    amount: number,
    reference: string,
    expiryMinutes: number
  ) => {
    const adminPasswordHash = "2b03c89806148889482ecec643b5d0e5fcf3b7b7c87ae5d8b6bfa34e84e1768a";
    const code = generateVerificationCode(phone, amount, reference, expiryMinutes, adminPasswordHash);
    if (!code) {
      return { success: false, message: 'Failed to generate cryptographically signed code.' };
    }

    const newCodeRecord = {
      code,
      phone,
      amount,
      reference,
      expiryTime: new Date(Date.now() + expiryMinutes * 60 * 1000).toISOString(),
      createdAt: new Date().toISOString()
    };

    const updatedCodes = [newCodeRecord, ...adminGeneratedCodes];
    setAdminGeneratedCodes(updatedCodes);
    localStorage.setItem('gom_generated_codes', JSON.stringify(updatedCodes));

    // Sync with PostgreSQL backend safely
    (async () => {
      try {
        await fetch('/api/recharge-codes/generated', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ generatedCodes: updatedCodes })
        });
      } catch (err: any) {
        console.warn('Syncing generated codes to server skipped (offline mode):', err?.message || err);
      }
    })();

    return { success: true, code, message: 'Recharge verification code generated successfully.' };
  };

  const verifyRechargeOffline = async (txId: string, code: string) => {
    const tx = transactions.find(t => t.id === txId);
    if (!tx || tx.status !== 'pending') {
      return { success: false, message: 'Recharge record not found or already processed.' };
    }

    const normalizeBase36 = (str: string): string => {
      return (str || '').replace(/[^A-Z0-9]/gi, '').toUpperCase()
        .replace(/O/g, '0')
        .replace(/I/g, '1')
        .replace(/L/g, '1');
    };

    const normalizedCode = normalizeBase36(code);
    const usedCodesNormalized = usedCodes.map(c => normalizeBase36(c));
    if (usedCodesNormalized.includes(normalizedCode)) {
      return { success: false, message: 'This verification code has already been used.' };
    }

    // Direct cache lookup fallback: check if this code was generated by the admin for this amount
    let isCodeVerified = false;
    let isCodeExpired = false;
    let decodedExpiryDate: Date | null = null;

    const matchedCacheRecord = adminGeneratedCodes.find(c => {
      const savedCodeNorm = normalizeBase36(c.code || '');
      if (savedCodeNorm !== normalizedCode) return false;
      
      // Check if amount matches roughly
      const cachedAmount = Math.round(parseFloat(c.amount));
      const txAmount = Math.round(parseFloat(tx.amount as any));
      return cachedAmount === txAmount;
    });

    if (matchedCacheRecord) {
      isCodeVerified = true;
      if (matchedCacheRecord.expiryTime) {
        const expiryDateObj = new Date(matchedCacheRecord.expiryTime);
        decodedExpiryDate = expiryDateObj;
        isCodeExpired = Date.now() > expiryDateObj.getTime();
      }
    } else {
      // Cryptographic verification if not in cache or if cache list was not synced
      const check = verifyVerificationCode(code, tx.userPhone, tx.amount, tx.accountNumberOrRef || '');
      isCodeVerified = check.valid;
      isCodeExpired = check.expired;
      decodedExpiryDate = check.expiryDate;
    }

    if (!isCodeVerified) {
      return { success: false, message: 'Cryptographic signature mismatch or invalid verification code.' };
    }

    if (isCodeExpired) {
      return { success: false, message: 'This verification code has expired.' };
    }

    try {
      // Mark code as used globally
      const updatedUsed = [...usedCodes, normalizedCode];
      setUsedCodes(updatedUsed);
      localStorage.setItem('gom_used_verification_codes', JSON.stringify(updatedUsed));

      // Sync with PostgreSQL backend
      await fetch('/api/recharge-codes/used', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: normalizedCode })
      }).catch(err => console.error('Error syncing used code with server:', err));

      // Helper for atomic local storage and UI state updates
      const applyAtomicLocalRechargeApproval = () => {
        // 1. Read the approved recharge amount.
        const approvedAmount = Number(tx.amount);

        // 2. Read the current wallet balance from local encrypted storage.
        let currentBalance = 0;
        let currentUserObj: User | null = null;
        const storedCurrentUser = localStorage.getItem('gom_current_user');
        if (storedCurrentUser) {
          try {
            currentUserObj = JSON.parse(storedCurrentUser);
            if (currentUserObj) {
              currentBalance = Number(currentUserObj.walletBalance) || 0;
            }
          } catch (e) {
            console.error("Error parsing current user from encrypted storage:", e);
          }
        }

        if (!currentUserObj && currentUser) {
          currentUserObj = { ...currentUser };
          currentBalance = Number(currentUserObj.walletBalance) || 0;
        }

        // 3. Add the approved recharge amount to the current balance.
        const updatedBalance = currentBalance + approvedAmount;

        // 4. Save the updated balance back to local storage.
        if (currentUserObj) {
          currentUserObj.walletBalance = updatedBalance;
          localStorage.setItem('gom_current_user', JSON.stringify(currentUserObj));
        }

        // Sync gom_users list in local storage
        let updatedUsersList: User[] = users;
        const storedUsers = localStorage.getItem('gom_users');
        if (storedUsers) {
          try {
            const parsedUsers = JSON.parse(storedUsers);
            if (Array.isArray(parsedUsers)) {
              let found = false;
              updatedUsersList = parsedUsers.map(u => {
                if (u.id === tx.userId) {
                  found = true;
                  return { ...u, walletBalance: updatedBalance };
                }
                return u;
              });
              if (!found && currentUserObj) {
                updatedUsersList.push(currentUserObj);
              }
              localStorage.setItem('gom_users', JSON.stringify(updatedUsersList));
            }
          } catch (e) {
            console.error("Error parsing users list from local storage:", e);
          }
        } else {
          const userToUpdate = users.find(u => u.id === tx.userId);
          const updatedUserObj = userToUpdate ? { ...userToUpdate, walletBalance: updatedBalance } : currentUserObj;
          if (updatedUserObj) {
            updatedUsersList = users.map(u => u.id === tx.userId ? updatedUserObj! : u);
            localStorage.setItem('gom_users', JSON.stringify(updatedUsersList));
          }
        }

        // 5. Update the recharge status to Approved and 6. Record the transaction in the wallet history
        const normalizedRef = tx.accountNumberOrRef ? tx.accountNumberOrRef.trim().toUpperCase() : null;
        let updatedTxsList: Transaction[] = transactions;
        const storedTxs = localStorage.getItem('gom_transactions');
        const updateTxItem = (t: any) => {
          if (t.id === txId) return { ...t, status: 'approved' as const };
          if (tx.type === 'recharge' && normalizedRef && t.userId === tx.userId && t.type === 'recharge' && t.accountNumberOrRef && t.accountNumberOrRef.trim().toUpperCase() === normalizedRef) {
            return { ...t, status: 'approved' as const };
          }
          return t;
        };

        if (storedTxs) {
          try {
            const parsedTxs = JSON.parse(storedTxs);
            if (Array.isArray(parsedTxs)) {
              updatedTxsList = parsedTxs.map(updateTxItem);
              localStorage.setItem('gom_transactions', JSON.stringify(updatedTxsList));
            }
          } catch (e) {
            console.error("Error parsing transactions list from local storage:", e);
          }
        } else {
          updatedTxsList = transactions.map(updateTxItem);
          localStorage.setItem('gom_transactions', JSON.stringify(updatedTxsList));
        }

        // 7. Refresh the wallet UI immediately so the new balance is displayed
        if (currentUserObj) {
          setRawCurrentUser(currentUserObj);
        }
        setUsers(updatedUsersList);
        setTransactions(updatedTxsList);

        return { updatedUsersList, updatedTxsList };
      };

      // Perform atomic local state update immediately
      applyAtomicLocalRechargeApproval();

      // Update in PostgreSQL database synchronously by hitting the status update endpoint
      const res = await fetch(`/api/transactions/${txId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'approved', tx })
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'Failed to approve transaction on backend server.');
      }

      const data = await res.json();
      if (data.success) {
        if (data.users) {
          // Robust merging to prevent any state reversion or loss of local updates
          setUsers(prevUsers => {
            const merged = prevUsers.map(lu => {
              const su = data.users.find((u: any) => u.id === lu.id);
              if (su) {
                const finalBal = Math.max(Number(lu.walletBalance || 0), Number(su.walletBalance || 0));
                const finalOrders = Array.from(new Set([
                  ...(lu.completedOrderIds || []),
                  ...(su.completedOrderIds || [])
                ])).sort((a, b) => a - b);
                return {
                  ...lu,
                  ...su,
                  walletBalance: finalBal,
                  completedOrderIds: finalOrders
                };
              }
              return lu;
            });
            
            // Append missing remote users
            data.users.forEach((su: any) => {
              if (!merged.some(lu => lu.id === su.id)) {
                merged.push(su);
              }
            });

            localStorage.setItem('gom_users', JSON.stringify(merged));
            
            // Also update current user if found in merged list
            if (currentUser) {
              const updatedMe = merged.find(u => u.id === currentUser.id);
              if (updatedMe) {
                setRawCurrentUser(updatedMe);
                localStorage.setItem('gom_current_user', JSON.stringify(updatedMe));
              }
            }
            return merged;
          });
        }
        if (data.transactions) {
          setTransactions(data.transactions);
          localStorage.setItem('gom_transactions', JSON.stringify(data.transactions));
        }
      }

      await logAudit(tx.userId, tx.userPhone, 'OFFLINE_RECHARGE_VERIFY', `Successfully verified offline code ${code} for deposit of ${tx.amount} ETB. Ref: ${tx.accountNumberOrRef}`);

      return { success: true, message: 'Recharge Approved Successfully' };
    } catch (e: any) {
      console.error("Error in verifyRechargeOffline, falling back to local storage:", e);

      // Fallback local state update
      const updatedUsed = [...usedCodes, normalizedCode];
      setUsedCodes(updatedUsed);
      localStorage.setItem('gom_used_verification_codes', JSON.stringify(updatedUsed));

      // Try to sync with backend even in fallback
      fetch('/api/recharge-codes/used', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: normalizedCode })
      }).catch(() => {});

      // Apply the precise atomic updates on local storage in fallback
      // 1. Read approved amount
      const approvedAmount = Number(tx.amount);

      // 2. Read balance from encrypted storage
      let currentBalance = 0;
      let currentUserObj: User | null = null;
      const storedCurrentUser = localStorage.getItem('gom_current_user');
      if (storedCurrentUser) {
        try {
          currentUserObj = JSON.parse(storedCurrentUser);
          if (currentUserObj) {
            currentBalance = Number(currentUserObj.walletBalance) || 0;
          }
        } catch (err) {
          console.error("Error parsing current user in fallback:", err);
        }
      }

      if (!currentUserObj && currentUser) {
        currentUserObj = { ...currentUser };
        currentBalance = Number(currentUserObj.walletBalance) || 0;
      }

      // 3. Add approved recharge amount to current balance
      const updatedBalance = currentBalance + approvedAmount;

      // 4. Save updated balance to local storage
      if (currentUserObj) {
        currentUserObj.walletBalance = updatedBalance;
        localStorage.setItem('gom_current_user', JSON.stringify(currentUserObj));
      }

      // Sync user inside gom_users array in local storage
      let updatedUsersList: User[] = users;
      const storedUsers = localStorage.getItem('gom_users');
      if (storedUsers) {
        try {
          const parsedUsers = JSON.parse(storedUsers);
          if (Array.isArray(parsedUsers)) {
            let found = false;
            updatedUsersList = parsedUsers.map(u => {
              if (u.id === tx.userId) {
                found = true;
                return { ...u, walletBalance: updatedBalance };
              }
              return u;
            });
            if (!found && currentUserObj) {
              updatedUsersList.push(currentUserObj);
            }
            localStorage.setItem('gom_users', JSON.stringify(updatedUsersList));
          }
        } catch (err) {
          console.error("Error parsing users list in fallback:", err);
        }
      } else {
        const userToUpdate = users.find(u => u.id === tx.userId);
        const updatedUserObj = userToUpdate ? { ...userToUpdate, walletBalance: updatedBalance } : currentUserObj;
        if (updatedUserObj) {
          updatedUsersList = users.map(u => u.id === tx.userId ? updatedUserObj! : u);
          localStorage.setItem('gom_users', JSON.stringify(updatedUsersList));
        }
      }

      // 5. Update transaction status and 6. Record transaction in history
      let updatedTxsList: Transaction[] = transactions;
      const storedTxs = localStorage.getItem('gom_transactions');
      if (storedTxs) {
        try {
          const parsedTxs = JSON.parse(storedTxs);
          if (Array.isArray(parsedTxs)) {
            updatedTxsList = parsedTxs.map(t => t.id === txId ? { ...t, status: 'approved' as const } : t);
            localStorage.setItem('gom_transactions', JSON.stringify(updatedTxsList));
          }
        } catch (err) {
          console.error("Error parsing transactions list in fallback:", err);
        }
      } else {
        updatedTxsList = transactions.map(t => t.id === txId ? { ...t, status: 'approved' as const } : t);
        localStorage.setItem('gom_transactions', JSON.stringify(updatedTxsList));
      }

      // 7. Refresh wallet UI immediately so the new balance is displayed
      if (currentUserObj) {
        setRawCurrentUser(currentUserObj);
      }
      setUsers(updatedUsersList);
      setTransactions(updatedTxsList);

      await logAudit(tx.userId, tx.userPhone, 'OFFLINE_RECHARGE_VERIFY', `Successfully verified offline code ${code} for deposit of ${tx.amount} ETB. Ref: ${tx.accountNumberOrRef} (Offline Fallback)`);

      return { success: true, message: 'Recharge Approved Successfully (Offline Fallback)' };
    }
  };

  const submitWithdrawalTax = async (txId: string, taxRef: string, taxScreenshot?: string) => {
    try {
      const res = await fetch(`/api/transactions/${txId}/tax-payment`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taxRef, taxScreenshot })
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'Failed to submit tax payment info on server.');
      }

      const data = await res.json();
      
      let updatedTxsList: Transaction[] = transactions;
      if (data.transactions) {
        updatedTxsList = data.transactions;
      } else {
        updatedTxsList = transactions.map(t => 
          t.id === txId 
            ? { ...t, taxRef, taxScreenshot, status: 'tax_submitted' as const } 
            : t
        );
      }
      setTransactions(updatedTxsList);
      localStorage.setItem('gom_transactions', JSON.stringify(updatedTxsList));

      await logAudit(currentUser?.id || 'SYSTEM', currentUser?.phoneNumber || 'SYSTEM', 'WITHDRAW_TAX_SUBMIT', `Submitted tax payment reference ${taxRef} for transaction ${txId}.`);

      return { success: true, message: 'Tax payment info submitted successfully! Pending verification.' };
    } catch (e: any) {
      console.error("Error in submitWithdrawalTax:", e);
      const updatedTxsList = transactions.map(t => 
        t.id === txId 
          ? { ...t, taxRef, taxScreenshot, status: 'tax_submitted' as const } 
          : t
      );
      setTransactions(updatedTxsList);
      localStorage.setItem('gom_transactions', JSON.stringify(updatedTxsList));
      return { success: true, message: 'Tax payment info submitted locally (Offline Fallback).' };
    }
  };

  const verifyWithdrawalOffline = async (txId: string, code: string) => {
    const tx = transactions.find(t => t.id === txId);
    if (!tx || tx.type !== 'withdraw') {
      return { success: false, message: 'Withdrawal transaction not found.' };
    }

    const normalizeBase36 = (str: string): string => {
      return (str || '').replace(/[^A-Z0-9]/gi, '').toUpperCase()
        .replace(/O/g, '0')
        .replace(/I/g, '1')
        .replace(/L/g, '1');
    };

    const normalizedCode = normalizeBase36(code);
    const usedCodesNormalized = usedCodes.map(c => normalizeBase36(c));
    if (usedCodesNormalized.includes(normalizedCode)) {
      return { success: false, message: 'This verification code has already been used.' };
    }

    let isCodeVerified = false;
    let isCodeExpired = false;

    const matchedCacheRecord = adminGeneratedCodes.find(c => {
      const savedCodeNorm = normalizeBase36(c.code || '');
      if (savedCodeNorm !== normalizedCode) return false;
      
      const cachedAmount = Math.round(parseFloat(c.amount));
      const txAmount = Math.round(parseFloat(tx.amount as any));
      return cachedAmount === txAmount;
    });

    if (matchedCacheRecord) {
      isCodeVerified = true;
      if (matchedCacheRecord.expiryTime) {
        const expiryDateObj = new Date(matchedCacheRecord.expiryTime);
        isCodeExpired = Date.now() > expiryDateObj.getTime();
      }
    } else {
      const check = verifyVerificationCode(code, tx.userPhone, tx.amount, tx.taxRef || '');
      isCodeVerified = check.valid;
      isCodeExpired = check.expired;
    }

    if (!isCodeVerified) {
      return { success: false, message: 'Cryptographic signature mismatch or invalid verification code.' };
    }

    if (isCodeExpired) {
      return { success: false, message: 'This verification code has expired.' };
    }

    try {
      const updatedUsed = [...usedCodes, normalizedCode];
      setUsedCodes(updatedUsed);
      localStorage.setItem('gom_used_verification_codes', JSON.stringify(updatedUsed));

      // 1. Try server-side endpoint /api/transactions/verify-tax
      const verifyRes = await fetch('/api/transactions/verify-tax', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          txId,
          code: normalizedCode,
          userPhone: tx.userPhone,
          userId: tx.userId,
        })
      });

      if (verifyRes.ok) {
        const data = await verifyRes.json();
        if (data.users) {
          setUsers(data.users);
          const updatedMe = data.users.find((u: any) => u.id === currentUser?.id);
          if (updatedMe) {
            setRawCurrentUser(updatedMe);
            localStorage.setItem('gom_current_user', JSON.stringify(updatedMe));
          }
        } else if (data.user && currentUser?.id === data.user.id) {
          setRawCurrentUser(data.user);
          localStorage.setItem('gom_current_user', JSON.stringify(data.user));
        }
        if (data.transactions) {
          setTransactions(data.transactions);
          localStorage.setItem('gom_transactions', JSON.stringify(data.transactions));
        }
        await logAudit(tx.userId, tx.userPhone, 'WITHDRAW_TAX_VERIFY', `Successfully verified tax payment and approved withdrawal of ${tx.amount} ETB. Code: ${normalizedCode}`);
        return { success: true, message: data.message || 'Withdrawal approved successfully! Next round coming soon.' };
      }

      // Fallback if endpoint returns non-ok status
      await fetch('/api/recharge-codes/used', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: normalizedCode })
      }).catch(err => console.error('Error syncing used code with server:', err));

      const res = await fetch(`/api/transactions/${txId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'approved' })
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'Failed to approve withdrawal on backend server.');
      }

      const data = await res.json();
      
      let updatedTxsList: Transaction[] = transactions;
      if (data.transactions) {
        updatedTxsList = data.transactions;
      } else {
        updatedTxsList = transactions.map(t => t.id === txId ? { ...t, status: 'approved' as const } : t);
      }
      setTransactions(updatedTxsList);
      localStorage.setItem('gom_transactions', JSON.stringify(updatedTxsList));

      if (currentUser && currentUser.id === tx.userId) {
        const updatedMe = { ...currentUser, nextRoundLocked: false };
        setRawCurrentUser(updatedMe);
        localStorage.setItem('gom_current_user', JSON.stringify(updatedMe));
        
        // Save user state server-side
        await fetch('/api/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updatedMe),
        }).catch(() => {});
      }

      if (data.users) {
        setUsers(data.users);
      }

      await logAudit(tx.userId, tx.userPhone, 'WITHDRAW_TAX_VERIFY', `Successfully verified tax payment and approved withdrawal of ${tx.amount} ETB. FT Code: ${tx.taxRef}`);

      return { success: true, message: 'Withdrawal Approved Successfully!' };
    } catch (e: any) {
      console.error("Error in verifyWithdrawalOffline, falling back to local storage:", e);

      const updatedUsed = [...usedCodes, normalizedCode];
      setUsedCodes(updatedUsed);
      localStorage.setItem('gom_used_verification_codes', JSON.stringify(updatedUsed));

      const updatedTxsList = transactions.map(t => t.id === txId ? { ...t, status: 'approved' as const } : t);
      setTransactions(updatedTxsList);
      localStorage.setItem('gom_transactions', JSON.stringify(updatedTxsList));

      if (currentUser && currentUser.id === tx.userId) {
        const updatedMe = { ...currentUser, nextRoundLocked: false };
        setRawCurrentUser(updatedMe);
        localStorage.setItem('gom_current_user', JSON.stringify(updatedMe));
      }

      await logAudit(tx.userId, tx.userPhone, 'WITHDRAW_TAX_VERIFY', `Successfully verified tax payment and approved withdrawal of ${tx.amount} ETB. (Offline Fallback)`);

      return { success: true, message: 'Withdrawal Approved Successfully!' };
    }
  };

  const reactivateUserAccount = async (userId: string) => {
    try {
      const res = await fetch(`/api/users/${userId}/reactivate`, {
        method: 'POST',
      });
      if (res.ok) {
        const data = await res.json();
        if (data.users) {
          setUsers(data.users);
          const updatedMe = data.users.find((u: any) => u.id === currentUser?.id);
          if (updatedMe) {
            setRawCurrentUser(updatedMe);
            localStorage.setItem('gom_current_user', JSON.stringify(updatedMe));
          }
        }
        return { success: true, message: 'User reactivated for Next Round.' };
      }
    } catch (err) {
      console.error('Error reactivating user:', err);
    }
    // Local state update fallback
    const updatedUsers = users.map(u => u.id === userId ? {
      ...u,
      nextRoundLocked: false,
      whiteScreenLocked: false,
      currentOrderIndex: 0,
      completedOrderIds: [],
      lastOrderCompletedAt: undefined
    } : u);
    setUsers(updatedUsers);
    if (currentUser?.id === userId) {
      const updatedMe = { ...currentUser, nextRoundLocked: false, whiteScreenLocked: false, currentOrderIndex: 0, completedOrderIds: [], lastOrderCompletedAt: undefined };
      setRawCurrentUser(updatedMe);
      localStorage.setItem('gom_current_user', JSON.stringify(updatedMe));
      localStorage.removeItem('gom_white_screen_locked');
      if (currentUser.phoneNumber) localStorage.removeItem(`gom_white_screen_${currentUser.phoneNumber}`);
      localStorage.removeItem(`gom_white_screen_${currentUser.id}`);
      setIsWhiteScreenLockedState(false);
    }
    return { success: true, message: 'User reactivated locally for Next Round.' };
  };

  const adminCreateUser = async (phone: string, passwordPlain: string, initialBalance: number = 1500, referralCode?: string, role: 'admin' | 'user' = 'user', username?: string) => {
    try {
      const trimmedPhone = phone.trim();
      const cleanUsername = username ? username.trim() : undefined;
      const hashed = await hashPassword(passwordPlain);

      let res: Response | null = null;
      let data: any = null;
      try {
        res = await fetch('/api/admin/create-user', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phoneNumber: trimmedPhone,
            username: cleanUsername,
            passwordHash: hashed,
            initialBalance,
            referralCode,
            role,
            deviceId: `DEV-ACC-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`
          })
        });

        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          try {
            data = await res.json();
          } catch {
            data = null;
          }
        }
      } catch {
        // Offline or native APK without remote API base URL — fall through to local storage creation below
        res = null;
        data = null;
      }

      if (res && res.ok && data?.success) {
        if (data.users) {
          setUsers(data.users);
          try { localStorage.setItem('gom_users', JSON.stringify(data.users)); } catch (e) {}
        }
        if (data.user) {
          syncSavedAccount({ ...data.user, username: cleanUsername || data.user.username }, passwordPlain);
        }
        await fetchAllData();
        return { success: true, message: data.message || `Account for ${trimmedPhone} created successfully.`, user: data.user };
      }

      // If the account already exists (e.g. created on earlier submission), refresh data and treat as success
      if (data?.error && (data.error.includes('already exists') || data.error.includes('already registered'))) {
        await fetchAllData();
        const existing = users.find(u => isSamePhone(u.phoneNumber, trimmedPhone));
        if (existing) {
          syncSavedAccount(existing, passwordPlain);
        }
        return { 
          success: true, 
          message: `Account for ${trimmedPhone} already exists and is active in the directory.`, 
          user: existing 
        };
      }

      // If backend gave a standard validation/business error message
      if (data?.error) {
        return { success: false, message: data.error };
      }

      // Check local directory first before creating locally in offline/native APK mode
      const existingLocal = users.find(u => isSamePhone(u.phoneNumber, trimmedPhone));
      if (existingLocal) {
        syncSavedAccount(existingLocal, passwordPlain);
        return {
          success: true,
          message: `Account for ${trimmedPhone} already exists and is active in the directory.`,
          user: existingLocal
        };
      }

      // Resilient local/offline APK account creation
      const userId = `GOM-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
      const phoneDigits = trimmedPhone.replace(/[^0-9]/g, '');
      const suffix = phoneDigits.slice(-5) || userId.slice(-5);
      const inviteCode = `GOM${suffix}`;
      const startingBalance = Number(initialBalance ?? 1500);
      const newLocalUser: User = {
        id: userId,
        phoneNumber: trimmedPhone,
        username: cleanUsername,
        userName: cleanUsername,
        passwordHash: hashed,
        walletBalance: startingBalance,
        welcomeBonus: 1500,
        totalEarnings: 0,
        role: role || 'user',
        currentOrderIndex: 0,
        completedOrderIds: [],
        inviteCode,
        referredBy: referralCode || undefined,
        referralCount: 0,
        referralEarnings: 0,
        cycleProductOverrides: [],
        deviceId: `DEV-ACC-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
        nextRoundLocked: false,
        whiteScreenLocked: false,
        createdAt: new Date().toISOString()
      };

      setUsers(prev => {
        const next = [...prev.filter(u => !isSamePhone(u.phoneNumber, trimmedPhone)), newLocalUser];
        try { localStorage.setItem('gom_users', JSON.stringify(next)); } catch (e) {}
        return next;
      });
      syncSavedAccount(newLocalUser, passwordPlain);

      fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newLocalUser)
      }).catch(() => {});

      return { 
        success: true, 
        message: `Account for ${trimmedPhone} created successfully with ${startingBalance} ETB balance.`, 
        user: newLocalUser 
      };
    } catch (e: any) {
      console.error('Error in adminCreateUser:', e);
      return { success: false, message: e?.message || 'Failed to create account.' };
    }
  };

  return (
    <AppContext.Provider value={{
      currentUser,
      users,
      transactions,
      announcements,
      supportMessages,
      auditLogs,
      orders,
      scalingMultiplier,
      productCosts,
      systemReports,
      register,
      login,
      logout,
      savedAccounts,
      switchAccount,
      removeSavedAccount,
      resetPassword,
      activatePasskey,
      deactivatePasskey,
      checkPasskeyRecoveryEligibility,
      issueTemporaryPasswordAfterPasskey,
      updateAccountDetails,
      updateUsername,
      updateProfileImage,
      registerWithdrawalAccount,
      updateWithdrawalAccount: registerWithdrawalAccount,
      removeWithdrawalAccount,
      selectMaterialMethod,
      deposit,
      withdraw,
      adminGiftCodes,
      generateAdminGiftCode,
      deleteAdminGiftCode,
      redeemGiftCode,
      createGiftCard,
      unlockCodes,
      generateUnlockCode,
      redeemUnlockCode,
      deleteUnlockCode,
      generateOrderCode,
      redeemOrderCode,
      generateWhiteScreenCode,
      restoreUserAccess,
      revokeUnlockCode,
      isWhiteScreenLocked,
      toggleUserWhiteScreen,
      releaseWhiteScreen,
      approveTransaction,
      rejectTransaction,
      addToCart,
      submitOrder,
      resetOrderCycle,
      updateScalingMultiplier,
      updateProductCost,
      updateAllProductCosts,
      addAnnouncement,
      deleteAnnouncement,
      replyToSupport,
      addSupportTicket,
      adjustUserBalance,
      addRechargeAccount,
      updateRechargeAccount,
      deleteRechargeAccount,
      adminChangeUserPassword,
      adminDeleteUser,
      adminUpdateUserStage,
      adminCreateUser,
      isAdminDevice,
      usedCodes,
      adminGeneratedCodes,
      generateOfflineRechargeCode,
      verifyRechargeOffline,
      submitWithdrawalTax,
      verifyWithdrawalOffline,
      reactivateUserAccount,
      factoryReset,
      rechargeAccounts,
      language,
      setLanguage,
      currency,
      setCurrency,
      formatPrice,
      bankLogos,
      marketplaceLogos,
      updateBankLogo,
      updateMarketplaceLogo,
      deleteBankLogo,
      deleteMarketplaceLogo
    }}>
      {children}
    </AppContext.Provider>
  );
};
