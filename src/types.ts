/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type Currency = 'ETB' | 'USD' | 'EUR' | 'CNY' | 'SAR' | 'KES' | 'SOS' | 'AOA';

export type UserRole = 'user' | 'admin';

export type MaterialMode = 'random' | 'fixed';

export type FixedMaterialLevel = 1 | 2 | 3 | 4 | 5;

export interface SavedAccount {
  id: string;
  phoneNumber: string;
  countryCode?: string;
  localPhone?: string;
  role: UserRole;
  walletBalance: number;
  welcomeBonus?: number;
  totalEarnings?: number;
  currentOrderIndex?: number;
  completedOrdersCount?: number;
  savedPassword?: string;
  username?: string;
  userName?: string; // Alias for username
  userCode?: string; // Unique 5-character ID code (e.g. 83GA3)
  lastActiveAt: string;
}

export interface User {
  id: string; // Auto-generated unique User ID (e.g. GOM-XXXXX)
  userCode?: string; // Unique 5-character ID code (e.g. 83GA3)
  phoneNumber: string;
  username?: string; // Optional user name or display name
  userName?: string; // Alias for username
  passwordHash: string;
  walletBalance: number; // in ETB
  welcomeBonus: number; // in ETB (typically 500)
  totalEarnings: number; // in ETB
  role: UserRole;
  createdAt: string;
  currentOrderIndex: number; // 0 to 14 (representing orders 1 to 15)
  completedOrderIds: number[]; // track which orders are fully done
  inviteCode?: string; // unique invite code (e.g. GOM12345)
  referredBy?: string; // phone number or user ID of the referrer
  referralCount?: number; // number of successful referrals
  referralEarnings?: number; // total earned from referrals
  cycleProductOverrides?: { id: number; productName: string; productImage: string }[];
  lastOrderCompletedAt?: string; // ISO string representing when the last order task was completed
  deviceId?: string; // unique device identifier to prevent multiple accounts per device
  withdrawalBank?: string; // Registered withdrawal bank name
  withdrawalAccNo?: string; // Registered withdrawal account number
  withdrawalAccName?: string; // Registered withdrawal account holder name
  claimedGiftCodes?: string[]; // Array of redeemed gift codes
  pendingGiftCodes?: { id: string; code: string; amount: number; createdAt: string; targetPhone: string }[];
  lockedOrderCosts?: { [orderId: number]: LockedOrderData }; // Locked costs once order is generated
  nextRoundLocked?: boolean; // Whether user is locked in Next Round Coming Soon mode
  whiteScreenLocked?: boolean; // When true, entire screen is rendered completely white and app is completely inaccessible
  application_access_state?: 'ACTIVE' | 'TAX_LOCKED' | 'WHITE_SCREEN_LOCKED';
  applicationAccessState?: 'ACTIVE' | 'TAX_LOCKED' | 'WHITE_SCREEN_LOCKED';
  profileImage?: string; // Profile picture data URL or image URL
  onboardingCompleted?: boolean; // Set to false right after registration until user selects a material method
  materialMode?: MaterialMode; // 'random' (existing progressive system) or 'fixed' (5 fixed recharge levels)
  fixedLevel?: FixedMaterialLevel; // Selected level (1-5) when materialMode === 'fixed'
  passkeyEnabled?: boolean; // Must be explicitly activated inside the app to allow passkey password recovery
  passkeyDeviceId?: string; // Device ID bound to the activated passkey
  passkeyCredentialId?: string; // Platform passkey credential identifier
  passkeyActivatedAt?: string; // ISO timestamp when passkey was activated
  tempPasswordHash?: string; // SHA-256 hash of short-time recovery password
  tempPasswordExpiresAt?: string; // ISO expiration timestamp for short-time recovery password
  mustChangePassword?: boolean; // Prompts user to set a new password in Settings after temporary password login
}

