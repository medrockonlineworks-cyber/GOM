/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import { useApp, isSamePhone } from '../context/AppContext';
import { Transaction } from '../types';
import { useTranslation, formatUserPhoneId, formatPhoneNumbersInText, maskAccountNumber } from '../utils/translations';
import { getUserUniqueCode } from '../utils/security';
import { useAppUpdater } from '../context/UpdateContext';
import { useNotifications } from '../context/NotificationContext';
import { useRemoteImages } from '../context/RemoteImagesContext';
import { BankLogoBadge, RemoteIcon } from './RemoteImage';
import { motion, AnimatePresence } from 'motion/react';
import { 
  User as UserIcon, 
  Wallet, 
  History, 
  Headphones, 
  Settings, 
  LogOut, 
  ArrowUpRight, 
  ArrowDownLeft, 
  ChevronRight, 
  ChevronDown,
  ChevronUp,
  ShieldAlert, 
  X, 
  HelpCircle,
  Clock,
  CheckCircle2,
  AlertCircle,
  Send,
  MessageSquare,
  RefreshCw,
  Landmark,
  FileSpreadsheet,
  Gift,
  Copy,
  Users,
  ShieldCheck,
  Check,
  UploadCloud,
  Camera,
  Trash2,
  AlertTriangle,
  Image as ImageIcon,
  Edit3,
  Plus,
  Download,
  Bell,
  Fingerprint,
  Eye,
  EyeOff
} from 'lucide-react';

interface MyTabProps {
  rechargeModalOpen: boolean;
  setRechargeModalOpen: (open: boolean) => void;
  withdrawModalOpen: boolean;
  setWithdrawModalOpen: (open: boolean) => void;
  supportModalOpen: boolean;
  setSupportModalOpen: (open: boolean) => void;
  prefillRechargeAmount: number;
  onToggleAdminView?: (open: boolean) => void;
  autoOpenSettings?: boolean;
  onAutoOpenSettingsHandled?: () => void;
}

const compressImage = (base64Str: string, maxWidth = 800, maxHeight = 800): Promise<string> => {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.src = base64Str;
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let width = img.width;
      let height = img.height;
      if (width > height) {
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
      } else {
        if (height > maxHeight) {
          width = Math.round((width * maxHeight) / height);
          height = maxHeight;
        }
      }
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(base64Str);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.7);
      resolve(compressedDataUrl);
    };
    img.onerror = () => {
      resolve(base64Str);
    };
  });
};

const customVerifyT = {
  en: {
    verifyRecharge: 'Verify Recharge',
    amount: 'Amount:',
    bank: 'Bank:',
    reference: 'Reference:',
    approved: 'Successful',
    pending: 'Pending',
    adminVerifyCode: 'Admin Verification Code',
    enterSecureCode: 'Enter the secure code obtained from the admin (via Telegram/WhatsApp) to cryptographically validate the transaction offline.',
    close: 'Close',
    verifying: 'Verifying...',
    verifyCode: 'Verify Code',
    
    releaseWithdrawal: 'Release Withdrawal',
    withdrawalAmount: 'Withdrawal Amount:',
    taxDue: 'Tax Due (10%):',
    taxPaymentTimeLimit: 'Tax Payment Time:',
    taxPaymentTimeVal: '2 Hours Window',
    accountNo: 'Account Nº:',
    complete: 'Successful',
    approvalPending: 'Pending Verification',
    taxPending: 'Pending Withdrawal',
    taxPaymentRequired: '⚠️ Tax Payment Required',
    taxDesc: (amountStr: string) => `According to regulatory guidelines, a 10% release tax (${amountStr}) must be paid within the mandatory 2-hour window before releasing the transfer.`,
    payTo: 'Pay Release Tax To (CBE)',
    copyCbe: 'Copy CBE Account',
    copiedAlert: 'CBE account number copied to clipboard!',
    taxRefLabel: 'Tax Reference Number (FT Code)',
    taxScreenshotLabel: 'Tax Payment Screenshot (Optional)',
    clickToUpload: 'Click to upload or drag & drop',
    supportedImages: 'Supported images (PNG, JPG)',
    submitTaxProof: 'Submit Tax Proof',
    submitting: 'Submitting...',
    taxVerificationPending: '⏱️ Tax Verification Pending',
    taxVerificationPendingDesc: 'You have submitted your tax proof. Please enter the cryptographically signed verification code provided by the administrator to release the funds.',
    ftCode: 'FT Code:',
    taxReleaseCode: 'Tax Release Code',
    obtainSignCode: 'Obtain this sign code from the administrator once they verify your tax payment receipt.',
    releasing: 'Releasing...',
    refRequired: 'Tax reference FT code is required.',
    codeRequired: 'Verification code is required.'
  },
  pt: {
    verifyRecharge: 'Verificar Recarga',
    amount: 'Valor:',
    bank: 'Banco:',
    reference: 'Referência:',
    approved: 'Aprovado',
    pending: 'Pendente',
    adminVerifyCode: 'Código de Verificação do Admin',
    enterSecureCode: 'Insira o código seguro obtido com o administrador (via Telegram/WhatsApp) para validar a transação de forma criptográfica offline.',
    close: 'Fechar',
    verifying: 'Verificando...',
    verifyCode: 'Verificar Código',

    releaseWithdrawal: 'Liberar Retirada',
    withdrawalAmount: 'Valor da Retirada:',
    taxDue: 'Imposto (10%):',
    taxPaymentTimeLimit: 'Tempo de Pagamento da Taxa:',
    taxPaymentTimeVal: 'Janela de 2 Horas',
    accountNo: 'Nº Conta:',
    complete: 'Bem-sucedido',
    approvalPending: 'Aprovação Pendente',
    taxPending: 'Retirada Pendente',
    taxPaymentRequired: '⚠️ Pagamento de Taxa Requerido',
    taxDesc: (amountStr: string) => `De acordo com as diretrizes regulatórias, um imposto de liberação de 10% (${amountStr}) deve ser pago dentro da janela obrigatória de 2 horas antes de liberar a transferência.`,
    payTo: 'Pagar Taxa de Liberação para',
    copyCbe: 'Copiar Conta CBE',
    copiedAlert: 'Conta CBE copiada para a área de transferência!',
    taxRefLabel: 'Número de Referência da Taxa (FT Code)',
    taxScreenshotLabel: 'Comprovante de Pagamento da Taxa',
    clickToUpload: 'Clique para enviar ou arraste e solte',
    supportedImages: 'Imagens suportadas (PNG, JPG)',
    submitTaxProof: 'Enviar Comprovante',
    submitting: 'Enviando...',
    taxVerificationPending: '⏱️ Verificação de Taxa Pendente',
    taxVerificationPendingDesc: 'Você enviou o comprovante de pagamento de taxa. Forneça o código assinado criptograficamente gerado pelo administrador para validar a liberação.',
    ftCode: 'Código FT:',
    taxReleaseCode: 'Código de Liberação da Taxa',
    obtainSignCode: 'Obtenha este código de assinatura com o administrador após ele aprovar seu comprovante de pagamento.',
    releasing: 'Liberando...',
    refRequired: 'Código de referência da taxa é obrigatório.',
    codeRequired: 'Código de verificação é obrigatório.'
  },
  am: {
    verifyRecharge: 'ሪቻርጅ ማረጋገጫ',
    amount: 'የገንዘብ መጠን፦',
    bank: 'ባንክ፦',
    reference: 'ማጣቀሻ፦',
    approved: 'የተሳካ',
    pending: 'በመጠባበቅ ላይ',
    adminVerifyCode: 'የአስተዳዳሪ ማረጋገጫ ኮድ',
    enterSecureCode: 'ግብይቱን በአስተማማኝ ሁኔታ ከመስመር ውጭ ለማረጋገጥ ከአስተዳዳሪው (በቴሌግራም/ዋትስአፕ) ያገኙትን ደህንነቱ የተጠበቀ ኮድ ያስገቡ።',
    close: 'ዝጋ',
    verifying: 'በማረጋገጥ ላይ...',
    verifyCode: 'ኮድ አረጋግጥ',

    releaseWithdrawal: 'ገንዘብ ማውጣትን ፍቀድ',
    withdrawalAmount: 'የሚወጣው የገንዘብ መጠን፦',
    taxDue: 'የሚከፈለው ታክስ (10%)፦',
    taxPaymentTimeLimit: 'የታክስ ክፍያ ጊዜ፦',
    taxPaymentTimeVal: 'የ2 ሰዓታት ገደብ',
    accountNo: 'የአካውንት ቁጥር፦',
    complete: 'የተሳካ',
    approvalPending: 'ማረጋገጫ በመጠባበቅ ላይ',
    taxPending: 'በመጠባበቅ ላይ ያለ ማውጣት',
    taxPaymentRequired: '⚠️ የታክስ ክፍያ ያስፈልጋል',
    taxDesc: (amountStr: string) => `በመመሪያው መሰረት ዝውውሩን ከመልቀቅዎ በፊት 10% የመልቀቂያ ታክስ (${amountStr}) በተሰጠው የ2 ሰዓታት ገደብ ውስጥ መከፈል አለበት።`,
    payTo: 'የመልቀቂያ ታክሱን ለ (CBE) ይክፈሉ',
    copyCbe: 'የCBE አካውንት ኮፒ አድርግ',
    copiedAlert: 'የCBE አካውንት ቁጥር ኮፒ ተደርጓል!',
    taxRefLabel: 'የታክስ ማጣቀሻ ቁጥር (FT Code)',
    taxScreenshotLabel: 'የታክስ ክፍያ ቅጽበታዊ ገጽ እይታ',
    clickToUpload: 'ለመጫን ይጫኑ ወይም እዚህ ይጎትቱ',
    supportedImages: 'የሚደገፉ ምስሎች (PNG, JPG)',
    submitTaxProof: 'የታክስ ማረጋገጫ አስረክብ',
    submitting: 'በማስገባት ላይ...',
    taxVerificationPending: '⏱️ የታክስ ማረጋገጫ በመጠባበቅ ላይ',
    taxVerificationPendingDesc: 'የታክስ ማረጋገጫዎን አስገብተዋል። እባክዎ ገንዘቡን ለመልቀቅ በአስተዳዳሪው የተሰጠውን በምስጢር የተፈረመውን የማረጋገጫ ኮድ ያስገቡ።',
    ftCode: 'FT ኮድ፦',
    taxReleaseCode: 'የታክስ መልቀቂያ ኮድ',
    obtainSignCode: 'አስተዳዳሪው የታክስ ክፍያ ደረሰኝዎን ካረጋገጡ በኋላ ይህንን የፊርማ ኮድ ከእርሱ ያግኙ።',
    releasing: 'በመልቀቅ ላይ...',
    refRequired: 'የታክስ ማጣቀሻ FT ኮድ ያስፈልጋል።',
    codeRequired: 'የማረጋገጫ ኮድ ያስፈልጋል።'
  }
};

const getCustomVerifyT = (lang: string) => {
  return customVerifyT[lang as keyof typeof customVerifyT] || customVerifyT.en;
};

export const MyTab: React.FC<MyTabProps> = ({ 
  rechargeModalOpen, 
  setRechargeModalOpen, 
  withdrawModalOpen, 
  setWithdrawModalOpen, 
  supportModalOpen, 
  setSupportModalOpen,
  prefillRechargeAmount,
  onToggleAdminView,
  autoOpenSettings,
  onAutoOpenSettingsHandled
}) => {
  const { 
    currentUser, 
    transactions, 
    supportMessages, 
    logout, 
    factoryReset,
    language,
    updateAccountDetails,
    activatePasskey,
    deactivatePasskey,
    updateUsername,
    updateProfileImage,
    registerWithdrawalAccount,
    removeWithdrawalAccount,
    formatPrice,
    currency,
    verifyRechargeOffline,
    submitWithdrawalTax,
    verifyWithdrawalOffline,
    rechargeAccounts,
    redeemGiftCode,
    isAdminDevice
  } = useApp();

  const { t } = useTranslation(language);
  const cvt = getCustomVerifyT(language);
  const { currentVersion, isChecking: isCheckingUpdate, manualFeedback, checkManually } = useAppUpdater();
  const {
    permissionState: notifPermission,
    isGranted: notifGranted,
    isEnabled: notifEnabled,
    isNativeAndroid: isNotifNativeAndroid,
    toggleNotifications,
    openSettings: openNotifSettings,
    sendTestNotification,
  } = useNotifications();
  const [notifFeedback, setNotifFeedback] = useState<{ tone: 'success' | 'neutral'; message: string } | null>(null);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [passkeyFeedback, setPasskeyFeedback] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);
  const { getImageEntry: getRemoteImageEntry } = useRemoteImages();
  const [failedAccountBannerUrl, setFailedAccountBannerUrl] = useState<string | null>(null);

  const localT = {
    en: {
      accountSettings: 'Account Settings',
      phoneNumberLabel: 'Phone Number',
      newPasswordLabel: 'New Password',
      newPasswordPlaceholder: 'Leave blank to keep current password',
      profilePicture: 'Profile Photo',
      uploadPhoto: 'Upload Photo',
      changePhoto: 'Change Photo',
      removePhoto: 'Remove',
      photoHint: 'Click or drop JPG, PNG, or WebP',
      saveChanges: 'Save Changes',
      updating: 'Updating...',
      successUpdate: 'Account updated successfully!',
      emptyPhoneError: 'Phone number cannot be empty.',
      phoneTakenError: 'This phone number is already in use.',
      bonusRecords: 'Bonus Records',
      bonusTransactions: 'Bonus Transactions',
      noBonusesFound: 'No bonus records found.',
      bonusSub: 'Register rewards & admin-credited bonuses.',
      registerWithdrawal: 'Register Withdrawal Account',
      currentlyRegistered: 'Registered Account',
      noRegisteredAccount: 'No withdrawal account registered yet.',
      payoutBank: 'Payout Bank / Method',
      withdrawalAccNo: 'Withdrawal Account Number',
      withdrawalAccName: 'Account Holder Name',
      saveAccount: 'Save Account',
      updateAccount: 'Update Account',
      changeWithdrawalAccount: 'Change Withdrawal Account',
      withdrawalAccountRegistered: 'Withdrawal account registered successfully!',
      withdrawalAccountUpdated: 'Withdrawal account updated successfully!',
      removeAccount: 'Remove Account',
      withdrawalAccountRemoved: 'Withdrawal account removed successfully.',
      currentRegisteredAccount: 'Current Registered Account',
      confirmRemoveAccount: 'Are you sure you want to remove your registered withdrawal account?',
      comingSoon: 'Coming Soon',
      giftBoxTitle: 'Gift Box & Promo Rewards',
      claimBadge: 'CLAIM',
      giftBoxCenterTitle: 'Gift Box & Rewards Center',
      giftBoxCenterSub: 'Redeem promo codes & claim daily gift box rewards',
      giftCenter: 'Gift Center',
      enterGiftCode: 'Enter Gift Code',
      redeem: 'Redeem',
      userNameLabel: 'User Name',
      userNamePlaceholder: 'e.g. Abeba Kebede',
      userNameHint: 'Displayed above your phone number across Homepage and My page.',
      telebirrRulesTitle: 'Telebirr Payout Rules',
      telebirrMinRule: 'Minimum withdrawal: 50,000 ETB',
      telebirrMaxRule: 'Maximum per single transaction: 75,000 ETB',
      telebirrDailyRule: 'Daily total limit: 150,000 ETB',
      telebirrAccPlaceholder: 'e.g. 09xxxxxxxx (Telebirr Phone Number)',
      accPlaceholder: 'e.g. Bank Account or Wallet number'
    },
    am: {
      accountSettings: 'የመለያ ቅንብሮች',
      phoneNumberLabel: 'የስልክ ቁጥር',
      newPasswordLabel: 'አዲስ የይለፍ ቃል',
      newPasswordPlaceholder: 'ያለውን የይለፍ ቃል ለማቆየት ባዶ ይተውት',
      profilePicture: 'የመገለጫ ፎቶ',
      uploadPhoto: 'ፎቶ ስቀል',
      changePhoto: 'ፎቶ ቀይር',
      removePhoto: 'አስወግድ',
      photoHint: 'JPG፣ PNG ወይም WebP ይጫኑ',
      saveChanges: 'ለውጦችን አስቀምጥ',
      updating: 'በማዘመን ላይ...',
      successUpdate: 'መለያዎ በተሳካ ሁኔታ ተዘምኗል!',
      emptyPhoneError: 'የስልክ ቁጥር ባዶ መሆን አይችልም።',
      phoneTakenError: 'ይህ የስልክ ቁጥር በሌላ መለያ ተይዟል።',
      bonusRecords: 'የቦነስ መዝገቦች',
      bonusTransactions: 'የቦነስ ግብይቶች',
      noBonusesFound: 'ምንም የቦነስ መዝገብ አልተገኘም።',
      bonusSub: 'የምዝገባ ሽልማቶች እና የአስተዳዳሪ ቦነሶች።',
      registerWithdrawal: 'የመውጫ ሂሳብ ይመዝግቡ',
      currentlyRegistered: 'የተመዘገበ ሂሳብ',
      noRegisteredAccount: 'እስካሁን ምንም የመውጫ ሂሳብ አልተመዘገበም።',
      payoutBank: 'የክፍያ ባንክ / ዘዴ',
      withdrawalAccNo: 'የመውጫ ሂሳብ ቁጥር',
      withdrawalAccName: 'የአካውንት ባለቤት ስም',
      saveAccount: 'ሂሳብ አስቀምጥ',
      updateAccount: 'ሂሳብ አዘምን',
      changeWithdrawalAccount: 'የመውጫ ሂሳብ ቀይር',
      withdrawalAccountRegistered: 'የመውጫ ሂሳብዎ በተሳካ ሁኔታ ተመዝግቧል!',
      withdrawalAccountUpdated: 'የመውጫ ሂሳብዎ በተሳካ ሁኔታ ተዘምኗል!',
      removeAccount: 'ሂሳብ አስወግድ',
      withdrawalAccountRemoved: 'የመውጫ ሂሳብ በተሳካ ሁኔታ ተወግዷል።',
      currentRegisteredAccount: 'አሁን የተመዘገበ ሂሳብ',
      confirmRemoveAccount: 'የተመዘገበውን የመውጫ ሂሳብ ማስወገድ እርግጠኛ ነዎት?',
      comingSoon: 'በቅርቡ የሚመጣ',
      giftBoxTitle: 'የስጦታ ሣጥን እና ማስተዋወቂያ ሽልማቶች',
      claimBadge: 'ተቀበል',
      giftBoxCenterTitle: 'የስጦታ ሣጥን እና ሽልማት ማዕከል',
      giftBoxCenterSub: 'የማስተዋወቂያ ኮዶችን ይጠቀሙ እና ዕለታዊ የስጦታ ሽልማቶችን ይቀበሉ',
      giftCenter: 'የስጦታ ማዕከል',
      enterGiftCode: 'የስጦታ ኮድ ያስገቡ',
      redeem: 'ተቀበል',
      userNameLabel: 'የተጠቃሚ ስም',
      userNamePlaceholder: 'ምሳሌ፦ አበበ ከበደ',
      userNameHint: 'በመነሻ ገጽ እና በእኔ ገጽ ላይ ከስልክ ቁጥርዎ በላይ ይታያል።',
      telebirrRulesTitle: 'የቴሌብር የክፍያ ደንቦች',
      telebirrMinRule: 'ዝቅተኛው ማውጣት፦ 50,000 ብር',
      telebirrMaxRule: 'በአንድ ግብይት ከፍተኛው፦ 75,000 ብር',
      telebirrDailyRule: 'የቀን አጠቃላይ ገደብ፦ 150,000 ብር',
      telebirrAccPlaceholder: 'ምሳሌ፦ 09xxxxxxxx (የቴሌብር ስልክ ቁጥር)',
      accPlaceholder: 'ምሳሌ፦ የባንክ ሂሳብ ቁጥር ወይም የኪስ ቁጥር'
    },
    ar: {
      accountSettings: 'إعدادات الحساب',
      phoneNumberLabel: 'رقم الهاتف',
      newPasswordLabel: 'كلمة المرور الجديدة',
      newPasswordPlaceholder: 'اتركه فارغاً للاحتفاظ بكلمة المرور الحالية',
      profilePicture: 'صورة الملف الشخصي',
      uploadPhoto: 'تحميل صورة',
      changePhoto: 'تغيير الصورة',
      removePhoto: 'إزالة',
      photoHint: 'انقر أو اسحب صورة JPG أو PNG أو WebP',
      saveChanges: 'حفظ التغييرات',
      updating: 'جاري التحديث...',
      successUpdate: 'تم تحديث الحساب بنجاح!',
      emptyPhoneError: 'لا يمكن أن يكون رقم الهاتف فارغاً.',
      phoneTakenError: 'رقم الهاتف هذا قيد الاستخدام بالفعل.',
      bonusRecords: 'سجلات المكافآت',
      bonusTransactions: 'معاملات المكافآت',
      noBonusesFound: 'لم يتم العثور على سجلات مكافآت.',
      bonusSub: 'مكافآت التسجيل والمكافآت المعتمدة من الإدارة.',
      registerWithdrawal: 'تسجيل حساب السحب',
      currentlyRegistered: 'الحساب المسجل',
      noRegisteredAccount: 'لم يتم تسجيل حساب سحب بعد.',
      payoutBank: 'بنك الدفع / الطريقة',
      withdrawalAccNo: 'رقم حساب السحب',
      withdrawalAccName: 'اسم صاحب الحساب',
      saveAccount: 'حفظ الحساب',
      updateAccount: 'تحديث الحساب',
      changeWithdrawalAccount: 'تغيير حساب السحب',
      withdrawalAccountRegistered: 'تم تسجيل حساب السحب بنجاح!',
      withdrawalAccountUpdated: 'تم تحديث حساب السحب بنجاح!',
      removeAccount: 'إزالة الحساب',
      withdrawalAccountRemoved: 'تمت إزالة حساب السحب بنجاح.',
      currentRegisteredAccount: 'الحساب المسجل الحالي',
      confirmRemoveAccount: 'هل أنت متأكد من رغبتك في إزالة حساب السحب المسجل؟',
      comingSoon: 'قريباً',
      giftBoxTitle: 'صندوق الهدايا والمكافآت الترويجية',
      claimBadge: 'مطالبة',
      giftBoxCenterTitle: 'مركز الهدايا والمكافآت',
      giftBoxCenterSub: 'استرداد الرموز الترويجية والمطالبة بمكافآت صندوق الهدايا اليومية',
      giftCenter: 'مركز الهدايا',
      enterGiftCode: 'أدخل رمز الهدية',
      redeem: 'استرداد',
      userNameLabel: 'اسم المستخدم',
      userNamePlaceholder: 'مثال: Abeba Kebede',
      userNameHint: 'يظهر فوق رقم هاتفك في الصفحة الرئيسية وصفحتي.',
      telebirrRulesTitle: 'قواعد الدفع عبر Telebirr',
      telebirrMinRule: 'الحد الأدنى للسحب: 50,000 بر إثيوبي',
      telebirrMaxRule: 'الحد الأقصى لكل معاملة: 75,000 بر إثيوبي',
      telebirrDailyRule: 'الحد اليومي الإجمالي: 150,000 بر إثيوبي',
      telebirrAccPlaceholder: 'مثال: 09xxxxxxxx (رقم هاتف Telebirr)',
      accPlaceholder: 'مثال: رقم الحساب البنكي أو المحفظة'
    },
    zh: {
      accountSettings: '账户设置',
      phoneNumberLabel: '手机号码',
      newPasswordLabel: '新密码',
      newPasswordPlaceholder: '留空以保持当前密码',
      profilePicture: '个人头像',
      uploadPhoto: '上传头像',
      changePhoto: '更改头像',
      removePhoto: '移除',
      photoHint: '点击或拖拽上传 JPG、PNG 或 WebP',
      saveChanges: '保存更改',
      updating: '更新中...',
      successUpdate: '账户更新成功！',
      emptyPhoneError: '手机号码不能为空。',
      phoneTakenError: '该手机号码已被使用。',
      bonusRecords: '红利记录',
      bonusTransactions: '红利交易',
      noBonusesFound: '未找到红利记录。',
      bonusSub: '注册奖励和管理员发放的红利。',
      registerWithdrawal: '注册提现账户',
      currentlyRegistered: '已注册账户',
      noRegisteredAccount: '尚未注册提现账户。',
      payoutBank: '提现银行 / 方式',
      withdrawalAccNo: '提现账号',
      withdrawalAccName: '账户持有人姓名',
      saveAccount: '保存账户',
      updateAccount: '更新账户',
      changeWithdrawalAccount: '更改提现账户',
      withdrawalAccountRegistered: '提现账户注册成功！',
      withdrawalAccountUpdated: '提现账户更新成功！',
      removeAccount: '移除账户',
      withdrawalAccountRemoved: '提现账户已成功移除。',
      currentRegisteredAccount: '当前已绑定账户',
      confirmRemoveAccount: '您确定要移除已绑定的提现账户吗？',
      comingSoon: '即将推出',
      giftBoxTitle: '礼品盒与促销奖励',
      claimBadge: '领取',
      giftBoxCenterTitle: '礼品盒与奖励中心',
      giftBoxCenterSub: '兑换促销代码并领取每日礼品盒奖励',
      giftCenter: '礼品中心',
      enterGiftCode: '输入礼品代码',
      redeem: '兑换',
      userNameLabel: '用户名',
      userNamePlaceholder: '例如：Abeba Kebede',
      userNameHint: '显示在首页与“我的”页面中的手机号码上方。',
      telebirrRulesTitle: 'Telebirr 提现规则',
      telebirrMinRule: '最低提现金额：50,000 ETB',
      telebirrMaxRule: '单笔交易最高限额：75,000 ETB',
      telebirrDailyRule: '每日累计总限额：150,000 ETB',
      telebirrAccPlaceholder: '例如：09xxxxxxxx（Telebirr 手机号码）',
      accPlaceholder: '例如：银行账户或钱包账号'
    },
    es: {
      accountSettings: 'Configuración de la Cuenta',
      phoneNumberLabel: 'Número de Teléfono',
      newPasswordLabel: 'Nueva Contraseña',
      newPasswordPlaceholder: 'Dejar en blanco para mantener la contraseña actual',
      profilePicture: 'Foto de Perfil',
      uploadPhoto: 'Subir Foto',
      changePhoto: 'Cambiar Foto',
      removePhoto: 'Eliminar',
      photoHint: 'Haz clic o arrastra JPG, PNG o WebP',
      saveChanges: 'Guardar Cambios',
      updating: 'Actualizando...',
      successUpdate: '¡Cuenta actualizada con éxito!',
      emptyPhoneError: 'El número de teléfono no puede estar vacío.',
      phoneTakenError: 'Este número de teléfono ya está en uso.',
      bonusRecords: 'Registros de Bonos',
      bonusTransactions: 'Transacciones de Bonos',
      noBonusesFound: 'No se encontraron registros de bonos.',
      bonusSub: 'Recompensas de registro y bonos acreditados por el administrador.',
      registerWithdrawal: 'Registrar cuenta de retiro',
      currentlyRegistered: 'Cuenta registrada',
      noRegisteredAccount: 'Aún no se ha registrado ninguna cuenta de retiro.',
      payoutBank: 'Banco / Método de pago',
      withdrawalAccNo: 'Número de cuenta de retiro',
      withdrawalAccName: 'Nombre del titular de la cuenta',
      saveAccount: 'Guardar cuenta',
      updateAccount: 'Actualizar cuenta',
      changeWithdrawalAccount: 'Cambiar cuenta de retiro',
      withdrawalAccountRegistered: '¡Cuenta de retiro registrada con éxito!',
      withdrawalAccountUpdated: '¡Cuenta de retiro actualizada con éxito!',
      removeAccount: 'Eliminar cuenta',
      withdrawalAccountRemoved: 'Cuenta de retiro eliminada con éxito.',
      currentRegisteredAccount: 'Cuenta actualmente registrada',
      confirmRemoveAccount: '¿Está seguro de que desea eliminar su cuenta de retiro registrada?',
      comingSoon: 'Próximamente',
      giftBoxTitle: 'Caja de Regalos y Recompensas',
      claimBadge: 'RECLAMAR',
      giftBoxCenterTitle: 'Centro de Regalos y Recompensas',
      giftBoxCenterSub: 'Canjear códigos promocionales y reclamar recompensas diarias',
      giftCenter: 'Centro de Regalos',
      enterGiftCode: 'Ingresar Código de Regalo',
      redeem: 'Canjear',
      userNameLabel: 'Nombre de Usuario',
      userNamePlaceholder: 'ej. Abeba Kebede',
      userNameHint: 'Se muestra arriba de su número de teléfono en la página de Inicio y Mi página.',
      telebirrRulesTitle: 'Reglas de pago de Telebirr',
      telebirrMinRule: 'Retiro mínimo: 50,000 ETB',
      telebirrMaxRule: 'Máximo por transacción individual: 75,000 ETB',
      telebirrDailyRule: 'Límite total diario: 150,000 ETB',
      telebirrAccPlaceholder: 'ej. 09xxxxxxxx (Número de teléfono de Telebirr)',
      accPlaceholder: 'ej. Número de cuenta bancaria o billetera'
    },
    fr: {
      accountSettings: 'Paramètres du Compte',
      phoneNumberLabel: 'Numéro de Téléphone',
      newPasswordLabel: 'Nouveau Mot de Passe',
      newPasswordPlaceholder: 'Laisser vide pour conserver le mot de passe actuel',
      profilePicture: 'Photo de Profil',
      uploadPhoto: 'Télécharger une photo',
      changePhoto: 'Changer la photo',
      removePhoto: 'Supprimer',
      photoHint: 'Cliquez ou glissez une image JPG, PNG ou WebP',
      saveChanges: 'Enregistrer les Modifications',
      updating: 'Mise à jour...',
      successUpdate: 'Compte mis à jour avec succès !',
      emptyPhoneError: 'Le numéro de téléphone ne peut pas être vide.',
      phoneTakenError: 'Ce numéro de téléphone est déjà utilisé.',
      bonusRecords: 'Historique des Bonus',
      bonusTransactions: 'Transactions de Bonus',
      noBonusesFound: 'Aucun enregistrement de bonus trouvé.',
      bonusSub: 'Récompenses d\'inscription et bonus crédités par l\'administrateur.',
      registerWithdrawal: 'Enregistrer un compte de retrait',
      currentlyRegistered: 'Compte enregistré',
      noRegisteredAccount: 'Aucun compte de retrait enregistré pour le moment.',
      payoutBank: 'Banque / Méthode de paiement',
      withdrawalAccNo: 'Numéro de compte de retrait',
      withdrawalAccName: 'Nom du titulaire du compte',
      saveAccount: 'Enregistrer le compte',
      updateAccount: 'Mettre à jour le compte',
      changeWithdrawalAccount: 'Changer le compte de retrait',
      withdrawalAccountRegistered: 'Compte de retrait enregistré avec succès !',
      withdrawalAccountUpdated: 'Compte de retrait mis à jour avec succès !',
      removeAccount: 'Supprimer le compte',
      withdrawalAccountRemoved: 'Compte de retrait supprimé avec succès.',
      currentRegisteredAccount: 'Compte actuellement enregistré',
      confirmRemoveAccount: 'Êtes-vous sûr de vouloir supprimer votre compte de retrait enregistré ?',
      comingSoon: 'Bientôt disponible',
      giftBoxTitle: 'Boîte Cadeau & Récompenses',
      claimBadge: 'RÉCLAMER',
      giftBoxCenterTitle: 'Centre de Cadeaux et Récompenses',
      giftBoxCenterSub: 'Utiliser des codes promo et réclamer des récompenses quotidiennes',
      giftCenter: 'Centre de Cadeaux',
      enterGiftCode: 'Saisir le Code Cadeau',
      redeem: 'Utiliser',
      userNameLabel: "Nom d'utilisateur",
      userNamePlaceholder: 'ex. Abeba Kebede',
      userNameHint: 'Affiché au-dessus de votre numéro de téléphone sur la page d’accueil et Ma page.',
      telebirrRulesTitle: 'Règles de paiement Telebirr',
      telebirrMinRule: 'Retrait minimum : 50 000 ETB',
      telebirrMaxRule: 'Maximum par transaction : 75 000 ETB',
      telebirrDailyRule: 'Limite totale quotidienne : 150 000 ETB',
      telebirrAccPlaceholder: 'ex. 09xxxxxxxx (Numéro de téléphone Telebirr)',
      accPlaceholder: 'ex. Numéro de compte bancaire ou portefeuille'
    },
    sw: {
      accountSettings: 'Mipangilio ya Akaunti',
      phoneNumberLabel: 'Nambari ya Simu',
      newPasswordLabel: 'Nenosiri Jipya',
      newPasswordPlaceholder: 'Acha tupu ili kuweka nenosiri la sasa',
      profilePicture: 'Picha ya Wasifu',
      uploadPhoto: 'Pakia Picha',
      changePhoto: 'Badilisha Picha',
      removePhoto: 'Ondoa',
      photoHint: 'Bofya au kokota JPG, PNG au WebP',
      saveChanges: 'Hifadhi Mabadiliko',
      updating: 'Inasasisha...',
      successUpdate: 'Akaunti imesasishwa kikamilifu!',
      emptyPhoneError: 'Nambari ya simu haiwezi kuwa tupu.',
      phoneTakenError: 'Nambari hii ya simu tayari inatumika.',
      bonusRecords: 'Rekodi za Bonasi',
      bonusTransactions: 'Miamala ya Bonasi',
      noBonusesFound: 'Hakuna rekodi za bonasi zilizopatikana.',
      bonusSub: 'Sajili zawadi & bonasi zilizowekwa na msimamizi.',
      registerWithdrawal: 'Sajili Akaunti ya Kutoa Pesa',
      currentlyRegistered: 'Akaunti Iliyosajiliwa',
      noRegisteredAccount: 'Hakuna akaunti ya kutoa pesa iliyosajiliwa bado.',
      payoutBank: 'Benki ya Malipo / Njia',
      withdrawalAccNo: 'Nambari ya Akaunti ya Kutoa Pesa',
      withdrawalAccName: 'Jina la Mmiliki wa Akaunti',
      saveAccount: 'Hifadhi Akaunti',
      updateAccount: 'Sasisha Akaunti',
      changeWithdrawalAccount: 'Badilisha Akaunti ya Kutoa Pesa',
      withdrawalAccountRegistered: 'Akaunti ya kutoa pesa imesajiliwa kikamilifu!',
      withdrawalAccountUpdated: 'Akaunti ya kutoa pesa imesasishwa kikamilifu!',
      removeAccount: 'Ondoa Akaunti',
      withdrawalAccountRemoved: 'Akaunti ya kutoa pesa imeondolewa.',
      currentRegisteredAccount: 'Akaunti Iliyosajiliwa Sasa',
      confirmRemoveAccount: 'Je, una uhakika unataka kuondoa akaunti yako ya kutoa pesa iliyosajiliwa?',
      comingSoon: 'Inakuja Hivi Karibuni',
      giftBoxTitle: 'Sanduku la Zawadi na Tuzo',
      claimBadge: 'DAI',
      giftBoxCenterTitle: 'Kituo cha Zawadi na Tuzo',
      giftBoxCenterSub: 'Komboa misimbo ya kukuza na udai tuzo za kila siku',
      giftCenter: 'Kituo cha Zawadi',
      enterGiftCode: 'Weka Msimbo wa Zawadi',
      redeem: 'Komboa',
      userNameLabel: 'Jina la Mtumiaji',
      userNamePlaceholder: 'mfano Abeba Kebede',
      userNameHint: 'Inaonyeshwa juu ya nambari yako ya simu kwenye Ukurasa wa Kwanza na Ukurasa Wangu.',
      telebirrRulesTitle: 'Kanuni za Malipo ya Telebirr',
      telebirrMinRule: 'Kiwango cha chini cha kutoa: 50,000 ETB',
      telebirrMaxRule: 'Kiwango cha juu kwa muamala mmoja: 75,000 ETB',
      telebirrDailyRule: 'Kikomo cha jumla cha kila siku: 150,000 ETB',
      telebirrAccPlaceholder: 'mfano 09xxxxxxxx (Nambari ya Simu ya Telebirr)',
      accPlaceholder: 'mfano Nambari ya Akaunti ya Benki au Pochi'
    },
    so: {
      accountSettings: 'Habaynta Koontada',
      phoneNumberLabel: 'Lambarka Taleefanka',
      newPasswordLabel: 'Erayga Sirta ah ee Cusub',
      newPasswordPlaceholder: 'Ku dhaaf maran si aad u haysato erayga sirta ah ee hadda',
      profilePicture: 'Sawirka Profile-ka',
      uploadPhoto: 'Soo geli Sawir',
      changePhoto: 'Beddel Sawirka',
      removePhoto: 'Ka saar',
      photoHint: 'Guji ama soo jiid JPG, PNG ama WebP',
      saveChanges: 'Keydi Isbeddelada',
      updating: 'La cusbooneysiinayo...',
      successUpdate: 'Koontada si guul leh ayaa loo cusbooneysiiyay!',
      emptyPhoneError: 'Lambarka taleefanku ma noqon karo mid maran.',
      phoneTakenError: 'Lambarkan taleefanka mar hore ayaa la isticmaalay.',
      bonusRecords: 'Diiwaanada Gunnada',
      bonusTransactions: 'Muamalaadka Gunnada',
      noBonusesFound: 'Wax diiwaanno gunno ah lama helin.',
      bonusSub: 'Diiwaangeli abaalmarinta & gunnooyinka maamuluhu ku shubay.',
      registerWithdrawal: 'Diiwaangeli Koontada Lacag Bixinta',
      currentlyRegistered: 'Koontada Diiwaangashan',
      noRegisteredAccount: 'Wali ma jirto koonto lacag bixin ah oo diiwaangashan.',
      payoutBank: 'Bangiga Lacag Bixinta / Habka',
      withdrawalAccNo: 'Lambarka Koontada Lacag Bixinta',
      withdrawalAccName: 'Magaca Lahaa Koontada',
      saveAccount: 'Keydi Koontada',
      updateAccount: 'Cusbooneysii Koontada',
      changeWithdrawalAccount: 'Beddel Koontada Lacag Bixinta',
      withdrawalAccountRegistered: 'Koontada lacag bixinta si guul leh ayaa loo diiwaangeliyay!',
      withdrawalAccountUpdated: 'Koontada lacag bixinta si guul leh ayaa loo cusbooneysiiyay!',
      removeAccount: 'Ka saar Koontada',
      withdrawalAccountRemoved: 'Koontada lacag bixinta waa la saaray.',
      currentRegisteredAccount: 'Koontada Hadda Diiwaangashan',
      confirmRemoveAccount: 'Ma hubtaa inaad rabto inaad ka saarto koontadaada lacag bixinta ee diiwaangashan?',
      comingSoon: 'Dhawaan Filo',
      giftBoxTitle: 'Sanduuqa Hadiyadda & Abaalmarinta',
      claimBadge: 'SHEEGO',
      giftBoxCenterTitle: 'Xarunta Hadiyadaha & Abaalmarinta',
      giftBoxCenterSub: 'Foorno koodhadhka xayeysiinta oo sheego abaalmarinta maalinlaha ah',
      giftCenter: 'Xarunta Hadiyadaha',
      enterGiftCode: 'Geli Koodhka Hadiyadda',
      redeem: 'Foorno',
      userNameLabel: 'Magaca Isticmaalaha',
      userNamePlaceholder: 'tusaale Abeba Kebede',
      userNameHint: 'Waxaa lagu soo bandhigaa lambarkaaga taleefanka dusheeda bogga Hore iyo Boggeyga.',
      telebirrRulesTitle: 'Xeerarka Lacag Bixinta Telebirr',
      telebirrMinRule: 'Kala bixidda ugu yar: 50,000 ETB',
      telebirrMaxRule: 'Ugu badnaan hal macaamil: 75,000 ETB',
      telebirrDailyRule: 'Wadarta guud ee xadka maalinlaha ah: 150,000 ETB',
      telebirrAccPlaceholder: 'tusaale 09xxxxxxxx (Lambarka Telefoonka ee Telebirr)',
      accPlaceholder: 'tusaale Koontada Bangiga ama Jeebka'
    },
    pt: {
      accountSettings: 'Configurações da Conta',
      phoneNumberLabel: 'Número de Telefone',
      newPasswordLabel: 'Nova Senha',
      newPasswordPlaceholder: 'Deixe em branco para manter a senha atual',
      profilePicture: 'Foto do Perfil',
      uploadPhoto: 'Carregar Foto',
      changePhoto: 'Alterar Foto',
      removePhoto: 'Remover',
      photoHint: 'Clique ou arraste JPG, PNG ou WebP',
      saveChanges: 'Salvar Alterações',
      updating: 'Atualizando...',
      successUpdate: 'Conta atualizada com sucesso!',
      emptyPhoneError: 'O número de telefone não pode estar vazio.',
      phoneTakenError: 'Este número de telefone já está em uso.',
      bonusRecords: 'Registros de Bônus',
      bonusTransactions: 'Transações de Bônus',
      noBonusesFound: 'Nenhum registro de bônus encontrado.',
      bonusSub: 'Recompensas de registro e bônus creditados pelo administrador.',
      registerWithdrawal: 'Registrar Conta de Retirada',
      currentlyRegistered: 'Conta Registrada',
      noRegisteredAccount: 'Nenhuma conta de retirada registrada ainda.',
      payoutBank: 'Banco / Método de Pagamento',
      withdrawalAccNo: 'Número da Conta de Retirada',
      withdrawalAccName: 'Nome do Titular da Conta',
      saveAccount: 'Salvar Conta',
      updateAccount: 'Atualizar Conta',
      changeWithdrawalAccount: 'Alterar Conta de Retirada',
      withdrawalAccountRegistered: 'Conta de retirada registrada com sucesso!',
      withdrawalAccountUpdated: 'Conta de retirada atualizada com sucesso!',
      removeAccount: 'Remover Conta',
      withdrawalAccountRemoved: 'Conta de retirada removida com sucesso.',
      currentRegisteredAccount: 'Conta Atualmente Registrada',
      confirmRemoveAccount: 'Tem certeza de que deseja remover sua conta de retirada registrada?',
      comingSoon: 'Em breve',
      giftBoxTitle: 'Caixa de Presentes e Recompensas',
      claimBadge: 'RESGATAR',
      giftBoxCenterTitle: 'Centro de Presentes e Recompensas',
      giftBoxCenterSub: 'Resgatar códigos promocionais e obter recompensas diárias',
      giftCenter: 'Centro de Presentes',
      enterGiftCode: 'Insira o Código de Presente',
      redeem: 'Resgatar',
      userNameLabel: 'Nome de Usuário',
      userNamePlaceholder: 'ex. Abeba Kebede',
      userNameHint: 'Exibido acima do seu número de telefone na Página Inicial e na Minha Página.',
      telebirrRulesTitle: 'Regras de pagamento Telebirr',
      telebirrMinRule: 'Retirada mínima: 50.000 ETB',
      telebirrMaxRule: 'Máximo por transação única: 75.000 ETB',
      telebirrDailyRule: 'Limite total diário: 150.000 ETB',
      telebirrAccPlaceholder: 'ex: 09xxxxxxxx (Número de telefone Telebirr)',
      accPlaceholder: 'ex: Número da conta bancária ou carteira'
    }
  };

  const lt = (localT as any)[language] || localT.en;

  const [activeHistoryPanel, setActiveHistoryPanel] = useState<'none' | 'recharges' | 'withdrawals' | 'transactions' | 'orders' | 'referrals' | 'bonuses'>('none');
  const [copiedLink, setCopiedLink] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetConfirmationInput, setResetConfirmationInput] = useState('');

  // Gift Box state in MyTab
  const [myTabGiftCodeInput, setMyTabGiftCodeInput] = useState('');
  const [myTabGiftMsg, setMyTabGiftMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [myTabRedeeming, setMyTabRedeeming] = useState(false);

  const handleMyTabRedeem = async () => {
    if (!myTabGiftCodeInput.trim()) return;
    setMyTabRedeeming(true);
    setMyTabGiftMsg(null);
    try {
      const res = await redeemGiftCode(myTabGiftCodeInput);
      if (res.success) {
        setMyTabGiftMsg({ type: 'success', text: res.message });
        setMyTabGiftCodeInput('');
      } else {
        setMyTabGiftMsg({ type: 'error', text: res.message });
      }
    } catch (e: any) {
      setMyTabGiftMsg({ type: 'error', text: e.message || 'Error redeeming gift code.' });
    } finally {
      setMyTabRedeeming(false);
    }
  };

  // Offline verification modal states
  const [selectedPendingRecharge, setSelectedPendingRecharge] = useState<Transaction | null>(null);
  const [verificationCodeInput, setVerificationCodeInput] = useState('');
  const [verificationError, setVerificationError] = useState('');
  const [verificationSuccess, setVerificationSuccess] = useState('');
  const [verificationLoading, setVerificationLoading] = useState(false);

  // Withdrawal tax and offline verification modal states
  const [selectedPendingWithdrawal, setSelectedPendingWithdrawal] = useState<Transaction | null>(null);
  const [withdrawalTaxRefInput, setWithdrawalTaxRefInput] = useState('');
  const [withdrawalTaxScreenshot, setWithdrawalTaxScreenshot] = useState<string | null>(null);
  const [withdrawalVerificationCode, setWithdrawalVerificationCode] = useState('');
  const [withdrawalTaxLoading, setWithdrawalTaxLoading] = useState(false);
  const [withdrawalTaxError, setWithdrawalTaxError] = useState('');
  const [withdrawalTaxSuccess, setWithdrawalTaxSuccess] = useState('');
  const [withdrawalDragActive, setWithdrawalDragActive] = useState(false);

  // Settings states
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsPhone, setSettingsPhone] = useState('');
  const [settingsUsername, setSettingsUsername] = useState(currentUser?.username || '');
  const [settingsPassword, setSettingsPassword] = useState('');
  const [settingsConfirmPassword, setSettingsConfirmPassword] = useState('');
  const [showSettingsPassword, setShowSettingsPassword] = useState(false);
  const [settingsProfileImage, setSettingsProfileImage] = useState<string | null | undefined>(undefined);
  const [settingsError, setSettingsError] = useState('');
  const [settingsSuccess, setSettingsSuccess] = useState('');
  const [settingsLoading, setSettingsLoading] = useState('');
  const [profileImageUploading, setProfileImageUploading] = useState(false);
  const [profileDragActive, setProfileDragActive] = useState(false);
  const profileFileInputRef = React.useRef<HTMLInputElement | null>(null);

  // Withdrawal Account state
  const [showWithdrawalAccountModal, setShowWithdrawalAccountModal] = useState(false);
  const [withdrawalBank, setWithdrawalBank] = useState(currentUser?.withdrawalBank || 'Commercial Bank of Ethiopia (CBE)');
  const [showBankDropdown, setShowBankDropdown] = useState(false);
  const [withdrawalAccNo, setWithdrawalAccNo] = useState(currentUser?.withdrawalAccNo || '');
  const [withdrawalAccName, setWithdrawalAccName] = useState(currentUser?.withdrawalAccName || '');
  const [withdrawalAccError, setWithdrawalAccError] = useState('');
  const [withdrawalAccSuccess, setWithdrawalAccSuccess] = useState('');
  const [withdrawalAccLoading, setWithdrawalAccLoading] = useState(false);
  const [showRemoveConfirm, setShowRemoveConfirm] = useState(false);

  // Sync state if currentUser changes
  React.useEffect(() => {
    if (currentUser) {
      setWithdrawalBank(currentUser.withdrawalBank || (isEth ? 'Commercial Bank of Ethiopia (CBE)' : 'Telebirr'));
      setWithdrawalAccNo(currentUser.withdrawalAccNo || '');
      setWithdrawalAccName(currentUser.withdrawalAccName || '');
    }
  }, [currentUser?.withdrawalBank, currentUser?.withdrawalAccNo, currentUser?.withdrawalAccName]);

  const isEthiopianUser = !!(
    currentUser && (
      currentUser.phoneNumber?.trim().startsWith('+251') || 
      currentUser.phoneNumber?.trim().startsWith('251') || 
      currentUser.phoneNumber?.trim().startsWith('09') || 
      currentUser.phoneNumber?.trim().startsWith('07') || 
      currentUser.phoneNumber?.trim().startsWith('9') || 
      currentUser.phoneNumber?.trim().startsWith('7')
    )
  );

  const getUserCountryCode = (phone?: string) => {
    if (!phone) return null;
    const trimmed = phone.trim();
    const codes = ['+254', '+253', '+252', '+291', '+211', '+249', '+971', '+244', '+86'];
    for (const code of codes) {
      if (trimmed.startsWith(code) || trimmed.startsWith(code.replace('+', ''))) {
        return code;
      }
    }
    return null;
  };

  const ETH_BANKS = [
    'Commercial Bank of Ethiopia (CBE)',
    'Telebirr',
    'Dashen Bank',
    'Bank of Abyssinia (BoA)',
    'Awash Bank',
    'United Bank (Hibret Bank)',
    'Nib International Bank',
    'Wegagen Bank'
  ];

  const COUNTRY_LOCAL_METHODS = [
    { countryCode: '+254', countryName: 'Kenya', flag: '🇰🇪', bank: 'M-Pesa (Safaricom)' },
    { countryCode: '+254', countryName: 'Kenya', flag: '🇰🇪', bank: 'Airtel Money (Kenya)' },
    { countryCode: '+254', countryName: 'Kenya', flag: '🇰🇪', bank: 'Equity Bank (Kenya)' },
    { countryCode: '+253', countryName: 'Djibouti', flag: '🇩🇯', bank: 'Waafi Cash (Djibouti)' },
    { countryCode: '+253', countryName: 'Djibouti', flag: '🇩🇯', bank: 'CAC Bank Pay' },
    { countryCode: '+252', countryName: 'Somalia', flag: '🇸🇴', bank: 'EVC Plus (Somalia)' },
    { countryCode: '+252', countryName: 'Somalia', flag: '🇸🇴', bank: 'Zaad (Somalia)' },
    { countryCode: '+252', countryName: 'Somalia', flag: '🇸🇴', bank: 'Premier Bank (Somalia)' },
    { countryCode: '+211', countryName: 'South Sudan', flag: '🇸🇸', bank: 'm-Gurush (South Sudan)' },
    { countryCode: '+211', countryName: 'South Sudan', flag: '🇸🇸', bank: 'NilePay Mobile Money' },
    { countryCode: '+249', countryName: 'Sudan', flag: '🇸🇩', bank: 'Bank of Khartoum (BOK)' },
    { countryCode: '+249', countryName: 'Sudan', flag: '🇸🇩', bank: 'Sygpay Mobile Wallet' },
    { countryCode: '+971', countryName: 'UAE', flag: '🇦🇪', bank: 'e& money (UAE)' },
    { countryCode: '+971', countryName: 'UAE', flag: '🇦🇪', bank: 'STC Pay UAE' },
    { countryCode: '+971', countryName: 'UAE', flag: '🇦🇪', bank: 'Careem Pay (UAE)' },
    { countryCode: '+244', countryName: 'Angola', flag: '🇦🇴', bank: 'Unitel Money (Angola)' },
    { countryCode: '+244', countryName: 'Angola', flag: '🇦🇴', bank: 'Multicaixa Express' },
    { countryCode: '+86', countryName: 'China', flag: '🇨🇳', bank: 'Alipay (支付宝)' },
    { countryCode: '+86', countryName: 'China', flag: '🇨🇳', bank: 'WeChat Pay (微信支付)' },
  ];

  const INT_WITHDRAW_METHODS = [
    'Mastercard',
    'PayPal',
    'Binance (USDT)',
    'Visa Card'
  ];

  const isEth = isEthiopianUser || currency === 'ETB';

  const openWithdrawalAccountModal = () => {
    setWithdrawalBank(currentUser?.withdrawalBank || (isEth ? 'Commercial Bank of Ethiopia (CBE)' : 'Telebirr'));
    setWithdrawalAccNo(currentUser?.withdrawalAccNo || '');
    setWithdrawalAccName(currentUser?.withdrawalAccName || '');
    setWithdrawalAccError('');
    setWithdrawalAccSuccess('');
    setShowRemoveConfirm(false);
    setShowBankDropdown(false);
    setShowWithdrawalAccountModal(true);
  };

  const handleConfirmRemoveWithdrawalAccount = async () => {
    setWithdrawalAccLoading(true);
    setWithdrawalAccError('');
    setShowRemoveConfirm(false);
    try {
      const res = await removeWithdrawalAccount();
      if (res.success) {
        setWithdrawalAccNo('');
        setWithdrawalAccName('');
        setWithdrawalAccSuccess(localT[language].withdrawalAccountRemoved || res.message);
        setTimeout(() => {
          setShowWithdrawalAccountModal(false);
          setWithdrawalAccSuccess('');
        }, 1200);
      } else {
        setWithdrawalAccError(res.message);
      }
    } catch (err: any) {
      setWithdrawalAccError(err.message || 'Error removing account.');
    } finally {
      setWithdrawalAccLoading(false);
    }
  };

  const handleWithdrawalAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWithdrawalAccError('');
    setWithdrawalAccSuccess('');
    setWithdrawalAccLoading(true);

    try {
      const isAlreadyRegistered = !!(currentUser?.withdrawalBank || currentUser?.withdrawalAccNo);
      const res = await registerWithdrawalAccount(withdrawalBank, withdrawalAccNo, withdrawalAccName);
      if (res.success) {
        setWithdrawalAccSuccess(
          isAlreadyRegistered
            ? (localT[language].withdrawalAccountUpdated || 'Withdrawal account updated successfully!')
            : (localT[language].withdrawalAccountRegistered || res.message)
        );
        setTimeout(() => {
          setShowWithdrawalAccountModal(false);
          setWithdrawalAccSuccess('');
        }, 1500);
      } else {
        setWithdrawalAccError(res.message);
      }
    } catch (err: any) {
      setWithdrawalAccError(err.message || 'An error occurred.');
    } finally {
      setWithdrawalAccLoading(false);
    }
  };

  if (!currentUser) return null;

  // Filter lists for current user
  const userTransactions = transactions.filter(t => t.userId === currentUser.id);
  const userRecharges = useMemo(() => {
    const rawList = userTransactions.filter(t => t.type === 'recharge');
    const seen = new Map<string, typeof rawList[0]>();
    for (const tx of rawList) {
      const key = tx.accountNumberOrRef ? `${tx.accountNumberOrRef.trim().toUpperCase()}_${tx.amount}` : tx.id;
      const existing = seen.get(key);
      if (!existing) {
        seen.set(key, tx);
      } else {
        if (tx.status === 'approved' && existing.status !== 'approved') {
          seen.set(key, tx);
        }
      }
    }
    return Array.from(seen.values());
  }, [userTransactions]);
  const userWithdrawals = userTransactions.filter(t => t.type === 'withdraw');
  const userOrderRewards = userTransactions.filter(t => t.type === 'reward');
  const userBonuses = userTransactions.filter(t => 
    t.type === 'welcome_bonus' || 
    t.type === 'referral_bonus' || 
    (t.type === 'recharge' && t.accountNumberOrRef === 'SYSTEM_MANUAL') ||
    t.description?.toLowerCase().includes('bonus')
  );
  const userTickets = supportMessages.filter(t => t.userId === currentUser.id);

  const handleCopyLink = () => {
    const inviteUrl = `${window.location.origin}?ref=${currentUser.inviteCode || `GOM${String(currentUser.phoneNumber || currentUser.id || '').slice(-5)}`}`;
    navigator.clipboard.writeText(inviteUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const [copiedId, setCopiedId] = useState(false);
  const [copiedInviteCode, setCopiedInviteCode] = useState(false);
  const userUniqueCode = useMemo(() => {
    return getUserUniqueCode(currentUser);
  }, [currentUser]);
  const userInviteCode = useMemo(() => {
    return currentUser.inviteCode || `GOM${String(currentUser.phoneNumber || currentUser.id || '').slice(-5)}`;
  }, [currentUser]);

  const copyTextSafely = (text: string) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      });
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
  };

  const handleCopyUserCode = () => {
    if (!userUniqueCode) return;
    try {
      copyTextSafely(`ID:${userUniqueCode}`);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    } catch (e) {
      console.warn('Copy user code failed', e);
    }
  };

  const handleCopyInviteCode = () => {
    if (!userInviteCode) return;
    try {
      copyTextSafely(userInviteCode);
      setCopiedInviteCode(true);
      setTimeout(() => setCopiedInviteCode(false), 2000);
    } catch (e) {
      console.warn('Copy invite code failed', e);
    }
  };

  const openSettings = () => {
    setSettingsPhone(currentUser.phoneNumber);
    setSettingsUsername(currentUser.username || '');
    setSettingsPassword('');
    setSettingsConfirmPassword('');
    setShowSettingsPassword(false);
    setSettingsProfileImage(currentUser.profileImage || null);
    setSettingsError('');
    setSettingsSuccess('');
    setShowSettingsModal(true);
  };

  useEffect(() => {
    if (autoOpenSettings && currentUser) {
      openSettings();
      onAutoOpenSettingsHandled?.();
    }
  }, [autoOpenSettings]);

  const handleTogglePasskey = async () => {
    if (passkeyBusy) return;
    setPasskeyBusy(true);
    setPasskeyFeedback(null);
    try {
      const res = currentUser.passkeyEnabled
        ? await deactivatePasskey()
        : await activatePasskey();
      if (res.success) {
        setPasskeyFeedback({ tone: 'success', message: res.message });
      } else {
        setPasskeyFeedback({ tone: 'error', message: res.message });
      }
      window.setTimeout(() => setPasskeyFeedback(null), 5000);
    } catch {
      setPasskeyFeedback({ tone: 'error', message: 'Unable to update Device Passkey.' });
    } finally {
      setPasskeyBusy(false);
    }
  };

  const handleProfileImageFile = async (file: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setSettingsError('Please select a valid image file (JPG, PNG, or WebP).');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setSettingsError('Image file is too large (max 8MB).');
      return;
    }

    setProfileImageUploading(true);
    setSettingsError('');
    try {
      const reader = new FileReader();
      reader.onload = async (e) => {
        if (e.target?.result) {
          const rawDataUrl = e.target.result as string;
          const compressed = await compressImage(rawDataUrl, 400, 400);
          setSettingsProfileImage(compressed);
        }
        setProfileImageUploading(false);
      };
      reader.onerror = () => {
        setSettingsError('Failed to read image file.');
        setProfileImageUploading(false);
      };
      reader.readAsDataURL(file);
    } catch (err) {
      console.error(err);
      setSettingsError('Failed to process image.');
      setProfileImageUploading(false);
    }
  };

  const handleUpdateSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsError('');
    setSettingsSuccess('');

    const trimmedPhone = settingsPhone.trim();
    if (!trimmedPhone) {
      setSettingsError(localT[language].emptyPhoneError);
      return;
    }

    const trimmedPassword = settingsPassword.trim();
    if (trimmedPassword) {
      if (trimmedPassword.length < 6) {
        setSettingsError('New password must be at least 6 characters long.');
        return;
      }
      if (settingsConfirmPassword && trimmedPassword !== settingsConfirmPassword.trim()) {
        setSettingsError('New passwords do not match.');
        return;
      }
    }

    setSettingsLoading('true');
    try {
      const res = await updateAccountDetails(trimmedPhone, trimmedPassword, settingsProfileImage, settingsUsername.trim());
      if (res.success) {
        setSettingsSuccess(localT[language].successUpdate);
        setSettingsPassword('');
        setSettingsConfirmPassword('');
        setTimeout(() => {
          setShowSettingsModal(false);
        }, 1200);
      } else {
        setSettingsError(res.message);
      }
    } catch (err: any) {
      console.error(err);
      setSettingsError('Failed to update settings. Please try again.');
    } finally {
      setSettingsLoading('');
    }
  };

  const accountBannerEntry =
    getRemoteImageEntry('account-banner') ||
    getRemoteImageEntry('profile-banner') ||
    getRemoteImageEntry('my-banner');
  const activeAccountBannerUrl =
    accountBannerEntry?.url && accountBannerEntry.url !== failedAccountBannerUrl
      ? accountBannerEntry.url
      : '';

  return (
    <div className="flex-1 flex flex-col p-5 space-y-6 bg-slate-50">
      
      {/* 1. PROFESSIONAL HEADER PROFILE CARD (WITH OPTIONAL GITHUB ACCOUNT BANNER) */}
      <div
        className={
          activeAccountBannerUrl
            ? 'relative rounded-3xl p-5 shadow-md border border-slate-900/15 overflow-hidden'
            : 'bg-white rounded-3xl p-5 shadow-xs border border-slate-200/60'
        }
      >
        {activeAccountBannerUrl && (
          <>
            <img
              src={activeAccountBannerUrl}
              alt="Account Banner"
              className="absolute inset-0 w-full h-full object-cover"
              referrerPolicy="no-referrer"
              onError={() => setFailedAccountBannerUrl(activeAccountBannerUrl)}
            />
            <div className="absolute inset-0 bg-gradient-to-br from-slate-950/80 via-slate-950/55 to-slate-950/35 pointer-events-none" />
          </>
        )}

        <div className="relative z-10 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3.5 min-w-0 flex-1">
            <div 
              onClick={openSettings}
              className="relative w-14 h-14 bg-gradient-to-br from-deep-forest to-deep-forest-light text-white rounded-2xl flex items-center justify-center shadow-md shrink-0 border border-slate-700/10 overflow-hidden cursor-pointer group"
              title="Profile photo (click to update)"
            >
              {currentUser.profileImage ? (
                <img
                  src={currentUser.profileImage}
                  alt="Profile"
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <UserIcon size={22} className="text-amber-400" />
              )}
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                <Camera size={16} />
              </div>
              {/* Small camera badge */}
              <div className="absolute bottom-0 right-0 bg-amber-500 text-white rounded-full p-0.5 shadow-xs border border-white">
                <Camera size={8} />
              </div>
            </div>

            <div className="min-w-0 flex-1 text-left pt-0.5">
              <div
                className={`inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider leading-none ${
                  activeAccountBannerUrl ? 'text-emerald-300 drop-shadow-xs' : 'text-emerald-700'
                }`}
              >
                <ShieldCheck size={12} className="shrink-0" />
                <span>{t('verifiedId')}</span>
              </div>
              {currentUser.username ? (
                <>
                  <h2
                    className={`text-base font-black leading-tight truncate mt-1 ${
                      activeAccountBannerUrl ? 'text-white drop-shadow-xs' : 'text-slate-900'
                    }`}
                  >
                    {currentUser.username}
                  </h2>
                  <p
                    className={`text-xs font-bold tabular-nums mt-0.5 ${
                      activeAccountBannerUrl ? 'text-white/90 drop-shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {formatUserPhoneId(currentUser.phoneNumber)}
                  </p>
                </>
              ) : (
                <h2
                  className={`text-sm font-black leading-tight tabular-nums mt-1 ${
                    activeAccountBannerUrl ? 'text-white drop-shadow-xs' : 'text-slate-900'
                  }`}
                >
                  {formatUserPhoneId(currentUser.phoneNumber)}
                </h2>
              )}
              <p
                className={`text-[11px] font-semibold mt-1 ${
                  activeAccountBannerUrl ? 'text-white/80 drop-shadow-xs' : 'text-slate-500'
                }`}
              >
                {t('joined')}: {new Date(currentUser.createdAt).toLocaleDateString()}
              </p>
            </div>
          </div>

          <button 
            onClick={openSettings}
            className={`w-10 h-10 shrink-0 transition-all rounded-xl border cursor-pointer active:scale-95 flex items-center justify-center shadow-2xs group ${
              activeAccountBannerUrl
                ? 'bg-white/15 hover:bg-white/25 text-white border-white/25 backdrop-blur-sm'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 border-slate-200/60'
            }`}
            aria-label="Settings"
            title="Account & Profile Settings"
          >
            <Settings size={18} className="group-hover:rotate-45 transition-transform duration-300" />
          </button>
        </div>

        {/* Unique User ID & Invite Code cleanly aligned across card bottom */}
        <div
          className={`relative z-10 mt-3.5 pt-3 border-t flex flex-wrap items-center gap-2 ${
            activeAccountBannerUrl ? 'border-white/20' : 'border-slate-100'
          }`}
        >
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyUserCode}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-black tracking-wider font-mono cursor-pointer transition-all border group ${
                activeAccountBannerUrl
                  ? 'bg-black/35 hover:bg-black/50 text-white border-white/20 backdrop-blur-xs'
                  : 'bg-slate-100 hover:bg-slate-200/80 active:bg-slate-200 text-slate-800 border-slate-200/70'
              }`}
              title="Click to copy ID"
            >
              <span>ID:{userUniqueCode}</span>
              <Copy
                size={11}
                className={
                  activeAccountBannerUrl
                    ? 'text-white/70 group-hover:text-white transition-colors'
                    : 'text-slate-400 group-hover:text-slate-700 transition-colors'
                }
              />
            </button>
            {copiedId && (
              <span className={`text-[10px] font-bold ${activeAccountBannerUrl ? 'text-emerald-300' : 'text-emerald-700'}`}>
                {t('copied') || 'Copied!'}
              </span>
            )}
          </div>

          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyInviteCode}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-black tracking-wider font-mono cursor-pointer transition-all border group ${
                activeAccountBannerUrl
                  ? 'bg-black/35 hover:bg-black/50 text-white border-white/20 backdrop-blur-xs'
                  : 'bg-slate-100 hover:bg-slate-200/80 active:bg-slate-200 text-slate-800 border-slate-200/70'
              }`}
              title="Click to copy Invite Code"
            >
              <span>Invite:{userInviteCode}</span>
              <Copy
                size={11}
                className={
                  activeAccountBannerUrl
                    ? 'text-white/70 group-hover:text-white transition-colors'
                    : 'text-slate-400 group-hover:text-slate-700 transition-colors'
                }
              />
            </button>
            {copiedInviteCode && (
              <span className={`text-[10px] font-bold ${activeAccountBannerUrl ? 'text-emerald-300' : 'text-emerald-700'}`}>
                {t('copied') || 'Copied!'}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 2. WALLET ASSETS BOARD - PREMIUM STYLING */}
      <div className="bg-gradient-to-br from-deep-forest to-[#1A3133] text-white rounded-3xl p-6 shadow-lg space-y-5 border border-slate-800 relative overflow-hidden">
        {/* Abstract design elements to look professional and branded */}
        <div className="absolute -right-10 -bottom-10 w-32 h-32 bg-bronze/10 rounded-full blur-2xl pointer-events-none" />
        <div className="absolute -left-10 -top-10 w-32 h-32 bg-deep-forest-light/50 rounded-full blur-2xl pointer-events-none" />
        
        <div className="flex justify-between items-center relative z-10">
          <div className="flex items-center gap-1.5">
            <RemoteIcon
              name="icon-wallet"
              alt=""
              className="w-3.5 h-3.5 object-contain"
              fallback={<Wallet size={14} className="text-amber-400" />}
            />
            <span className="text-[10px] text-slate-300 font-black tracking-widest uppercase">{t('walletBalance')}</span>
          </div>
        </div>
        
        <div className="relative z-10">
          <div className="flex items-baseline gap-1.5">
            <span className="text-3xl font-black tracking-tight text-white">
              {formatPrice(currentUser.walletBalance, { showUnit: false })}
            </span>
            <span className="text-sm text-amber-400 font-black">{currency}</span>
          </div>
        </div>
        
        <div className="grid grid-cols-2 gap-3 pt-4 border-t border-slate-700/40 relative z-10">
          <button 
            onClick={() => setRechargeModalOpen(true)}
            className="bg-bronze hover:bg-bronze-hover text-white font-black text-[10px] uppercase tracking-widest py-3 px-4 rounded-xl flex items-center justify-center gap-2 shadow-sm cursor-pointer transition-all active:scale-95 border border-bronze/20"
          >
            <RemoteIcon
              name="icon-recharge"
              alt=""
              className="w-3.5 h-3.5 object-contain"
              fallback={<ArrowUpRight size={13} className="text-amber-200" />}
            />
            {t('recharge')}
          </button>
          <button 
            onClick={() => setWithdrawModalOpen(true)}
            className="bg-slate-800/80 hover:bg-slate-800 border border-slate-700/50 text-white font-black text-[10px] uppercase tracking-widest py-3 px-4 rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95"
          >
            <RemoteIcon
              name="icon-withdraw"
              alt=""
              className="w-3.5 h-3.5 object-contain"
              fallback={<ArrowDownLeft size={13} className="text-slate-400" />}
            />
            {t('withdraw')}
          </button>
        </div>
      </div>

      {/* 3. CORE SERVICE MENU HUB */}
      <div className="bg-white rounded-3xl shadow-xs p-5 border border-slate-200/50 space-y-4">
        <h2 className="text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-100 pb-2">
          {t('accountLedgerServices')}
        </h2>
        
        <div className="divide-y divide-slate-100">
          {/* Recharge History */}
          <button 
            onClick={() => setActiveHistoryPanel('recharges')}
            className="w-full py-3 flex items-center justify-between group text-left cursor-pointer transition-colors hover:bg-slate-50/50 -mx-2 px-2 rounded-xl"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-amber-50 text-bronze flex items-center justify-center shrink-0 border border-amber-100/50 overflow-hidden">
                <RemoteIcon
                  name="icon-recharge"
                  alt=""
                  className="w-4 h-4 object-contain"
                  fallback={<ArrowUpRight size={15} />}
                />
              </div>
              <div>
                <span className="text-xs font-black text-slate-800 block">{t('rechargeHistory')}</span>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-black bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                {userRecharges.length}
              </span>
              <ChevronRight size={14} className="text-slate-300 group-hover:text-slate-500 transition-colors" />
            </div>
          </button>

          {/* Withdrawal History */}
          <button 
            onClick={() => setActiveHistoryPanel('withdrawals')}
            className="w-full py-3 flex items-center justify-between group text-left cursor-pointer transition-colors hover:bg-slate-50/50 -mx-2 px-2 rounded-xl"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-slate-50 text-slate-600 flex items-center justify-center shrink-0 border border-slate-200/50 overflow-hidden">
                <RemoteIcon
                  name="icon-withdraw"
                  alt=""
                  className="w-4 h-4 object-contain"
                  fallback={<ArrowDownLeft size={15} />}
                />
              </div>
              <div>
                <span className="text-xs font-black text-slate-800 block">{t('withdrawalLogs')}</span>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-black bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                {userWithdrawals.length}
              </span>
              <ChevronRight size={14} className="text-slate-300 group-hover:text-slate-500 transition-colors" />
            </div>
          </button>

          {/* Gift Box & Rewards */}
          <button 
            onClick={() => setActiveHistoryPanel('referrals')}
            className="w-full py-3 flex items-center justify-between group text-left cursor-pointer transition-colors hover:bg-slate-50/50 -mx-2 px-2 rounded-xl"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 border border-amber-100/50 overflow-hidden">
                <RemoteIcon
                  name="icon-gift"
                  alt=""
                  className="w-4 h-4 object-contain"
                  fallback={<Gift size={15} />}
                />
              </div>
              <div>
                <span className="text-xs font-black text-slate-800 block">
                  {localT[language]?.giftBoxTitle || 'Gift Box & Promo Rewards'}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-black bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                {localT[language]?.claimBadge || 'CLAIM'}
              </span>
              <ChevronRight size={14} className="text-slate-300 group-hover:text-slate-500 transition-colors" />
            </div>
          </button>

          {/* Bonus Records */}
          <button 
            onClick={() => setActiveHistoryPanel('bonuses')}
            className="w-full py-3 flex items-center justify-between group text-left cursor-pointer transition-colors hover:bg-slate-50/50 -mx-2 px-2 rounded-xl"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0 border border-rose-100/50 overflow-hidden">
                <RemoteIcon
                  name="icon-bonus"
                  alt=""
                  className="w-4 h-4 object-contain"
                  fallback={<Gift size={15} />}
                />
              </div>
              <div>
                <span className="text-xs font-black text-slate-800 block">{localT[language].bonusRecords}</span>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-black bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                {userBonuses.length}
              </span>
              <ChevronRight size={14} className="text-slate-300 group-hover:text-slate-500 transition-colors" />
            </div>
          </button>

          {/* Complete Ledger Log */}
          <button 
            onClick={() => setActiveHistoryPanel('transactions')}
            className="w-full py-3 flex items-center justify-between group text-left cursor-pointer transition-colors hover:bg-slate-50/50 -mx-2 px-2 rounded-xl"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 border border-indigo-100/50 overflow-hidden">
                <RemoteIcon
                  name="icon-history"
                  alt=""
                  className="w-4 h-4 object-contain"
                  fallback={<History size={14} />}
                />
              </div>
              <div>
                <span className="text-xs font-black text-slate-800 block">{t('fullStatementLedger')}</span>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-black bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                {userTransactions.length}
              </span>
              <ChevronRight size={14} className="text-slate-300 group-hover:text-slate-500 transition-colors" />
            </div>
          </button>

          {/* Completed Digital Tasks */}
          <button 
            onClick={() => setActiveHistoryPanel('orders')}
            className="w-full py-3 flex items-center justify-between group text-left cursor-pointer transition-colors hover:bg-slate-50/50 -mx-2 px-2 rounded-xl"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 border border-emerald-100/50 overflow-hidden">
                <RemoteIcon
                  name="icon-tasks"
                  alt=""
                  className="w-4 h-4 object-contain"
                  fallback={<FileSpreadsheet size={14} />}
                />
              </div>
              <div>
                <span className="text-xs font-black text-slate-800 block">{t('taskMatchesList')}</span>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-black bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                {userOrderRewards.length}
              </span>
              <ChevronRight size={14} className="text-slate-300 group-hover:text-slate-500 transition-colors" />
            </div>
          </button>

          {/* Register / Change Withdrawal Account */}
          <div className="w-full py-3 flex items-center justify-between group text-left transition-colors hover:bg-slate-50/50 -mx-2 px-2 rounded-xl">
            <button 
              type="button"
              onClick={openWithdrawalAccountModal}
              className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
            >
              {currentUser.withdrawalBank ? (
                <BankLogoBadge bankName={currentUser.withdrawalBank} size="md" className="!w-8 !h-8" />
              ) : (
                <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0 border border-amber-100/50 overflow-hidden">
                  <RemoteIcon
                    name="icon-bank"
                    alt=""
                    className="w-4 h-4 object-contain"
                    fallback={<Landmark size={14} />}
                  />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <span className="text-xs font-black text-slate-800 block">
                  {currentUser.withdrawalAccNo ? localT[language].currentlyRegistered : localT[language].registerWithdrawal}
                </span>
                {currentUser.withdrawalAccNo ? (
                  <span className="text-[10px] text-emerald-600 font-bold block mt-0.5 truncate">
                    {currentUser.withdrawalBank}: {maskAccountNumber(currentUser.withdrawalAccNo)} {currentUser.withdrawalAccName && `(${currentUser.withdrawalAccName})`}
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-400 font-bold block mt-0.5">
                    {localT[language].noRegisteredAccount}
                  </span>
                )}
              </div>
            </button>
            <div className="flex items-center gap-1.5 shrink-0">
              {currentUser.withdrawalAccNo ? (
                <button
                  type="button"
                  onClick={openWithdrawalAccountModal}
                  className="bg-amber-50 hover:bg-amber-100 active:scale-95 text-amber-800 font-black text-[9px] uppercase tracking-wider px-2.5 py-1.5 rounded-lg border border-amber-200/80 flex items-center gap-1 transition-all cursor-pointer shadow-2xs"
                  title="Change registered withdrawal account"
                >
                  <Edit3 size={11} className="text-amber-700" />
                  <span>{localT[language].changeWithdrawalAccount || 'Change'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={openWithdrawalAccountModal}
                  className="bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-700 font-black text-[9px] uppercase tracking-wider px-2.5 py-1.5 rounded-lg border border-slate-200 flex items-center gap-1 transition-all cursor-pointer"
                >
                  <Plus size={11} />
                  <span>{localT[language].saveAccount || 'Register'}</span>
                </button>
              )}
            </div>
          </div>

        </div>

        {(currentUser.role === 'admin' || isSamePhone(currentUser.phoneNumber, '0926193920')) && onToggleAdminView && (
          <div className="pt-2 border-t border-slate-100">
            <button
              onClick={() => onToggleAdminView(true)}
              className="w-full bg-slate-900 hover:bg-slate-800 text-white font-black text-[10px] uppercase tracking-widest py-3 rounded-xl text-center cursor-pointer transition-all hover:scale-[1.01] active:scale-[0.99] shadow-sm flex items-center justify-center gap-2"
            >
              🛡️ {t('openAdminPanel')}
            </button>
          </div>
        )}
      </div>

      {/* 6. SYSTEM SECURITY & LOGOUT PANEL */}
      <div className="space-y-3">
        <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest pl-1">{t('systemSecurity')}</h3>
        
        <div className="space-y-2">
          {/* Developer Factory reset - ADMIN ONLY */}
          {currentUser.role === 'admin' && (
            <button
              onClick={() => {
                setResetConfirmationInput('');
                setShowResetConfirm(true);
              }}
              className="w-full bg-white hover:bg-slate-50 text-slate-700 border border-slate-200/60 transition-all p-3.5 rounded-2xl flex items-center justify-between text-left shadow-2xs cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center shrink-0 border border-slate-200/30 group-hover:bg-red-50 group-hover:text-red-600 transition-colors">
                  <RefreshCw size={14} className="group-hover:rotate-180 transition-transform duration-500" />
                </div>
                <div>
                  <span className="text-xs font-black block text-slate-700 group-hover:text-red-700 transition-colors">{t('resetDatabaseEnv')}</span>
                </div>
              </div>
              <ChevronRight size={14} className="text-slate-300 group-hover:text-slate-500 transition-colors" />
            </button>
          )}

          {/* Push Notifications - ALL USERS */}
          <div className="space-y-1.5">
            <div className="w-full min-h-[56px] bg-white text-slate-700 border border-slate-200/60 transition-all p-3.5 rounded-2xl flex items-center justify-between gap-2 text-left shadow-2xs">
              <button
                type="button"
                onClick={async () => {
                  setNotifFeedback(null);
                  await toggleNotifications();
                }}
                className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
              >
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border transition-colors ${
                    notifEnabled && notifGranted
                      ? 'bg-emerald-50 text-emerald-600 border-emerald-200/60'
                      : 'bg-[#1C2B2D]/10 text-[#1C2B2D] border-[#1C2B2D]/10'
                  }`}
                >
                  <Bell size={14} />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-black block text-slate-700">
                    Push Notifications
                  </span>
                  <span className="text-[10px] font-bold text-slate-400 block truncate">
                    {notifEnabled && notifGranted
                      ? 'On'
                      : notifPermission === 'denied'
                        ? 'Blocked'
                        : notifPermission === 'unsupported'
                          ? 'Unavailable'
                          : notifEnabled
                            ? 'Tap to allow'
                            : 'Off'}
                  </span>
                </div>
              </button>

              <div className="flex items-center gap-2 shrink-0">
                {(currentUser.role === 'admin' || isSamePhone(currentUser.phoneNumber, '0926193920')) && notifEnabled && notifGranted && (
                  <button
                    type="button"
                    onClick={async () => {
                      const sent = await sendTestNotification();
                      setNotifFeedback(
                        sent
                          ? { tone: 'success', message: 'Test notification sent.' }
                          : { tone: 'neutral', message: 'Allow notifications in settings to receive alerts.' }
                      );
                      window.setTimeout(() => setNotifFeedback(null), 3500);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 active:scale-95 text-[10px] font-black text-slate-700 transition-all cursor-pointer"
                  >
                    Test
                  </button>
                )}

                {notifPermission === 'denied' && isNotifNativeAndroid ? (
                  <button
                    type="button"
                    onClick={() => void openNotifSettings()}
                    className="px-2.5 py-1 rounded-lg bg-[#1C2B2D] hover:bg-[#162224] active:scale-95 text-[10px] font-black text-white transition-all cursor-pointer"
                  >
                    Settings
                  </button>
                ) : (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={notifEnabled && notifGranted}
                    aria-label="Toggle push notifications"
                    onClick={async () => {
                      setNotifFeedback(null);
                      await toggleNotifications();
                    }}
                    className={`w-10 h-6 rounded-full p-0.5 transition-colors cursor-pointer flex items-center ${
                      notifEnabled && notifGranted
                        ? 'bg-emerald-500 justify-end'
                        : 'bg-slate-200 justify-start'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow-xs block" />
                  </button>
                )}
              </div>
            </div>

            {(currentUser.role === 'admin' || isSamePhone(currentUser.phoneNumber, '0926193920')) && notifFeedback && (
              <div
                role="status"
                aria-live="polite"
                className={`px-3.5 py-2 rounded-xl text-[11px] font-bold border flex items-center gap-2 ${
                  notifFeedback.tone === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200/80'
                    : 'bg-slate-100 text-slate-600 border-slate-200/80'
                }`}
              >
                <CheckCircle2 size={13} className="shrink-0 text-emerald-600" />
                <span>{notifFeedback.message}</span>
              </div>
            )}
          </div>

          {/* Device Passkey (Password Recovery) - ALL USERS */}
          <div className="space-y-1.5">
            <div className="w-full min-h-[56px] bg-white text-slate-700 border border-slate-200/60 transition-all p-3.5 rounded-2xl flex items-center justify-between gap-2 text-left shadow-2xs">
              <button
                type="button"
                disabled={passkeyBusy}
                onClick={() => void handleTogglePasskey()}
                className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer disabled:opacity-60"
              >
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border transition-colors ${
                    currentUser.passkeyEnabled
                      ? 'bg-emerald-50 text-emerald-600 border-emerald-200/60'
                      : 'bg-amber-50 text-amber-600 border-amber-200/60'
                  }`}
                >
                  <Fingerprint size={15} />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-black block text-slate-700">
                    Device Passkey
                  </span>
                  <span className="text-[10px] font-bold text-slate-400 block truncate">
                    {passkeyBusy
                      ? 'Verifying device...'
                      : currentUser.passkeyEnabled
                        ? 'Active for password recovery'
                        : 'Activate for password recovery'}
                  </span>
                </div>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={Boolean(currentUser.passkeyEnabled)}
                aria-label="Toggle Device Passkey"
                disabled={passkeyBusy}
                onClick={() => void handleTogglePasskey()}
                className={`w-10 h-6 rounded-full p-0.5 transition-colors cursor-pointer flex items-center shrink-0 disabled:opacity-60 ${
                  currentUser.passkeyEnabled
                    ? 'bg-emerald-500 justify-end'
                    : 'bg-slate-200 justify-start'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow-xs block" />
              </button>
            </div>

            {passkeyFeedback && (
              <div
                role="status"
                aria-live="polite"
                className={`px-3.5 py-2 rounded-xl text-[11px] font-bold border flex items-center gap-2 ${
                  passkeyFeedback.tone === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200/80'
                    : 'bg-red-50 text-red-700 border-red-200/80'
                }`}
              >
                {passkeyFeedback.tone === 'success' ? (
                  <CheckCircle2 size={13} className="shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle size={13} className="shrink-0 text-red-600" />
                )}
                <span>{passkeyFeedback.message}</span>
              </div>
            )}
          </div>

          {/* Check for Updates - ALL USERS */}
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => void checkManually()}
              disabled={isCheckingUpdate}
              className="w-full min-h-[56px] bg-white hover:bg-slate-50 disabled:opacity-75 text-slate-700 border border-slate-200/60 transition-all p-3.5 rounded-2xl flex items-center justify-between text-left shadow-2xs cursor-pointer group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[#1C2B2D]/10 text-[#1C2B2D] flex items-center justify-center shrink-0 border border-[#1C2B2D]/10 group-hover:bg-[#1C2B2D] group-hover:text-white transition-colors">
                  {isCheckingUpdate ? (
                    <RefreshCw size={14} className="animate-spin" />
                  ) : (
                    <Download size={14} />
                  )}
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-black block text-slate-700">
                    {isCheckingUpdate ? 'Checking for Updates...' : 'Check for Updates'}
                  </span>
                  <span className="text-[10px] font-bold text-slate-400 tabular-nums block">
                    Current version v{currentVersion}
                  </span>
                </div>
              </div>
              <ChevronRight size={14} className="text-slate-300 group-hover:text-slate-500 transition-colors shrink-0" />
            </button>

            {manualFeedback && (
              <div
                role="status"
                aria-live="polite"
                className={`px-3.5 py-2.5 rounded-xl text-[11px] font-bold border flex items-center gap-2 ${
                  manualFeedback.tone === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200/80'
                    : manualFeedback.tone === 'error'
                      ? 'bg-red-50 text-red-700 border-red-200/80'
                      : 'bg-slate-100 text-slate-600 border-slate-200/80'
                }`}
              >
                {manualFeedback.tone === 'success' ? (
                  <CheckCircle2 size={13} className="shrink-0 text-emerald-600" />
                ) : manualFeedback.tone === 'error' ? (
                  <AlertCircle size={13} className="shrink-0 text-red-500" />
                ) : (
                  <Clock size={13} className="shrink-0 text-slate-500" />
                )}
                <span>{manualFeedback.message}</span>
              </div>
            )}
          </div>

          {/* Secure Sign Out - ALL USERS */}
          <button
            onClick={logout}
            className="w-full bg-white hover:bg-red-50 text-slate-700 border border-slate-200/60 transition-all p-3.5 rounded-2xl flex items-center justify-between text-left shadow-2xs cursor-pointer group"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center shrink-0 border border-slate-200/30 group-hover:bg-red-500 group-hover:text-white transition-colors">
                <LogOut size={14} />
              </div>
              <div>
                <span className="text-xs font-black block text-slate-700 group-hover:text-red-700 transition-colors">{t('logout')}</span>
              </div>
            </div>
            <ChevronRight size={14} className="text-slate-300 group-hover:text-slate-500 transition-colors" />
          </button>
        </div>
      </div>




      {/* --- ALL DYNAMIC OVERLAY DRAWERS / MODALS FOR HISTORIES --- */}
      <AnimatePresence>
        {activeHistoryPanel !== 'none' && (
          <div className="fixed inset-0 bg-slate-900/60 flex items-end justify-center z-50 backdrop-blur-sm p-0">
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 25 }}
              className="bg-white rounded-t-[32px] w-full max-w-md h-[80vh] flex flex-col overflow-hidden shadow-2xl border-t border-slate-100 safe-bottom-pad"
            >
              <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center shrink-0 bg-slate-50">
                <div>
                  <h3 className="text-xs font-black text-slate-800 uppercase tracking-widest">
                    {activeHistoryPanel === 'recharges' && t('rechargeTransactions')}
                    {activeHistoryPanel === 'withdrawals' && t('withdrawalTransactions')}
                    {activeHistoryPanel === 'bonuses' && localT[language].bonusTransactions}
                    {activeHistoryPanel === 'transactions' && t('completeLedgerLog')}
                    {activeHistoryPanel === 'orders' && t('finishedMatchingTasks')}
                    {activeHistoryPanel === 'referrals' && (localT[language]?.giftBoxCenterTitle || 'Gift Box & Rewards Center')}
                  </h3>
                  <p className="text-[10px] text-slate-400 font-bold mt-0.5">
                    {activeHistoryPanel === 'referrals' ? (localT[language]?.giftBoxCenterSub || 'Redeem promo codes & claim daily gift box rewards') : activeHistoryPanel === 'bonuses' ? localT[language].bonusSub : t('etbAssetsLedger')}
                  </p>
                </div>
                <button
                  onClick={() => setActiveHistoryPanel('none')}
                  className="w-8 h-8 rounded-full bg-slate-200/70 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-800 transition-all"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Drawer Content */}
              <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-slate-50/50">
                
                {/* RECHARGES LIST */}
                {activeHistoryPanel === 'recharges' && (
                  userRecharges.length === 0 ? (
                    <div className="text-center py-12 text-xs text-slate-400 font-bold">{t('noRechargesFound')}</div>
                  ) : (
                    userRecharges.map(tx => (
                      <div 
                        key={tx.id} 
                        onClick={() => {
                          if (tx.status === 'pending') {
                            setSelectedPendingRecharge(tx);
                            setVerificationCodeInput('');
                            setVerificationError('');
                            setVerificationSuccess('');
                          }
                        }}
                        className={`bg-white border border-slate-100 rounded-2xl p-4 shadow-sm flex justify-between items-center transition-all ${
                          tx.status === 'pending' ? 'cursor-pointer hover:border-amber-400 hover:shadow-md hover:-translate-y-0.5 active:scale-[0.98]' : ''
                        }`}
                      >
                        <div className="space-y-1 min-w-0 pr-2">
                          <div className="flex items-center gap-2">
                            {tx.bankName && <BankLogoBadge bankName={tx.bankName} size="xs" />}
                            <span className="block text-xs font-black text-slate-800 truncate">{tx.bankName}</span>
                          </div>
                          <span className="block text-[10px] text-slate-400 font-medium">{t('refCode')}: {tx.accountNumberOrRef}</span>
                          <span className="block text-[9px] text-slate-400 flex items-center gap-0.5">
                            <Clock size={8} /> {new Date(tx.createdAt).toLocaleString()}
                          </span>
                          {tx.status === 'pending' && (
                            <span className="block text-[9px] text-amber-600 font-black flex items-center gap-1 animate-pulse mt-1">
                              👉 {language === 'pt' ? 'Clique para inserir o código de verificação' : 'Click to enter verification code'}
                            </span>
                          )}
                          {tx.status === 'approved' && (
                            <span className="block text-[9px] text-emerald-600 font-bold flex items-center gap-1 mt-1">
                              <CheckCircle2 size={10} className="text-emerald-600" />
                              {language === 'am' ? 'የተሳካ' : language === 'pt' ? 'Bem-sucedido' : 'Successful'}
                            </span>
                          )}
                        </div>
                        <div className="text-right">
                          <span className="block text-xs font-black text-amber-800 text-right">+{formatPrice(tx.amount)}</span>
                          <span className={`inline-block text-[8px] font-black uppercase px-2 py-0.5 rounded-full mt-1.5 ${
                            tx.status === 'pending' ? 'bg-amber-100 text-amber-700' :
                            tx.status === 'approved' ? 'bg-emerald-100 text-emerald-700' :
                            'bg-red-100 text-red-700'
                          }`}>
                            {tx.status === 'pending' 
                              ? t('pendingStatus') 
                              : tx.status === 'approved' 
                                ? (language === 'am' ? 'የተሳካ' : language === 'pt' ? 'BEM-SUCEDIDO' : 'SUCCESSFUL') 
                                : t('rejectedStatus')}
                          </span>
                        </div>
                      </div>
                    ))
                  )
                )}

                {/* WITHDRAWALS LIST */}
                {activeHistoryPanel === 'withdrawals' && (
                  userWithdrawals.length === 0 ? (
                    <div className="text-center py-12 text-xs text-slate-400 font-bold">{t('noWithdrawalsFound')}</div>
                  ) : (
                    userWithdrawals.map(tx => {
                      return (
                        <div 
                          key={tx.id} 
                          onClick={() => {
                            setSelectedPendingWithdrawal(tx);
                            setWithdrawalTaxRefInput(tx.taxRef || '');
                            setWithdrawalTaxScreenshot(tx.taxScreenshot || null);
                            setWithdrawalVerificationCode('');
                            setWithdrawalTaxError('');
                            setWithdrawalTaxSuccess('');
                          }}
                          className="bg-white border border-slate-200/80 hover:border-amber-300 p-4 rounded-2xl shadow-xs hover:shadow-md cursor-pointer transition-all active:scale-[0.99] flex justify-between items-center"
                        >
                          <div className="space-y-1 min-w-0 pr-2">
                            <div className="flex items-center gap-2">
                              {tx.bankName && <BankLogoBadge bankName={tx.bankName} size="xs" />}
                              <span className="block text-xs font-black text-slate-800 truncate">{tx.bankName}</span>
                            </div>
                            <span className="block text-[10px] text-slate-400 font-medium">{t('accountNumber')}: {maskAccountNumber(tx.accountNumberOrRef)}</span>
                            <span className="block text-[9px] text-slate-400 flex items-center gap-0.5">
                              <Clock size={8} /> {new Date(tx.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="block text-xs font-black text-red-500">-{formatPrice(tx.amount)}</span>
                            <span className={`inline-block text-[8px] font-black uppercase px-2.5 py-0.5 rounded-full mt-1.5 ${
                              tx.status === 'pending' ? 'bg-amber-100 text-amber-700' :
                              tx.status === 'tax_submitted' ? 'bg-blue-100 text-blue-700' :
                              tx.status === 'approved' ? 'bg-emerald-100 text-emerald-700' :
                              'bg-red-100 text-red-700'
                            }`}>
                              {tx.status === 'pending' ? (language === 'am' ? 'በመጠባበቅ ላይ ያለ ማውጣት' : language === 'pt' ? 'Retirada Pendente' : 'Pending Withdrawal') : 
                               tx.status === 'tax_submitted' ? (language === 'am' ? 'ማረጋገጫ በመጠባበቅ ላይ' : language === 'pt' ? 'Aprovação Pendente' : 'Pending Verification') :
                               tx.status === 'approved' ? (language === 'am' ? 'የተሳካ' : language === 'pt' ? 'Bem-sucedido' : 'Successful') : 
                               t('rejectedStatus')}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )
                )}

                {/* BONUSES LIST */}
                {activeHistoryPanel === 'bonuses' && (
                  userBonuses.length === 0 ? (
                    <div className="text-center py-12 text-xs text-slate-400 font-bold">{localT[language].noBonusesFound}</div>
                  ) : (
                    userBonuses.map(tx => {
                      const isWelcome = tx.type === 'welcome_bonus';
                      const isReferral = tx.type === 'referral_bonus';
                      const isSystem = tx.accountNumberOrRef === 'SYSTEM_MANUAL';
                      
                      let bonusLabel = t('bonus');
                      if (isWelcome) bonusLabel = t('registrationWelcomeBonus');
                      else if (isReferral) bonusLabel = t('referralWelcomeBonus');
                      else if (isSystem) bonusLabel = t('adminBalanceCredit');

                      return (
                        <div key={tx.id} className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm flex justify-between items-center">
                          <div className="space-y-1">
                            <span className="block text-xs font-black text-rose-600 uppercase tracking-wide">{bonusLabel}</span>
                            <span className="block text-[10px] text-slate-500 font-medium leading-relaxed max-w-[200px]">{formatPhoneNumbersInText(tx.description || '')}</span>
                            <span className="block text-[9px] text-slate-400 flex items-center gap-0.5">
                              <Clock size={8} /> {new Date(tx.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="block text-xs font-black text-emerald-600">+{formatPrice(tx.amount)}</span>
                            <span className="inline-block text-[8px] font-black uppercase bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full mt-1.5">
                              {t('approvedStatus')}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )
                )}

                {/* ALL LEDGER LIST */}
                {activeHistoryPanel === 'transactions' && (
                  userTransactions.length === 0 ? (
                    <div className="text-center py-12 text-xs text-slate-400 font-bold">{t('noLedgerActivities')}</div>
                  ) : (
                    userTransactions.map(tx => {
                      const isAddition = tx.type === 'recharge' || tx.type === 'reward' || tx.type === 'welcome_bonus';
                      return (
                        <div 
                          key={tx.id} 
                          onClick={() => {
                            if (tx.type === 'withdraw') {
                              setSelectedPendingWithdrawal(tx);
                              setWithdrawalTaxRefInput(tx.taxRef || '');
                              setWithdrawalTaxScreenshot(tx.taxScreenshot || null);
                              setWithdrawalVerificationCode('');
                              setWithdrawalTaxError('');
                              setWithdrawalTaxSuccess('');
                            }
                          }}
                          className={`bg-white border border-slate-100 rounded-2xl p-4 shadow-sm flex justify-between items-center ${
                            tx.type === 'withdraw' ? 'cursor-pointer hover:border-amber-300 transition-all active:scale-[0.99]' : ''
                          }`}
                        >
                          <div className="space-y-1">
                            <span className="block text-xs font-black text-slate-800 capitalize">{(tx.type || '').replace('_', ' ')}</span>
                            <span className="block text-[10px] text-slate-500 font-medium leading-relaxed max-w-[200px]">{formatPhoneNumbersInText(tx.description || '')}</span>
                            <span className="block text-[9px] text-slate-400 flex items-center gap-0.5">
                              <Clock size={8} /> {new Date(tx.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <div className="text-right shrink-0">
                            <span className={`block text-xs font-black ${isAddition ? 'text-emerald-600' : 'text-slate-800'}`}>
                              {isAddition ? '+' : '-'}{formatPrice(tx.amount)}
                            </span>
                            <span className={`inline-block text-[8px] font-black uppercase px-2.5 py-0.5 rounded-full mt-1.5 ${
                              tx.status === 'pending' ? 'bg-amber-100 text-amber-700' :
                              tx.status === 'tax_submitted' ? 'bg-blue-100 text-blue-700' :
                              tx.status === 'approved' || tx.status === 'completed' ? 'bg-emerald-100 text-emerald-700' :
                              'bg-red-100 text-red-700'
                            }`}>
                              {tx.type === 'withdraw'
                                ? (tx.status === 'pending' ? (language === 'am' ? 'በመጠባበቅ ላይ ያለ ማውጣት' : language === 'pt' ? 'Retirada Pendente' : 'Pending Withdrawal')
                                  : tx.status === 'tax_submitted' ? (language === 'am' ? 'ማረጋገጫ በመጠባበቅ ላይ' : language === 'pt' ? 'Aprovação Pendente' : 'Pending Verification')
                                  : (tx.status === 'approved' || tx.status === 'completed') ? (language === 'am' ? 'የተሳካ' : language === 'pt' ? 'Bem-sucedido' : 'Successful')
                                  : t('rejectedStatus'))
                                : (tx.status === 'pending' ? t('pendingStatus') : (tx.status === 'approved' || tx.status === 'completed') ? t('approvedStatus') : t('rejectedStatus'))}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )
                )}

                {/* COMPLETED ORDERS COMMISSION */}
                {activeHistoryPanel === 'orders' && (
                  userOrderRewards.length === 0 ? (
                    <div className="text-center py-12 text-xs text-slate-400 font-bold">{t('noMatchedOrders')}</div>
                  ) : (
                    userOrderRewards.map(tx => (
                      <div key={tx.id} className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm flex justify-between items-center">
                        <div className="space-y-1">
                          <span className="block text-xs font-black text-emerald-800">{t('taskCompletedReward')}</span>
                          <p className="text-[10px] text-slate-500 font-medium leading-normal max-w-[220px]">{formatPhoneNumbersInText(tx.description || '')}</p>
                          <span className="block text-[9px] text-slate-400 flex items-center gap-0.5">
                            <Clock size={8} /> {new Date(tx.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="block text-xs font-black text-emerald-600">+{formatPrice(tx.amount)}</span>
                          <span className="inline-block text-[8px] font-black uppercase bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full mt-1.5">
                            {t('unlocked')}
                          </span>
                        </div>
                      </div>
                    ))
                  )
                )}

                {/* GIFT BOX CENTER DETAILS */}
                {activeHistoryPanel === 'referrals' && (
                  <div className="space-y-4">
                    <div className="bg-gradient-to-br from-amber-500 via-amber-600 to-amber-700 text-white rounded-2xl p-5 border border-amber-400 space-y-4 shadow-sm">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 bg-white rounded-xl flex items-center justify-center text-amber-600 shrink-0 shadow-sm font-bold select-none">
                          <Gift size={16} />
                        </div>
                        <div>
                          <h3 className="text-xs font-black uppercase tracking-wider text-white">
                            {localT[language]?.giftCenter || 'Gift Center'}
                          </h3>
                        </div>
                      </div>

                      {myTabGiftMsg && (
                        <div className={`p-3 rounded-xl text-xs font-bold ${
                          myTabGiftMsg.type === 'success' ? 'bg-emerald-900/80 text-emerald-100 border border-emerald-400' : 'bg-red-900/80 text-red-100 border border-red-400'
                        }`}>
                          {myTabGiftMsg.text}
                        </div>
                      )}

                      <div className="bg-black/20 border border-white/20 rounded-xl p-3 space-y-2">
                        <span className="block text-[10px] uppercase font-extrabold tracking-wider text-amber-100">
                          {localT[language]?.enterGiftCode || 'Enter Gift Code'}
                        </span>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={myTabGiftCodeInput}
                            onChange={(e) => setMyTabGiftCodeInput(e.target.value)}
                            placeholder={localT[language]?.enterGiftCode || 'Enter Gift Code'}
                            className="flex-1 bg-white/20 border border-white/30 text-white placeholder-amber-200/70 font-mono font-bold text-xs px-3 py-2 rounded-lg focus:outline-none uppercase"
                          />
                          <button
                            type="button"
                            disabled={myTabRedeeming || !myTabGiftCodeInput.trim()}
                            onClick={handleMyTabRedeem}
                            className="bg-white hover:bg-amber-50 disabled:opacity-50 text-slate-900 font-black text-[10px] uppercase tracking-wider px-4 py-2 rounded-lg transition-all cursor-pointer shadow-xs"
                          >
                            {localT[language]?.redeem || 'Redeem'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showResetConfirm && (
          <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 backdrop-blur-sm p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="bg-white rounded-[24px] w-full max-w-sm overflow-hidden shadow-2xl border border-slate-100 flex flex-col"
            >
              <div className="px-6 pt-6 pb-4 flex justify-between items-center bg-red-50 border-b border-red-100/50">
                <div className="flex items-center gap-2">
                  <AlertCircle className="text-red-600" size={18} />
                  <h3 className="text-xs font-black text-slate-800 uppercase tracking-widest">
                    {t('confirmResetTitle')}
                  </h3>
                </div>
                <button
                  onClick={() => setShowResetConfirm(false)}
                  className="w-7 h-7 rounded-full bg-red-100/50 hover:bg-red-100 flex items-center justify-center text-red-600 hover:text-red-800 transition-all cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>

              <div className="p-6 space-y-4">
                <p className="text-[11px] text-slate-500 font-medium leading-relaxed">
                  {t('confirmResetWarning')}
                </p>

                <div className="space-y-1.5">
                  <label className="block text-[9px] font-black uppercase tracking-wider text-slate-400">
                    {t('confirmResetInputLabel')}
                  </label>
                  <input
                    type="text"
                    value={resetConfirmationInput}
                    onChange={(e) => setResetConfirmationInput(e.target.value)}
                    placeholder="RESET"
                    className="w-full bg-slate-50 border border-slate-200 focus:border-red-400 focus:ring-1 focus:ring-red-400 rounded-xl px-3.5 py-2 text-xs font-mono uppercase tracking-widest text-slate-800 focus:outline-none transition-all placeholder:text-slate-300"
                  />
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    onClick={() => setShowResetConfirm(false)}
                    className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-600 font-black text-[10px] uppercase tracking-wider py-3 rounded-xl text-center cursor-pointer transition-all active:scale-[0.98]"
                  >
                    {t('cancel')}
                  </button>
                  <button
                    disabled={resetConfirmationInput.trim().toUpperCase() !== 'RESET'}
                    onClick={async () => {
                      setShowResetConfirm(false);
                      await factoryReset();
                    }}
                    className="flex-1 bg-red-600 hover:bg-red-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-black text-[10px] uppercase tracking-wider py-3 rounded-xl text-center cursor-pointer transition-all active:scale-[0.98] shadow-sm flex items-center justify-center gap-1.5"
                  >
                    <RefreshCw size={11} /> {t('confirmResetButton')}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}

        {showSettingsModal && (
          <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 backdrop-blur-sm p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="bg-white rounded-[28px] w-full max-w-sm overflow-hidden shadow-2xl border border-slate-100 flex flex-col"
            >
              {/* Header */}
              <div className="px-6 pt-6 pb-4 flex justify-between items-center bg-slate-50 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Settings className="text-amber-500" size={18} />
                  <h3 className="text-xs font-black text-slate-800 uppercase tracking-widest">
                    {localT[language].accountSettings}
                  </h3>
                </div>
                <button
                  onClick={() => setShowSettingsModal(false)}
                  className="w-7 h-7 rounded-full bg-slate-200/50 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-800 transition-all cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>

              {/* Form Content */}
              <form onSubmit={handleUpdateSettings} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
                {currentUser.mustChangePassword && (
                  <div className="bg-amber-50 text-amber-900 border border-amber-200/80 text-[11px] font-bold p-3 rounded-xl flex items-start gap-2">
                    <ShieldAlert size={15} className="shrink-0 text-amber-600 mt-0.5" />
                    <span>
                      You signed in with a temporary password. Enter and save your new permanent password below.
                    </span>
                  </div>
                )}

                {settingsError && (
                  <div className="bg-red-50 text-red-600 border border-red-100 text-[10px] font-black p-3 rounded-xl flex items-center gap-2">
                    <ShieldAlert size={14} className="shrink-0" />
                    <span>{settingsError}</span>
                  </div>
                )}

                {settingsSuccess && (
                  <div className="bg-emerald-50 text-emerald-600 border border-emerald-100 text-[10px] font-black p-3 rounded-xl flex items-center gap-2">
                    <CheckCircle2 size={14} className="shrink-0" />
                    <span>{settingsSuccess}</span>
                  </div>
                )}

                {/* PROFILE PICTURE UPLOADER SECTION */}
                <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-4 flex flex-col items-center text-center space-y-3">
                  <div className="flex items-center justify-between w-full px-1">
                    <label className="block text-[9px] font-black uppercase tracking-wider text-slate-500">
                      {localT[language].profilePicture}
                    </label>
                    {settingsProfileImage && (
                      <button
                        type="button"
                        onClick={() => setSettingsProfileImage(null)}
                        className="text-[9px] font-bold text-red-500 hover:text-red-700 inline-flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Trash2 size={10} />
                        <span>{localT[language].removePhoto}</span>
                      </button>
                    )}
                  </div>

                  {/* Avatar Upload Drop Zone */}
                  <div 
                    onClick={() => profileFileInputRef.current?.click()}
                    onDragOver={(e) => { e.preventDefault(); setProfileDragActive(true); }}
                    onDragLeave={() => setProfileDragActive(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setProfileDragActive(false);
                      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                        handleProfileImageFile(e.dataTransfer.files[0]);
                      }
                    }}
                    className={`relative w-24 h-24 rounded-2xl overflow-hidden cursor-pointer group border-2 transition-all shadow-sm flex items-center justify-center ${
                      profileDragActive 
                        ? 'border-amber-500 bg-amber-50 ring-4 ring-amber-500/20 scale-105' 
                        : 'border-slate-200 bg-white hover:border-amber-400'
                    }`}
                    title="Click or drag an image to upload"
                  >
                    {profileImageUploading ? (
                      <div className="flex flex-col items-center justify-center text-amber-600 gap-1">
                        <RefreshCw size={24} className="animate-spin" />
                        <span className="text-[8px] font-bold uppercase">Processing</span>
                      </div>
                    ) : settingsProfileImage ? (
                      <img
                        src={settingsProfileImage}
                        alt="Profile Preview"
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-deep-forest to-deep-forest-light flex items-center justify-center text-amber-400">
                        <UserIcon size={36} />
                      </div>
                    )}

                    {/* Hover Camera Overlay */}
                    <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white gap-1">
                      <Camera size={20} />
                      <span className="text-[8px] font-black uppercase tracking-wider">
                        {settingsProfileImage ? localT[language].changePhoto : localT[language].uploadPhoto}
                      </span>
                    </div>

                    {/* Camera Floating Badge */}
                    <div className="absolute bottom-1 right-1 bg-amber-500 text-white rounded-lg p-1 shadow-md border border-white">
                      <Camera size={11} />
                    </div>
                  </div>

                  {/* Hidden File Input */}
                  <input
                    ref={profileFileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/jpg"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        handleProfileImageFile(e.target.files[0]);
                      }
                    }}
                  />

                  {/* Action Buttons */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => profileFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200/80 rounded-xl text-[10px] font-black uppercase tracking-wide transition-all cursor-pointer active:scale-95 shadow-2xs"
                    >
                      <UploadCloud size={12} className="text-amber-600" />
                      <span>{settingsProfileImage ? localT[language].changePhoto : localT[language].uploadPhoto}</span>
                    </button>
                  </div>

                  <p className="text-[9px] text-slate-400 font-medium">
                    {localT[language].photoHint}
                  </p>
                </div>

                {/* User Name Input */}
                <div className="space-y-1.5">
                  <label className="block text-[9px] font-black uppercase tracking-wider text-slate-400">
                    {lt.userNameLabel || 'User Name'}
                  </label>
                  <input
                    type="text"
                    value={settingsUsername}
                    onChange={(e) => setSettingsUsername(e.target.value)}
                    placeholder={lt.userNamePlaceholder || "e.g. Abeba Kebede"}
                    maxLength={32}
                    className="w-full bg-slate-50 border border-slate-200 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none transition-all font-semibold"
                  />
                  <p className="text-[9px] text-slate-400 font-medium">
                    {lt.userNameHint || 'Displayed above your phone number across Homepage and My page.'}
                  </p>
                </div>

                {/* Phone Input */}
                <div className="space-y-1.5">
                  <label className="block text-[9px] font-black uppercase tracking-wider text-slate-400">
                    {localT[language].phoneNumberLabel}
                  </label>
                  <input
                    type="tel"
                    required
                    value={settingsPhone}
                    onChange={(e) => setSettingsPhone(e.target.value)}
                    placeholder="e.g. 0912345678"
                    className="w-full bg-slate-50 border border-slate-200 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none transition-all font-semibold"
                  />
                </div>

                {/* Unique User ID (Read-only) */}
                <div className="space-y-1.5">
                  <label className="block text-[9px] font-black uppercase tracking-wider text-slate-400">
                    User ID (Unique Code)
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 bg-slate-100 border border-slate-200/80 rounded-xl px-3.5 py-2.5 text-xs font-mono font-black text-slate-800 flex items-center justify-between">
                      <span>ID:{userUniqueCode}</span>
                      <span className="text-[10px] text-slate-400 font-sans font-medium uppercase tracking-wider">Unique</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyUserCode}
                      className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl flex items-center gap-1 cursor-pointer transition-colors active:scale-95 shadow-2xs border border-slate-200/60"
                      title="Copy User ID"
                    >
                      <Copy size={13} /> {copiedId ? (t('copied') || 'Copied!') : (t('copy') || 'Copy')}
                    </button>
                  </div>
                  <p className="text-[9px] text-slate-400 font-medium">
                    Your permanent unique account code for verification and support.
                  </p>
                </div>

                {/* Password Input */}
                <div className="space-y-2">
                  <label className="block text-[9px] font-black uppercase tracking-wider text-slate-400">
                    {localT[language].newPasswordLabel}
                  </label>
                  <div className="relative">
                    <input
                      type={showSettingsPassword ? 'text' : 'password'}
                      value={settingsPassword}
                      onChange={(e) => setSettingsPassword(e.target.value)}
                      placeholder={
                        currentUser.mustChangePassword
                          ? 'Enter new permanent password (min 6 chars)'
                          : localT[language].newPasswordPlaceholder
                      }
                      className="w-full bg-slate-50 border border-slate-200 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-xl pl-3.5 pr-9 py-2.5 text-xs text-slate-800 focus:outline-none transition-all font-semibold"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSettingsPassword((prev) => !prev)}
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showSettingsPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                  {settingsPassword.trim().length > 0 && (
                    <input
                      type={showSettingsPassword ? 'text' : 'password'}
                      value={settingsConfirmPassword}
                      onChange={(e) => setSettingsConfirmPassword(e.target.value)}
                      placeholder="Confirm new password"
                      className="w-full bg-slate-50 border border-slate-200 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none transition-all font-semibold"
                    />
                  )}
                  <p className="text-[9px] text-slate-400 font-medium">
                    {localT[language].newPasswordPlaceholder}
                  </p>
                </div>

                {/* Device Passkey Recovery Shortcut */}
                <div className="pt-2 border-t border-slate-100 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-[9px] font-black uppercase tracking-wider text-slate-400">
                      Device Passkey (Recovery)
                    </label>
                    <span
                      className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${
                        currentUser.passkeyEnabled
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                          : 'bg-amber-50 text-amber-700 border border-amber-200/80'
                      }`}
                    >
                      {currentUser.passkeyEnabled ? 'Active' : 'Not Activated'}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={passkeyBusy}
                    onClick={() => void handleTogglePasskey()}
                    className="w-full p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/80 flex items-center justify-between transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <div className="flex items-center gap-2 min-w-0 text-left">
                      <Fingerprint size={15} className={currentUser.passkeyEnabled ? 'text-emerald-600 shrink-0' : 'text-amber-600 shrink-0'} />
                      <span className="text-[11px] font-bold text-slate-700 truncate">
                        {passkeyBusy
                          ? 'Verifying...'
                          : currentUser.passkeyEnabled
                            ? 'Tap to turn off passkey'
                            : 'Activate Fingerprint / Face ID / PIN / Pattern'}
                      </span>
                    </div>
                    <span className="text-[10px] font-black text-amber-600 shrink-0 ml-2">
                      {currentUser.passkeyEnabled ? 'Disable' : 'Activate'}
                    </span>
                  </button>
                </div>

                {/* Registered Withdrawal Account Shortcut */}
                <div className="pt-2 border-t border-slate-100 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-[9px] font-black uppercase tracking-wider text-slate-400">
                      {localT[language].currentlyRegistered || 'Withdrawal Account'}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setShowSettingsModal(false);
                        openWithdrawalAccountModal();
                      }}
                      className="text-[9px] font-black text-amber-600 hover:text-amber-700 flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 size={10} />
                      <span>{currentUser.withdrawalAccNo ? (localT[language].changeWithdrawalAccount || 'Change') : (localT[language].saveAccount || 'Register')}</span>
                    </button>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between">
                    <div className="flex items-center gap-2 min-w-0">
                      <Landmark size={14} className="text-amber-600 shrink-0" />
                      <span className="text-xs font-semibold text-slate-700 truncate">
                        {currentUser.withdrawalAccNo ? `${currentUser.withdrawalBank} • ${maskAccountNumber(currentUser.withdrawalAccNo)}` : localT[language].noRegisteredAccount}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Buttons */}
                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowSettingsModal(false)}
                    className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-600 font-black text-[10px] uppercase tracking-wider py-3 rounded-xl text-center cursor-pointer transition-all active:scale-[0.98]"
                  >
                    {t('cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={settingsLoading === 'true'}
                    className="flex-1 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 disabled:from-slate-300 disabled:to-slate-300 disabled:text-slate-400 text-white font-black text-[10px] uppercase tracking-wider py-3 rounded-xl text-center cursor-pointer transition-all active:scale-[0.98] shadow-sm flex items-center justify-center gap-1.5"
                  >
                    {settingsLoading === 'true' ? localT[language].updating : localT[language].saveChanges}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}

        {showWithdrawalAccountModal && (
          <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 backdrop-blur-sm p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="bg-white rounded-[28px] w-full max-w-sm overflow-hidden shadow-2xl border border-slate-100 flex flex-col"
            >
              {/* Header */}
              {(() => {
                const isAccountRegistered = !!(currentUser.withdrawalBank || currentUser.withdrawalAccNo);
                return (
                  <>
                    <div className="px-6 pt-6 pb-4 flex justify-between items-center bg-slate-50 border-b border-slate-100">
                      <div className="flex items-center gap-2">
                        <Landmark className="text-amber-500" size={18} />
                        <h3 className="text-xs font-black text-slate-800 uppercase tracking-widest">
                          {isAccountRegistered ? (localT[language].changeWithdrawalAccount || 'CHANGE WITHDRAWAL ACCOUNT') : localT[language].registerWithdrawal}
                        </h3>
                      </div>
                      <button
                        onClick={() => setShowWithdrawalAccountModal(false)}
                        className="w-7 h-7 rounded-full bg-slate-200/50 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-800 transition-all cursor-pointer"
                      >
                        <X size={14} />
                      </button>
                    </div>

                    {/* Form Content */}
                    <form onSubmit={handleWithdrawalAccountSubmit} className="p-6 space-y-4">
                      {isAccountRegistered && (
                        <div className="bg-amber-50/70 border border-amber-200/80 rounded-2xl p-3.5 space-y-2.5 transition-all">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2.5 min-w-0 pr-2">
                              {currentUser.withdrawalBank && (
                                <BankLogoBadge bankName={currentUser.withdrawalBank} size="md" />
                              )}
                              <div className="min-w-0">
                                <span className="text-[9px] font-black uppercase tracking-wider text-amber-800 block">
                                  {localT[language].currentRegisteredAccount || 'Current Registered Account'}
                                </span>
                                <span className="text-xs font-bold text-slate-800 block mt-0.5 truncate">
                                  {currentUser.withdrawalBank}
                                </span>
                                <span className="text-[10px] font-mono text-slate-600 block truncate">
                                  {maskAccountNumber(currentUser.withdrawalAccNo || '')} {currentUser.withdrawalAccName ? `• ${currentUser.withdrawalAccName}` : ''}
                                </span>
                              </div>
                            </div>
                            {!showRemoveConfirm && (
                              <button
                                type="button"
                                onClick={() => setShowRemoveConfirm(true)}
                                disabled={withdrawalAccLoading}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-200 text-rose-600 font-black text-[9px] uppercase tracking-wider transition-all cursor-pointer shadow-2xs active:scale-95 shrink-0"
                                title={localT[language].removeAccount || 'Remove account'}
                              >
                                <Trash2 size={12} />
                                <span>{localT[language].removeAccount || 'Remove Account'}</span>
                              </button>
                            )}
                          </div>

                          {showRemoveConfirm && (
                            <motion.div
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: 'auto' }}
                              exit={{ opacity: 0, height: 0 }}
                              className="pt-2.5 border-t border-amber-200/70 space-y-2"
                            >
                              <div className="flex items-start gap-1.5 text-rose-700 bg-rose-50/80 p-2 rounded-xl border border-rose-200/60">
                                <AlertTriangle size={14} className="shrink-0 text-rose-600 mt-0.5" />
                                <span className="text-[10px] font-bold leading-tight">
                                  {localT[language].confirmRemoveAccount || 'Are you sure you want to remove your registered withdrawal account?'}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={handleConfirmRemoveWithdrawalAccount}
                                  disabled={withdrawalAccLoading}
                                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-[10px] uppercase tracking-wider shadow-xs active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                                >
                                  {withdrawalAccLoading ? (
                                    <RefreshCw size={12} className="animate-spin" />
                                  ) : (
                                    <Trash2 size={12} />
                                  )}
                                  <span>{withdrawalAccLoading ? (localT[language].updating || 'Removing...') : (localT[language].removeAccount || 'Confirm Remove')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setShowRemoveConfirm(false)}
                                  disabled={withdrawalAccLoading}
                                  className="py-2 px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-black text-[10px] uppercase tracking-wider transition-all cursor-pointer active:scale-95"
                                >
                                  {t('cancel')}
                                </button>
                              </div>
                            </motion.div>
                          )}
                        </div>
                      )}

                      {withdrawalAccError && (
                        <div className="bg-red-50 text-red-600 border border-red-100 text-[10px] font-black p-3 rounded-xl flex items-center gap-2">
                          <ShieldAlert size={14} className="shrink-0" />
                          <span>{withdrawalAccError}</span>
                        </div>
                      )}

                      {withdrawalAccSuccess && (
                        <div className="bg-emerald-50 text-emerald-600 border border-emerald-100 text-[10px] font-black p-3 rounded-xl flex items-center gap-2">
                          <CheckCircle2 size={14} className="shrink-0" />
                          <span>{withdrawalAccSuccess}</span>
                        </div>
                      )}

                      {/* Bank / Method Selection */}
                      <div className="relative space-y-1.5">
                        <label className="block text-[9px] font-black uppercase tracking-wider text-slate-400">
                          {localT[language].payoutBank}
                        </label>
                        <button
                          type="button"
                          onClick={() => setShowBankDropdown(!showBankDropdown)}
                          className="w-full bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-xl px-3.5 py-2 text-xs text-slate-800 font-semibold flex items-center justify-between gap-2 transition-all cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {withdrawalBank && (
                              <BankLogoBadge
                                bankName={withdrawalBank}
                                fallbackFlag={
                                  COUNTRY_LOCAL_METHODS.find(m => m.bank === withdrawalBank)?.flag ||
                                  (ETH_BANKS.includes(withdrawalBank) ? '🇪🇹' : undefined)
                                }
                                fallbackIcon={INT_WITHDRAW_METHODS.includes(withdrawalBank) ? 'card' : 'bank'}
                                size="sm"
                              />
                            )}
                            <span className="truncate">
                              {withdrawalBank || 'Select Bank / Method'}
                            </span>
                          </div>
                          {showBankDropdown ? (
                            <ChevronUp size={14} className="text-slate-400 shrink-0" />
                          ) : (
                            <ChevronDown size={14} className="text-slate-400 shrink-0" />
                          )}
                        </button>

                        {showBankDropdown && (
                          <motion.div
                            initial={{ opacity: 0, y: -8 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="absolute left-0 right-0 mt-1 bg-white border border-slate-200/80 rounded-2xl shadow-xl z-30 max-h-56 overflow-y-auto p-1.5 space-y-1"
                          >
                            {/* LOCAL METHODS */}
                            <div className="px-2.5 py-1 text-[8px] font-extrabold text-slate-400 uppercase tracking-widest bg-slate-50 rounded-lg">
                              📍 Local Methods
                            </div>
                            
                            {isEth ? (
                              ETH_BANKS.map((bank, index) => {
                                const isComingSoon = ['United Bank (Hibret Bank)', 'Nib International Bank', 'Wegagen Bank'].includes(bank);
                                if (isComingSoon) {
                                  return (
                                    <div
                                      key={`eth-${index}`}
                                      className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-between gap-2 opacity-60 bg-slate-50/30 cursor-not-allowed select-none"
                                    >
                                      <div className="flex items-center gap-2 min-w-0">
                                        <BankLogoBadge bankName={bank} fallbackFlag="🇪🇹" size="sm" />
                                        <span className="text-slate-400 truncate">{bank}</span>
                                      </div>
                                      <span className="text-[8px] bg-amber-100 text-amber-800 font-extrabold uppercase px-1.5 py-0.5 rounded tracking-wider shrink-0">
                                        {localT[language].comingSoon}
                                      </span>
                                    </div>
                                  );
                                }
                                return (
                                  <button
                                    key={`eth-${index}`}
                                    type="button"
                                    onClick={() => {
                                      setWithdrawalBank(bank);
                                      setShowBankDropdown(false);
                                    }}
                                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-between gap-2 hover:bg-slate-50 ${
                                      withdrawalBank === bank ? 'text-amber-600 bg-amber-50/40 font-black' : 'text-slate-600'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <BankLogoBadge bankName={bank} fallbackFlag="🇪🇹" size="sm" />
                                      <span className="truncate">{bank}</span>
                                    </div>
                                    {withdrawalBank === bank && <Check size={12} className="text-amber-600 shrink-0" />}
                                  </button>
                                );
                              })
                            ) : (
                              (() => {
                                const code = getUserCountryCode(currentUser.phoneNumber);
                                const matchedMethods = COUNTRY_LOCAL_METHODS.filter(m => m.countryCode === code);
                                if (matchedMethods.length === 0) {
                                  return <div className="px-3 py-1.5 text-[10px] text-slate-400 font-semibold">No local methods available</div>;
                                }
                                return matchedMethods.map((method, index) => (
                                  <button
                                    key={`other-${index}`}
                                    type="button"
                                    onClick={() => {
                                      setWithdrawalBank(method.bank);
                                      setShowBankDropdown(false);
                                    }}
                                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-between gap-2 hover:bg-slate-50 ${
                                      withdrawalBank === method.bank ? 'text-amber-600 bg-amber-50/40 font-black' : 'text-slate-600'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <BankLogoBadge bankName={method.bank} fallbackFlag={method.flag} size="sm" />
                                      <span className="truncate">{method.bank}</span>
                                    </div>
                                    {withdrawalBank === method.bank && <Check size={12} className="text-amber-600 shrink-0" />}
                                  </button>
                                ));
                              })()
                            )}

                            {/* INTERNATIONAL METHODS */}
                            <div className="px-2.5 py-1 text-[8px] font-extrabold text-slate-400 uppercase tracking-widest bg-slate-50 rounded-lg mt-1">
                              🌐 International / Crypto
                            </div>
                            {INT_WITHDRAW_METHODS.map((bank, index) => (
                              <div
                                key={`int-${index}`}
                                className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-between gap-2 opacity-60 bg-slate-50/30 cursor-not-allowed select-none"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <BankLogoBadge bankName={bank} fallbackIcon="card" size="sm" />
                                  <span className="text-slate-400 truncate">{bank}</span>
                                </div>
                                <span className="text-[8px] bg-amber-100 text-amber-800 font-extrabold uppercase px-1.5 py-0.5 rounded tracking-wider shrink-0">
                                  {localT[language].comingSoon}
                                </span>
                              </div>
                            ))}
                          </motion.div>
                        )}

                        {withdrawalBank.toLowerCase().includes('telebirr') && (
                          <div className="mt-2 bg-emerald-50 border border-emerald-200/80 rounded-xl p-2.5 text-[9px] font-bold text-emerald-900 space-y-1">
                            <div className="flex items-center gap-1.5 text-emerald-800 font-extrabold uppercase tracking-wider">
                              <span>📱 {localT[language].telebirrRulesTitle || 'Telebirr Payout Rules'}</span>
                            </div>
                            <ul className="list-disc list-inside space-y-0.5 text-emerald-700 font-medium">
                              <li>{localT[language].telebirrMinRule || 'Minimum withdrawal: 50,000 ETB'}</li>
                              <li>{localT[language].telebirrMaxRule || 'Maximum per single transaction: 75,000 ETB'}</li>
                              <li>{localT[language].telebirrDailyRule || 'Daily total limit: 150,000 ETB'}</li>
                            </ul>
                          </div>
                        )}
                      </div>

                      {/* Account Holder Name Input */}
                      <div className="space-y-1.5">
                        <label className="block text-[9px] font-black uppercase tracking-wider text-slate-400">
                          {localT[language].withdrawalAccName}
                        </label>
                        <input
                          type="text"
                          required
                          value={withdrawalAccName}
                          onChange={(e) => setWithdrawalAccName(e.target.value)}
                          placeholder={localT[language].userNamePlaceholder || "e.g. Abeba Kebede"}
                          className="w-full bg-slate-50 border border-slate-200 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none transition-all font-semibold"
                        />
                      </div>

                      {/* Account Number Input */}
                      <div className="space-y-1.5">
                        <label className="block text-[9px] font-black uppercase tracking-wider text-slate-400">
                          {localT[language].withdrawalAccNo}
                        </label>
                        <input
                          type="text"
                          required
                          value={withdrawalAccNo}
                          onChange={(e) => setWithdrawalAccNo(e.target.value)}
                          placeholder={withdrawalBank.toLowerCase().includes('telebirr') ? (localT[language].telebirrAccPlaceholder || 'e.g. 09xxxxxxxx (Telebirr Phone Number)') : (localT[language].accPlaceholder || 'e.g. Bank Account or Wallet number')}
                          className="w-full bg-slate-50 border border-slate-200 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none transition-all font-semibold"
                        />
                      </div>

                      {/* Save / Update Button */}
                      <div className="flex gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => setShowWithdrawalAccountModal(false)}
                          className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-600 font-black text-[10px] uppercase tracking-wider py-3 rounded-xl text-center cursor-pointer transition-all active:scale-[0.98]"
                        >
                          {t('cancel')}
                        </button>
                        <button
                          type="submit"
                          disabled={withdrawalAccLoading}
                          className="flex-1 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 disabled:from-slate-300 disabled:to-slate-300 disabled:text-slate-400 text-white font-black text-[10px] uppercase tracking-wider py-3 rounded-xl text-center cursor-pointer transition-all active:scale-[0.98] shadow-sm flex items-center justify-center gap-1.5"
                        >
                          {withdrawalAccLoading
                            ? localT[language].updating
                            : isAccountRegistered
                              ? (localT[language].updateAccount || 'Update Account')
                              : localT[language].saveAccount}
                        </button>
                      </div>
                    </form>
                  </>
                );
              })()}
            </motion.div>
          </div>
        )}

        {selectedPendingRecharge && (
          <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 backdrop-blur-sm p-4">
            {(() => {
              const currentTxInModal = transactions.find(t => t.id === selectedPendingRecharge.id) || selectedPendingRecharge;
              return (
                <motion.div
                  initial={{ scale: 0.95, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.95, opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="bg-white rounded-[28px] w-full max-w-sm overflow-hidden shadow-2xl border border-slate-100 flex flex-col"
                >
                  {/* Header */}
                  <div className="px-6 pt-6 pb-4 flex justify-between items-center bg-slate-50 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="text-amber-500 animate-pulse" size={18} />
                      <h3 className="text-xs font-black text-slate-800 uppercase tracking-widest">
                        {cvt.verifyRecharge}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedPendingRecharge(null)}
                      className="w-7 h-7 rounded-full bg-slate-200/50 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-800 transition-all cursor-pointer"
                    >
                      <X size={14} />
                    </button>
                  </div>

                  {/* Form Content */}
                  <form onSubmit={async (e) => {
                    e.preventDefault();
                    if (currentTxInModal.status === 'approved') return;
                    setVerificationLoading(true);
                    setVerificationError('');
                    setVerificationSuccess('');
                    try {
                      const res = await verifyRechargeOffline(selectedPendingRecharge.id, verificationCodeInput);
                      if (res.success) {
                        setVerificationSuccess(res.message);
                        setVerificationCodeInput('');
                        setTimeout(() => {
                          setSelectedPendingRecharge(null);
                        }, 2000);
                      } else {
                        setVerificationError(res.message);
                      }
                    } catch (err: any) {
                      setVerificationError(err.message || 'An error occurred during verification.');
                    } finally {
                      setVerificationLoading(false);
                    }
                  }} className="p-6 space-y-4">
                    
                    {/* Details Card */}
                    <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100 space-y-2">
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-slate-500 font-bold">{cvt.amount}</span>
                        <span className="text-slate-900 font-black">{formatPrice(selectedPendingRecharge.amount)}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-slate-500 font-bold">{cvt.bank}</span>
                        <span className="text-slate-800 font-bold">{selectedPendingRecharge.bankName}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-slate-500 font-bold">{cvt.reference}</span>
                        <span className="text-slate-800 font-mono font-bold select-all bg-slate-200/60 px-2 py-0.5 rounded text-[10px]">{selectedPendingRecharge.accountNumberOrRef}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-slate-500 font-bold">Status:</span>
                        {currentTxInModal.status === 'approved' ? (
                          <span className="text-emerald-600 font-black flex items-center gap-1">
                            <CheckCircle2 size={12} className="text-emerald-600" /> {cvt.approved}
                          </span>
                        ) : (
                          <span className="text-amber-600 font-black flex items-center gap-1 animate-pulse">
                            <Clock size={10} /> {cvt.pending}
                          </span>
                        )}
                      </div>
                    </div>

                    {verificationError && (
                      <div className="bg-red-50 text-red-600 border border-red-100 text-[10px] font-bold p-3 rounded-xl flex items-center gap-2">
                        <AlertCircle size={14} className="shrink-0 animate-bounce" />
                        <span>{verificationError}</span>
                      </div>
                    )}

                    {verificationSuccess && (
                      <div className="bg-emerald-50 text-emerald-600 border border-emerald-100 text-[10px] font-bold p-3 rounded-xl flex items-center gap-2">
                        <CheckCircle2 size={14} className="shrink-0 animate-ping" />
                        <span>{verificationSuccess}</span>
                      </div>
                    )}

                    {/* Verification Code Input Section */}
                    {currentTxInModal.status !== 'approved' && (
                      <div className="space-y-1.5">
                        <label className="block text-[9px] font-black uppercase tracking-wider text-slate-400">
                          {cvt.adminVerifyCode}
                        </label>
                        <input
                          type="text"
                          required
                          value={verificationCodeInput}
                          onChange={(e) => setVerificationCodeInput(e.target.value)}
                          placeholder="e.g. EXP36-SIG36"
                          className="w-full bg-slate-50 border border-slate-200 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none transition-all font-mono font-bold placeholder:font-sans placeholder:font-medium tracking-widest text-center"
                        />
                        <p className="text-[9px] text-slate-400 leading-normal pt-1 text-center font-medium">
                          {cvt.enterSecureCode}
                        </p>
                      </div>
                    )}

                    {/* Action Buttons */}
                    <div className="flex gap-2 pt-2">
                      {currentTxInModal.status === 'approved' ? (
                        <button
                          type="button"
                          onClick={() => setSelectedPendingRecharge(null)}
                          className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[10px] uppercase tracking-wider py-3 rounded-xl text-center cursor-pointer transition-all active:scale-[0.98]"
                        >
                          {cvt.close}
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => setSelectedPendingRecharge(null)}
                            className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-600 font-black text-[10px] uppercase tracking-wider py-3 rounded-xl text-center cursor-pointer transition-all active:scale-[0.98]"
                          >
                            {t('cancel')}
                          </button>
                          <button
                            type="submit"
                            disabled={verificationLoading || !!verificationSuccess}
                            className="flex-1 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 disabled:from-slate-300 disabled:to-slate-300 disabled:text-slate-400 text-white font-black text-[10px] uppercase tracking-wider py-3 rounded-xl text-center cursor-pointer transition-all active:scale-[0.98] shadow-sm flex items-center justify-center gap-1.5"
                          >
                            {verificationLoading ? cvt.verifying : cvt.verifyCode}
                          </button>
                        </>
                      )}
                    </div>
                  </form>
                </motion.div>
              );
            })()}
          </div>
        )}

        {selectedPendingWithdrawal && (
          <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 backdrop-blur-sm p-4">
            {(() => {
              const currentTxInModal = transactions.find(t => t.id === selectedPendingWithdrawal.id) || selectedPendingWithdrawal;
              const taxAmount = currentTxInModal.amount * 0.10;
              return (
                <motion.div
                  initial={{ scale: 0.95, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.95, opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="bg-white rounded-[28px] w-full max-w-sm overflow-hidden shadow-2xl border border-slate-100 flex flex-col max-h-[90vh]"
                >
                  {/* Header */}
                  <div className="px-6 pt-6 pb-4 flex justify-between items-center bg-slate-50 border-b border-slate-100 shrink-0">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="text-amber-500 animate-pulse" size={18} />
                      <h3 className="text-xs font-black text-slate-800 uppercase tracking-widest">
                        {cvt.releaseWithdrawal}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedPendingWithdrawal(null)}
                      className="w-7 h-7 rounded-full bg-slate-200/50 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-800 transition-all cursor-pointer"
                    >
                      <X size={14} />
                    </button>
                  </div>

                  {/* Scrollable Content */}
                  <div className="flex-1 overflow-y-auto p-6 space-y-4">
                    
                    {/* Details Card */}
                    <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100 space-y-2">
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-slate-500 font-bold">{cvt.withdrawalAmount}</span>
                        <span className="text-slate-900 font-black">{formatPrice(currentTxInModal.amount)}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-slate-500 font-bold">{cvt.taxDue}</span>
                        <span className="text-amber-600 font-black">{formatPrice(taxAmount)}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-slate-500 font-bold">{cvt.bank}</span>
                        <span className="text-slate-800 font-bold">{currentTxInModal.bankName}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-slate-500 font-bold">{cvt.accountNo}</span>
                        <span className="text-slate-800 font-mono font-bold select-all bg-slate-200/60 px-1.5 py-0.5 rounded text-[10px]">{maskAccountNumber(currentTxInModal.accountNumberOrRef)}</span>
                      </div>
                      {currentTxInModal.status === 'pending' && (
                        <div className="flex justify-between items-center text-xs pt-1 border-t border-slate-200/60">
                          <span className="text-amber-800 font-bold">{cvt.taxPaymentTimeLimit}</span>
                          <span className="text-amber-700 font-black font-mono bg-amber-100/80 border border-amber-300/70 px-2 py-0.5 rounded-md text-[10px] flex items-center gap-1">
                            <Clock size={10} className="text-amber-600" /> {cvt.taxPaymentTimeVal}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-slate-500 font-bold">Status:</span>
                        {currentTxInModal.status === 'approved' ? (
                          <span className="text-emerald-600 font-black flex items-center gap-1">
                            <CheckCircle2 size={12} className="text-emerald-600" /> {cvt.complete}
                          </span>
                        ) : currentTxInModal.status === 'tax_submitted' ? (
                          <span className="text-blue-600 font-black flex items-center gap-1 animate-pulse">
                            <Clock size={10} /> {cvt.approvalPending}
                          </span>
                        ) : (
                          <span className="text-amber-600 font-black flex items-center gap-1 animate-pulse">
                            <Clock size={10} /> {cvt.taxPending}
                          </span>
                        )}
                      </div>
                    </div>

                    {withdrawalTaxError && (
                      <div className="bg-red-50 text-red-600 border border-red-100 text-[10px] font-bold p-3 rounded-xl flex items-center gap-2">
                        <AlertCircle size={14} className="shrink-0 animate-bounce" />
                        <span>{withdrawalTaxError}</span>
                      </div>
                    )}

                    {withdrawalTaxSuccess && (
                      <div className="bg-emerald-50 text-emerald-600 border border-emerald-100 text-[10px] font-bold p-3 rounded-xl flex items-center gap-2">
                        <CheckCircle2 size={14} className="shrink-0 animate-ping" />
                        <span>{withdrawalTaxSuccess}</span>
                      </div>
                    )}

                    {/* Step 1: Submit Tax Proof */}
                    {currentTxInModal.status === 'pending' && (
                      <form onSubmit={async (e) => {
                        e.preventDefault();
                        if (!withdrawalTaxRefInput.trim()) {
                          setWithdrawalTaxError(cvt.refRequired);
                          return;
                        }
                        setWithdrawalTaxLoading(true);
                        setWithdrawalTaxError('');
                        setWithdrawalTaxSuccess('');
                        try {
                          const res = await submitWithdrawalTax(
                            currentTxInModal.id,
                            withdrawalTaxRefInput.trim(),
                            withdrawalTaxScreenshot || undefined
                          );
                          if (res.success) {
                            setWithdrawalTaxSuccess(res.message);
                          } else {
                            setWithdrawalTaxError(res.message);
                          }
                        } catch (err: any) {
                          setWithdrawalTaxError(err.message || 'An error occurred.');
                        } finally {
                          setWithdrawalTaxLoading(false);
                        }
                      }} className="space-y-4">
                        <div className="bg-amber-50/50 rounded-2xl p-3.5 border border-amber-100/50 text-[10.5px] leading-relaxed text-slate-600 font-medium">
                          <p className="font-extrabold text-amber-900 mb-1.5 uppercase tracking-wider text-[9.5px]">
                            {cvt.taxPaymentRequired}
                          </p>
                          <p className="mb-2">
                            {cvt.taxDesc(formatPrice(taxAmount))}
                          </p>
                          <div className="bg-white border border-slate-200/50 p-3.5 rounded-xl text-center space-y-2.5">
                            <div>
                              <span className="block text-[9px] font-black uppercase tracking-wider text-slate-400">
                                {cvt.payTo}
                              </span>
                              <span className="block text-sm font-black text-slate-900 font-mono tracking-widest select-all bg-slate-100 px-3 py-1.5 rounded-lg mt-1 inline-block">
                                1000419524747
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText('1000419524747');
                                alert(cvt.copiedAlert);
                              }}
                              className="w-full bg-slate-900 hover:bg-slate-800 text-white font-black text-[9.5px] uppercase tracking-wider py-2 rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 active:scale-[0.98]"
                            >
                              📋 {cvt.copyCbe}
                            </button>
                          </div>
                        </div>

                        {/* Reference Input */}
                        <div className="space-y-1.5">
                          <label className="block text-[9px] font-black uppercase tracking-wider text-slate-400">
                            {cvt.taxRefLabel}
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="e.g. FT262193910"
                            value={withdrawalTaxRefInput}
                            onChange={(e) => setWithdrawalTaxRefInput(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none transition-all font-mono font-bold tracking-widest text-center uppercase"
                          />
                        </div>

                        {/* Screenshot Upload */}
                        <div className="space-y-1.5">
                          <label className="block text-[9px] font-black uppercase tracking-wider text-slate-400">
                            {cvt.taxScreenshotLabel}
                          </label>
                          
                          <div
                            onDragOver={(e) => {
                              e.preventDefault();
                              setWithdrawalDragActive(true);
                            }}
                            onDragLeave={(e) => {
                              e.preventDefault();
                              setWithdrawalDragActive(false);
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              setWithdrawalDragActive(false);
                              if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                                const file = e.dataTransfer.files[0];
                                const reader = new FileReader();
                                reader.onload = async (event) => {
                                  if (event.target?.result) {
                                    const compressed = await compressImage(event.target.result as string);
                                    setWithdrawalTaxScreenshot(compressed);
                                  }
                                };
                                reader.readAsDataURL(file);
                              }
                            }}
                            className={`border-2 border-dashed rounded-2xl p-4 text-center cursor-pointer transition-all duration-200 flex flex-col items-center justify-center space-y-2 ${
                              withdrawalDragActive
                                ? 'border-amber-500 bg-amber-500/5 scale-[1.01]'
                                : 'border-slate-200 bg-slate-50 hover:bg-slate-100 hover:border-slate-300'
                            }`}
                            onClick={() => {
                              document.getElementById('tax-receipt-upload-input')?.click();
                            }}
                          >
                            <input
                              type="file"
                              id="tax-receipt-upload-input"
                              className="hidden"
                              accept="image/*"
                              onChange={(e) => {
                                if (e.target.files && e.target.files[0]) {
                                  const file = e.target.files[0];
                                  const reader = new FileReader();
                                  reader.onload = async (event) => {
                                    if (event.target?.result) {
                                      const compressed = await compressImage(event.target.result as string);
                                      setWithdrawalTaxScreenshot(compressed);
                                    }
                                  };
                                  reader.readAsDataURL(file);
                                }
                              }}
                            />
                            <UploadCloud size={28} className={withdrawalDragActive ? 'text-amber-500' : 'text-slate-400'} />
                            <div className="space-y-0.5">
                              <p className="text-[10px] font-bold text-slate-700">
                                {cvt.clickToUpload}
                              </p>
                              <p className="text-[8.5px] text-slate-400 font-semibold">
                                {cvt.supportedImages}
                              </p>
                            </div>
                          </div>

                          {withdrawalTaxScreenshot && (
                            <div className="relative border border-slate-200 rounded-xl p-1.5 bg-white inline-block">
                              <img src={withdrawalTaxScreenshot} alt="Uploaded receipt preview" className="max-h-24 object-contain rounded-lg border border-slate-100" referrerPolicy="no-referrer" />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setWithdrawalTaxScreenshot(null);
                                }}
                                className="absolute -top-1.5 -right-1.5 bg-rose-500 text-white rounded-full w-5 h-5 flex items-center justify-center text-xs font-bold hover:bg-rose-600 transition-colors shadow"
                              >
                                &times;
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Submit Button */}
                        <div className="flex gap-2 pt-2">
                          <button
                            type="button"
                            onClick={() => setSelectedPendingWithdrawal(null)}
                            className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-600 font-black text-[10px] uppercase tracking-wider py-3 rounded-xl text-center cursor-pointer transition-all active:scale-[0.98]"
                          >
                            {t('cancel')}
                          </button>
                          <button
                            type="submit"
                            disabled={withdrawalTaxLoading}
                            className="flex-1 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-black text-[10px] uppercase tracking-wider py-3 rounded-xl text-center cursor-pointer transition-all active:scale-[0.98] shadow-sm flex items-center justify-center gap-1.5"
                          >
                            {withdrawalTaxLoading ? cvt.submitting : cvt.submitTaxProof}
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Step 2: Input Verification / Tax Sign Code */}
                    {currentTxInModal.status === 'tax_submitted' && (
                      <form onSubmit={async (e) => {
                        e.preventDefault();
                        if (!withdrawalVerificationCode.trim()) {
                          setWithdrawalTaxError(cvt.codeRequired);
                          return;
                        }
                        setWithdrawalTaxLoading(true);
                        setWithdrawalTaxError('');
                        setWithdrawalTaxSuccess('');
                        try {
                          const res = await verifyWithdrawalOffline(currentTxInModal.id, withdrawalVerificationCode.trim());
                          if (res.success) {
                            setWithdrawalTaxSuccess(res.message);
                            setWithdrawalVerificationCode('');
                            setTimeout(() => {
                              setSelectedPendingWithdrawal(null);
                            }, 2000);
                          } else {
                            setWithdrawalTaxError(res.message);
                          }
                        } catch (err: any) {
                          setWithdrawalTaxError(err.message || 'Verification failed.');
                        } finally {
                          setWithdrawalTaxLoading(false);
                        }
                      }} className="space-y-4">
                        
                        <div className="bg-blue-50/50 rounded-2xl p-3.5 border border-blue-100/50 text-[10.5px] leading-relaxed text-slate-600 font-medium">
                          <p className="font-extrabold text-blue-900 mb-1.5 uppercase tracking-wider text-[9.5px]">
                            {cvt.taxVerificationPending}
                          </p>
                          <p className="mb-2">
                            {cvt.taxVerificationPendingDesc}
                          </p>
                          <div className="space-y-1 text-slate-500 font-semibold">
                            <div><span className="font-bold">{cvt.ftCode}</span> <span className="font-mono font-bold bg-white border px-1 rounded text-blue-600 text-[10px]">{currentTxInModal.taxRef}</span></div>
                          </div>
                        </div>

                        {/* Verification Code Input */}
                        <div className="space-y-1.5">
                          <label className="block text-[9px] font-black uppercase tracking-wider text-slate-400">
                            {cvt.taxReleaseCode}
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="e.g. EXP36-SIG36"
                            value={withdrawalVerificationCode}
                            onChange={(e) => setWithdrawalVerificationCode(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none transition-all font-mono font-bold placeholder:font-sans placeholder:font-medium tracking-widest text-center"
                          />
                          <p className="text-[9px] text-slate-400 leading-normal pt-1 text-center font-medium">
                            {cvt.obtainSignCode}
                          </p>
                        </div>

                        {/* Submit Button */}
                        <div className="flex gap-2 pt-2">
                          <button
                            type="button"
                            onClick={() => setSelectedPendingWithdrawal(null)}
                            className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-600 font-black text-[10px] uppercase tracking-wider py-3 rounded-xl text-center cursor-pointer transition-all active:scale-[0.98]"
                          >
                            {cvt.close}
                          </button>
                          <button
                            type="submit"
                            disabled={withdrawalTaxLoading || !!withdrawalTaxSuccess}
                            className="flex-1 bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 disabled:from-slate-300 disabled:to-slate-300 disabled:text-slate-400 text-white font-black text-[10px] uppercase tracking-wider py-3 rounded-xl text-center cursor-pointer transition-all active:scale-[0.98] shadow-sm flex items-center justify-center gap-1.5"
                          >
                            {withdrawalTaxLoading ? cvt.releasing : cvt.releaseWithdrawal}
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Step 3 / Completed State: Successful */}
                    {currentTxInModal.status === 'approved' && (
                      <div className="space-y-4 pt-2">
                        <div className="bg-emerald-50 rounded-2xl p-4 border border-emerald-100 text-center space-y-2">
                          <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-inner">
                            <CheckCircle2 size={24} className="text-emerald-600" />
                          </div>
                          <h4 className="text-xs font-black text-emerald-900 uppercase tracking-wider">
                            {language === 'am' ? 'የተሳካ ማውጣት' : language === 'pt' ? 'Retirada Bem-sucedida' : 'Successful Withdrawal'}
                          </h4>
                          <p className="text-[10px] text-slate-500 font-medium leading-relaxed">
                            {language === 'am' ? 'የታክስ ማረጋገጫ ተጠናቅቆ ማውጣቱ በተሳካ ሁኔታ ተፈጽሟል።' : language === 'pt' ? 'O imposto foi verificado e a retirada foi concluída com sucesso.' : 'Tax payment and verification completed. Withdrawal has been processed successfully.'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedPendingWithdrawal(null)}
                          className="w-full bg-slate-900 hover:bg-slate-800 text-white font-black text-[10px] uppercase tracking-wider py-3 rounded-xl text-center cursor-pointer transition-all active:scale-[0.98]"
                        >
                          {cvt.close}
                        </button>
                      </div>
                    )}
                  </div>
                </motion.div>
              );
            })()}
          </div>
        )}
      </AnimatePresence>

    </div>
  );
};