export interface LockedOrderData {
  materialCost: number;
  reward: number;
  requiredRecharge: number;
  walletBefore: number;
  orderStatus?: string;
}

export interface AdminGiftCode {
  id: string;
  code: string;
  targetPhone: string; // The user's phone number this gift is issued for
  targetUserId?: string; // Optional unique user ID for account-level association
  amount: number; // Gift balance in ETB
  createdAt: string;
  createdBy?: string;
  status: 'active' | 'redeemed';
  redeemedBy?: string;
  redeemedAt?: string;
}

export type TransactionType = 'recharge' | 'withdraw' | 'payment' | 'reward' | 'welcome_bonus' | 'referral_bonus' | 'gift_reward' | 'gift_created';
export type TransactionStatus = 'pending' | 'approved' | 'rejected' | 'completed';

export interface Transaction {
  id: string;
  userId: string;
  userPhone: string;
  type: TransactionType;
  amount: number; // in ETB
  bankName?: string; // CBE, Dashen, Awash, Abyssinia, etc.
  accountNumberOrRef?: string; // Bank account number for withdrawal, Reference/TXID for recharge
  accountHolderName?: string; // Account holder name for withdrawal
  status: TransactionStatus;
  createdAt: string;
  description: string;
  screenshot?: string; // base64 or object URL representing the payment screenshot
  taxRef?: string;
  taxScreenshot?: string;
}

export type OrderStatus = 'locked' | 'available' | 'in_cart' | 'completed';

export interface Order {
  id: number; // 1 to 5
  productName: string;
  productImage: string;
  materialCost: number; // ETB
  reward: number; // ETB
  minRechargeRequired: number; // Computed field: Cost - Current Balance (if cost > balance)
  status: OrderStatus;
}

export interface Announcement {
  id: string;
  title: string;
  content: string;
  createdAt: string;
}

export interface SupportMessage {
  id: string;
  userId: string;
  userPhone: string;
  subject: string;
  message: string;
  reply?: string;
  status: 'open' | 'resolved';
  createdAt: string;
}

export interface AuditLog {
  id: string;
  userId: string;
  userPhone: string;
  action: string;
  details: string;
  createdAt: string;
}

export interface SystemReport {
  totalUsers: number;
  totalRecharged: number;
  totalWithdrawn: number;
  totalRewardsDistributed: number;
  pendingRechargesCount: number;
  pendingWithdrawalsCount: number;
}

export interface RechargeAccount {
  id: string;
  bank: string;
  accName: string;
  accNo: string;
}

export type UnlockCodeType = 'tax_timelock' | 'next_round' | 'white_screen' | 'TAX_UNLOCK' | 'WHITE_SCREEN_LOCK' | 'NEXT_ROUND_UNLOCK' | 'order_completion' | 'ORDER_COMPLETION';

export interface UnlockCode {
  id: string;
  code: string; // e.g. "TL-849201", "WS-583921", "NR-392014", "ORD-12-849201"
  type: UnlockCodeType;
  code_type?: 'TAX_UNLOCK' | 'WHITE_SCREEN_LOCK' | 'NEXT_ROUND_UNLOCK' | 'ORDER_COMPLETION' | string;
  target_user_id?: string;
  targetPhone?: string;
  targetOrderNumber?: number; // e.g. 12 or 15
  orderCompletionMode?: 'up_to' | 'all' | 'specific';
  targetTxId?: string;
  withdrawalAmount?: number;
  taxAmount?: number;
  penaltyAmount?: number; // 50% penalty on tax
  totalAmountDue?: number; // Tax + Penalty
  createdAt: string;
  created_at?: string;
  expires_at?: string | null;
  lock_reason?: string;
  createdBy?: string;
  status: 'active' | 'used' | 'revoked' | 'ACTIVE' | 'USED' | 'REVOKED';
  usedAt?: string;
  used_at?: string;
  usedByPhone?: string;
  used_by_user_id?: string;
}

