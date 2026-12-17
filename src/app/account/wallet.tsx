import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { operationRequest, operationSession } from '@/api/operations';
import { BankLogo } from '@/components/common/BankLogo';
import { CelebrationOverlay } from '@/components/common/CleanMasterAnimations';
import { IconSymbol } from '@/components/common/IconSymbol';
import { CustomerBankAccountsModal, type CustomerBankAccount } from '@/components/booking/CustomerBankAccountsModal';
import { StaffTopupPanel } from '@/components/staff/StaffTopupPanel';
import { BrandColors } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useAppTheme } from '@/context/ThemeContext';
import { formatCompactBalance, useBalanceVisibility } from '@/hooks/use-balance-visibility';

type WalletTx = {
  id: number;
  type: string;
  direction: string;
  amount: number;
  bookingId: number | null;
  withdrawalId?: number | null;
  createdAt: string;
};

type WalletData = {
  available: number;
  reserved: number;
  transactions: WalletTx[];
};

type CustomerWithdrawalItem = {
  id: number;
  amount: number;
  status: string;
  requestedAt?: string;
  rejectionReason?: string;
  automaticRequested?: boolean;
  bankCode?: string;
  accountHolder?: string;
  accountLast4?: string;
  payoutStatus?: string;
  payoutMessage?: string;
};

type FilterKey = 'ALL' | 'TOP_UP' | 'PAYMENT' | 'REFUND' | 'WITHDRAW';

const withdrawalStatusLabels: Record<string, string> = {
  PENDING: 'Chờ xử lý',
  APPROVED: 'Chờ chuyển tiền',
  PROCESSING: 'Đang đối soát',
  PAID: 'Đã chuyển tiền',
  CANCELLED: 'Đã hủy',
  REJECTED: 'Đã từ chối',
  FAILED: 'Chuyển tiền thất bại',
};

export default function CustomerWalletScreen() {
  const { currentCustomer, accessToken } = useAuth();
  if (!currentCustomer) return <Redirect href="/auth/login" />;
  return <CustomerWalletContent key={accessToken} />;
}

function CustomerWalletContent() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { balanceHidden, toggleBalanceHidden } = useBalanceVisibility();
  const owner = operationSession()?.token;

  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [withdrawals, setWithdrawals] = useState<CustomerWithdrawalItem[]>([]);
  const [bankAccounts, setBankAccounts] = useState<CustomerBankAccount[]>([]);
  const [error, setError] = useState('');
  const [filterType, setFilterType] = useState<FilterKey>('ALL');

  const [topupVisible, setTopupVisible] = useState(false);
  const [bankManagerVisible, setBankManagerVisible] = useState(false);
  const [isWithdrawVisible, setIsWithdrawVisible] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('50000');
  const [withdrawSuccess, setWithdrawSuccess] = useState<{ amount: number; subtitle: string } | null>(null);
  const [bankChoice, setBankChoice] = useState('');
  const [saving, setSaving] = useState(false);
  const [cancellingId, setCancellingId] = useState<number | null>(null);
  const cancelLock = useRef(false);
  const requestKey = useRef('customer-withdraw-' + Date.now());
  const [withdrawalRules, setWithdrawalRules] = useState({
    minimum: 50000,
    maximum: 1000000,
    configured: false,
    requiresAdminApproval: false,
    automaticNameLookup: true,
    message: 'Đang kiểm tra Kênh chi…',
  });

  const normalizeBanks = (rows: Record<string, unknown>[]): CustomerBankAccount[] =>
    rows.map((row) => ({
      id: String(row.id),
      bankCode: String(row.bankCode || ''),
      bankName: String(row.bankName || row.bankCode || ''),
      accountNumber: String(row.accountNumber || ''),
      accountHolder: String(row.accountHolder || ''),
      status: String(row.status || 'VERIFIED'),
      isDefault: Boolean(row.isDefault),
    }));

  const loadAll = useCallback(
    async (signal?: AbortSignal) => {
      const [walletData, withdrawalList, bankList, rules] = await Promise.all([
        operationRequest<WalletData>('finance', '/customer/me/wallet', 'GET', undefined, signal),
        operationRequest<CustomerWithdrawalItem[]>('finance', '/customer/me/withdrawals', 'GET', undefined, signal),
        operationRequest<Record<string, unknown>[]>('finance', '/customer/me/bank-accounts', 'GET', undefined, signal),
        operationRequest<typeof withdrawalRules>('finance', '/withdrawal-capabilities', 'GET', undefined, signal).catch(() => null),
      ]);
      if (signal?.aborted || owner !== operationSession()?.token) return;
      setWallet(walletData);
      setWithdrawals(withdrawalList);
      setBankAccounts(normalizeBanks(bankList));
      if (rules) setWithdrawalRules(rules);
      setError('');
    },
    [owner]
  );

  useFocusEffect(
    useCallback(() => {
      const controller = new AbortController();
      let running = false;
      const update = async () => {
        if (running || AppState.currentState !== 'active') return;
        running = true;
        try {
          await loadAll(controller.signal);
        } catch (cause) {
          if (!controller.signal.aborted) {
            setError(cause instanceof Error ? cause.message : 'Chưa tải được dữ liệu ví.');
          }
        } finally {
          running = false;
        }
      };
      void update();
      const timer = setInterval(() => void update(), 10000);
      const listener = AppState.addEventListener('change', (state) => {
        if (state === 'active') void update();
      });
      return () => {
        controller.abort();
        clearInterval(timer);
        listener.remove();
      };
    }, [loadAll])
  );

  const refreshWallet = useCallback(() => {
    void loadAll().catch(() => {});
  }, [loadAll]);

  const available = wallet?.available ?? 0;
  const reserved = wallet?.reserved ?? 0;
  const transactions = wallet?.transactions ?? [];
  const totalTopup = transactions
    .filter((tx) => tx.type === 'TOP_UP')
    .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
  const totalWithdrawn = withdrawals
    .filter((item) => item.status === 'PAID')
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  const withdrawalById = new Map(withdrawals.map((item) => [item.id, item]));
  const pendingWithdrawals = withdrawals.filter(
    (item) => item.status === 'PENDING' || (item.automaticRequested && item.status === 'APPROVED' && !item.payoutStatus)
  );

  const filteredTransactions = transactions.filter((tx) => {
    if (filterType === 'ALL') return true;
    if (filterType === 'WITHDRAW') return tx.type.startsWith('WITHDRAW_');
    return tx.type === filterType;
  });

  const bankOptions = bankAccounts.filter((bank) => bank.status === 'VERIFIED');
  const selectedBank =
    bankOptions.find((bank) => bank.id === bankChoice) ??
    bankOptions.find((bank) => bank.isDefault) ??
    bankOptions[0];

  const openWithdrawal = () => {
    setBankChoice('');
    setWithdrawAmount(String(Math.min(Math.max(withdrawalRules.minimum, available > 0 ? available : withdrawalRules.minimum), withdrawalRules.maximum)));
    setIsWithdrawVisible(true);
  };

  const handleQuickAmount = (val: number) => {
    setWithdrawAmount(val.toString());
  };

  const handleConfirmWithdraw = async () => {
    if (saving) return;
    const amountNum = Number(withdrawAmount);
    if (!Number.isSafeInteger(amountNum) || amountNum < withdrawalRules.minimum || amountNum > withdrawalRules.maximum) {
      Alert.alert(
        'Lỗi',
        `Số tiền rút từ ${withdrawalRules.minimum.toLocaleString('vi-VN')}đ đến ${withdrawalRules.maximum.toLocaleString('vi-VN')}đ.`
      );
      return;
    }
    if (!selectedBank) {
      Alert.alert('Chưa có tài khoản nhận', 'Vui lòng vào mục Ngân hàng để liên kết và xác minh tài khoản trước khi rút.');
      return;
    }
    setSaving(true);
    try {
      const result = await operationRequest<{ id: number; automatic?: boolean }>('finance', '/customer/me/withdrawals', 'POST', {
        amount: amountNum,
        bankAccountId: Number(selectedBank.id),
        requestKey: requestKey.current,
      });
      setIsWithdrawVisible(false);
      requestKey.current = 'customer-withdraw-' + Date.now();
      setWithdrawSuccess({
        amount: amountNum,
        subtitle:
          result?.automatic || !withdrawalRules.requiresAdminApproval
            ? 'Yêu cầu đã được duyệt tự động và giữ riêng. Hệ thống đang gửi lệnh chuyển tiền qua payOS và sẽ cập nhật ví ngay khi hoàn tất.'
            : 'Yêu cầu đã được lưu và đang chờ xử lý. Khoản tiền chưa được chuyển về ngân hàng.',
      });
      refreshWallet();
    } catch (cause) {
      Alert.alert('Chưa gửi được', cause instanceof Error ? cause.message : 'Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  };

  const cancelWithdrawal = async (id: number) => {
    if (cancelLock.current) return;
    cancelLock.current = true;
    setCancellingId(id);
    try {
      const result = await operationRequest<{ amount?: number }>('finance', `/customer/me/withdrawals/${id}/cancel`, 'POST');
      await loadAll().catch(() => {});
      const refunded = Number(result?.amount ?? 0);
      Alert.alert(
        'Đã hủy yêu cầu rút',
        refunded > 0
          ? `${refunded.toLocaleString('vi-VN')}đ đã được hoàn về số dư khả dụng.`
          : 'Khoản giữ đã được hoàn về số dư khả dụng.'
      );
    } catch (cause) {
      Alert.alert('Chưa hủy được yêu cầu', cause instanceof Error ? cause.message : 'Vui lòng kiểm tra trạng thái và thử lại.');
      refreshWallet();
    } finally {
      cancelLock.current = false;
      setCancellingId(null);
    }
  };

  const formatTxTitle = (tx: WalletTx) => {
    if (tx.type === 'TOP_UP') return 'Nạp tiền vào ví';
    if (tx.type === 'REFUND') return 'Hoàn tiền dịch vụ';
    if (tx.type === 'WITHDRAW_HOLD') return 'Rút tiền về ngân hàng';
    if (tx.type === 'WITHDRAW_RELEASE') return 'Hoàn khoản giữ rút tiền';
    return 'Thanh toán dịch vụ';
  };

  const formatTxStatus = (tx: WalletTx) => {
    if (tx.withdrawalId) {
      const w = withdrawalById.get(tx.withdrawalId);
      if (w) return withdrawalStatusLabels[w.status] || w.status;
    }
    return 'Đã ghi nhận';
  };

  return (
    <View style={styles.screen}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        {/* Header */}
        <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
          <View style={styles.headerLeft}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Quay lại"
              hitSlop={8}
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/profile'))}
              style={[styles.backBtn, { backgroundColor: colors.surfaceMuted }]}
            >
              <IconSymbol name="back" size={18} color={colors.text} />
            </Pressable>
            <Text style={[styles.headerTitle, { color: colors.text }]}>Ví của tôi</Text>
          </View>
          <Pressable
            style={[styles.helpBtn, { backgroundColor: colors.surfaceMuted }]}
            onPress={() =>
              Alert.alert(
                'Quy định nạp & rút tiền',
                'Nạp tiền qua QR payOS, tiền hủy đơn được hoàn trực tiếp về ví. ' + withdrawalRules.message
              )
            }
          >
            <IconSymbol name="info" size={18} color={colors.textSecondary} />
          </Pressable>
        </View>

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
          {/* Main Wallet Card (Luxury Fintech Card — synced with Staff Wallet) */}
          <LinearGradient
            colors={['#022C22', '#065F46', '#0D9488']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.walletCard}
          >
            <View pointerEvents="none" style={styles.walletCardDecor}>
              <SvgXml
                xml={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 220" fill="none">
                  <circle cx="315" cy="24" r="96" fill="#34D399" fill-opacity="0.16"/>
                  <circle cx="275" cy="185" r="78" fill="#10B981" fill-opacity="0.12"/>
                  <circle cx="28" cy="195" r="64" fill="#A7F3D0" fill-opacity="0.08"/>
                  <path d="M-20 140 C 70 85, 195 175, 380 78" stroke="#A7F3D0" stroke-opacity="0.18" stroke-width="1.5"/>
                  <path d="M-10 165 C 95 110, 215 195, 380 112" stroke="#6EE7B7" stroke-opacity="0.13" stroke-width="1"/>
                  <path d="M294 34l2 5.4 5.4 2-5.4 2-2 5.4-2-5.4-5.4-2 5.4-2 2-5.4z" fill="#FDE68A" fill-opacity="0.65"/>
                  <path d="M250 62l1.2 3.2 3.2 1.2-3.2 1.2-1.2 3.2-1.2-3.2-3.2-1.2 3.2-1.2 1.2-3.2z" fill="#FFFFFF" fill-opacity="0.45"/>
                </svg>`}
                width="100%"
                height="100%"
              />
            </View>

            <View style={styles.walletTopRow}>
              <View style={{ flex: 1 }}>
                <View style={styles.walletLabelRow}>
                  <Text style={styles.walletLabel}>SỐ DƯ KHẢ DỤNG</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={balanceHidden ? 'Hiện số dư ví' : 'Ẩn số dư ví'}
                    hitSlop={8}
                    onPress={toggleBalanceHidden}
                    style={({ pressed }) => [styles.walletEyeBtn, pressed && { opacity: 0.65 }]}
                  >
                    <IconSymbol name={balanceHidden ? 'eyeOff' : 'eye'} size={16} color="#D1FAE5" />
                  </Pressable>
                </View>
                <Text style={styles.walletBalance} numberOfLines={1} adjustsFontSizeToFit>
                  {wallet ? (balanceHidden ? '••••••••' : `${available.toLocaleString('vi-VN')}đ`) : 'Đang tải…'}
                </Text>
              </View>
              <View style={styles.walletBrandPill}>
                <View style={styles.walletChipGold} />
                <Text style={styles.walletBrandText}>CleanMaster Pay</Text>
              </View>
            </View>

            <View style={styles.walletDivider} />

            <View style={styles.walletStatsGrid}>
              <View style={styles.walletStatCol}>
                <Text style={styles.statLabel}>Đang giữ rút</Text>
                <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
                  {balanceHidden ? '••••••' : `${reserved.toLocaleString('vi-VN')}đ`}
                </Text>
              </View>
              <View style={styles.walletStatDivider} />
              <View style={styles.walletStatCol}>
                <Text style={styles.statLabel}>Tổng đã nạp</Text>
                <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
                  {balanceHidden ? '••••••' : formatCompactBalance(totalTopup, ' triệu', 1)}
                </Text>
              </View>
              <View style={styles.walletStatDivider} />
              <View style={styles.walletStatCol}>
                <Text style={styles.statLabel}>Đã rút về</Text>
                <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
                  {balanceHidden ? '••••••' : formatCompactBalance(totalWithdrawn, ' triệu', 1)}
                </Text>
              </View>
            </View>

            <View style={styles.linkedBankRow}>
              {bankAccounts.length ? (
                bankAccounts.map((bank, idx) => (
                  <View key={bank.id} style={[styles.linkedBankItem, idx > 0 && styles.linkedBankItemBorder]}>
                    <BankLogo bankName={bank.bankName} size={24} />
                    <Text style={styles.linkedBankName} numberOfLines={1}>
                      {bank.bankName || 'Chưa xác định ngân hàng'}
                    </Text>
                    <Text style={styles.linkedBankText}>•••• {bank.accountNumber.slice(-4)}</Text>
                    <View style={[styles.linkedBankPill, bank.isDefault && styles.linkedBankPillDefault]}>
                      <Text style={[styles.linkedBankStatus, bank.isDefault && styles.linkedBankStatusDefault]}>
                        {bank.isDefault ? 'Mặc định' : bank.status === 'VERIFIED' ? 'Đã xác minh' : 'Chờ xác minh'}
                      </Text>
                    </View>
                  </View>
                ))
              ) : (
                <Text style={styles.linkedBankText}>Chưa liên kết tài khoản ngân hàng nhận tiền.</Text>
              )}
            </View>
          </LinearGradient>

          {/* 3 Quick Action Buttons — matching Staff Wallet */}
          <View style={styles.walletActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Mở nạp tiền vào ví"
              onPress={() => setTopupVisible(true)}
              style={[styles.walletAction, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <IconSymbol name="plus" size={20} color={colors.accentText} />
              <Text style={[styles.walletActionLabel, { color: colors.text }]}>Nạp tiền</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Mở yêu cầu rút tiền"
              onPress={openWithdrawal}
              style={[styles.walletAction, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <IconSymbol name="cash" size={20} color={colors.accentText} />
              <Text style={[styles.walletActionLabel, { color: colors.text }]}>Rút tiền</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Quản lý ngân hàng"
              onPress={() => setBankManagerVisible(true)}
              style={[styles.walletAction, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <IconSymbol name="office" size={20} color={colors.accentText} />
              <Text style={[styles.walletActionLabel, { color: colors.text }]}>Ngân hàng</Text>
            </Pressable>
          </View>

          {!!error && (
            <View accessibilityRole="alert" style={[styles.errorCard, { backgroundColor: colors.dangerBg, borderColor: colors.dangerBorder }]}>
              <IconSymbol name="warning" size={18} color={colors.dangerText} />
              <Text style={[styles.errorText, { color: colors.dangerText }]}>{error}</Text>
            </View>
          )}

          {/* Reserved Balance / Pending Withdrawals Card */}
          {reserved > 0 && (
            <View style={[styles.chartCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Tiền đang giữ cho yêu cầu rút</Text>
              <Text style={[styles.chartTotal, { color: colors.accentText }]}>
                {balanceHidden ? '••••••' : `${reserved.toLocaleString('vi-VN')}đ`}
              </Text>
              <Text style={[styles.chartSub, { color: colors.textMuted }]}>
                Khoản này đang được giữ riêng để chuyển khoản tự động qua payOS, chưa thể dùng để thanh toán dịch vụ.
              </Text>
              {pendingWithdrawals.map((item) => (
                <View key={item.id} style={{ borderTopWidth: 1, borderTopColor: colors.divider, paddingTop: 12, marginTop: 8, gap: 8 }}>
                  <Text style={{ fontSize: 13, color: colors.textSecondary }}>
                    Yêu cầu #{item.id} · {item.amount.toLocaleString('vi-VN')}đ ·{' '}
                    {item.automaticRequested ? 'Chờ gửi lệnh tự động' : 'Chờ xử lý'}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Hủy yêu cầu rút số ${item.id}`}
                    disabled={cancellingId !== null}
                    onPress={() =>
                      Alert.alert(
                        'Hủy yêu cầu rút?',
                        `${item.amount.toLocaleString('vi-VN')}đ sẽ được hoàn về số dư khả dụng nếu hệ thống chưa gửi lệnh chi sang payOS.`,
                        [
                          { text: 'Giữ yêu cầu', style: 'cancel' },
                          { text: 'Hủy yêu cầu rút', style: 'destructive', onPress: () => void cancelWithdrawal(item.id) },
                        ]
                      )
                    }
                    style={{
                      borderWidth: 1,
                      borderColor: colors.dangerBorder,
                      backgroundColor: colors.dangerBg,
                      borderRadius: 10,
                      padding: 12,
                      alignItems: 'center',
                      opacity: cancellingId !== null ? 0.5 : 1,
                    }}
                  >
                    <Text style={{ color: colors.dangerText, fontSize: 13, fontWeight: '700' }}>
                      {cancellingId === item.id ? 'Đang hủy…' : 'Hủy yêu cầu rút'}
                    </Text>
                  </Pressable>
                </View>
              ))}
              {!pendingWithdrawals.length && (
                <Text style={[styles.chartSub, { color: colors.textMuted, marginTop: 4 }]}>
                  Yêu cầu đang được payOS xử lý hoặc đối soát nên không thể tự hủy.
                </Text>
              )}
            </View>
          )}

          {/* Transactions Filter & History */}
          <View style={[styles.historySection, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.historyHeader}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Lịch sử biến động</Text>
              <Text style={[styles.txCount, { color: colors.textMuted }]}>{filteredTransactions.length} giao dịch</Text>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterPills}>
              {(
                [
                  { key: 'ALL', label: 'Tất cả' },
                  { key: 'TOP_UP', label: 'Nạp tiền' },
                  { key: 'PAYMENT', label: 'Thanh toán' },
                  { key: 'REFUND', label: 'Hoàn tiền' },
                  { key: 'WITHDRAW', label: 'Rút tiền' },
                ] as const
              ).map((p) => {
                const active = filterType === p.key;
                return (
                  <Pressable
                    key={p.key}
                    style={[
                      styles.pill,
                      { backgroundColor: colors.surfaceMuted },
                      active && { backgroundColor: colors.accentBg, borderWidth: 1, borderColor: colors.primary },
                    ]}
                    onPress={() => setFilterType(p.key)}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        { color: colors.textSecondary },
                        active && { color: colors.accentText, fontWeight: '800' },
                      ]}
                    >
                      {p.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {!wallet ? (
              <View style={styles.emptyBox}>
                <ActivityIndicator color={colors.primary} />
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>Đang tải lịch sử ví…</Text>
              </View>
            ) : filteredTransactions.length === 0 ? (
              <View style={styles.emptyBox}>
                <IconSymbol name="receipt" size={28} color={colors.textMuted} />
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  {filterType === 'ALL' ? 'Chưa có giao dịch nào trong ví.' : 'Chưa có giao dịch thuộc nhóm này.'}
                </Text>
              </View>
            ) : (
              <View style={styles.txList}>
                {filteredTransactions.map((tx) => {
                  const isPositive = tx.direction === 'CREDIT';
                  const withdrawal = tx.withdrawalId ? withdrawalById.get(tx.withdrawalId) : undefined;
                  const detail =
                    withdrawal?.payoutMessage ||
                    withdrawal?.rejectionReason ||
                    (tx.bookingId ? `Đơn #${tx.bookingId}` : tx.withdrawalId ? `Yêu cầu rút #${tx.withdrawalId}` : '');
                  return (
                    <View key={tx.id} style={[styles.txItem, { borderBottomColor: colors.divider }]}>
                      <View
                        style={[
                          styles.txIconWrap,
                          { backgroundColor: isPositive ? colors.accentBg : colors.dangerBg },
                        ]}
                      >
                        <IconSymbol
                          name={isPositive ? 'cash' : 'wallet'}
                          size={18}
                          color={isPositive ? colors.accentText : colors.dangerText}
                        />
                      </View>

                      <View style={styles.txInfo}>
                        <Text style={[styles.txTitle, { color: colors.text }]}>{formatTxTitle(tx)}</Text>
                        <Text style={[styles.txDate, { color: colors.textMuted }]}>
                          {new Date(tx.createdAt).toLocaleString('vi-VN', {
                            hour: '2-digit',
                            minute: '2-digit',
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
                          })}
                        </Text>
                        {detail ? (
                          <Text style={[styles.txDate, { color: colors.textMuted, marginTop: 3 }]}>{detail}</Text>
                        ) : null}
                      </View>

                      <View style={styles.txAmountWrap}>
                        <Text
                          style={[
                            styles.txAmount,
                            { color: isPositive ? colors.accentText : colors.dangerText },
                          ]}
                        >
                          {isPositive ? '+' : '-'}
                          {tx.amount.toLocaleString('vi-VN')}đ
                        </Text>
                        <Text style={[styles.txStatus, { color: colors.accentText }]}>{formatTxStatus(tx)}</Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        </ScrollView>
      </SafeAreaView>

      <StaffTopupPanel audience="customer" visible={topupVisible} onClose={() => setTopupVisible(false)} onCredited={refreshWallet} />

      {bankManagerVisible && (
        <CustomerBankAccountsModal
          accounts={bankAccounts}
          onAccountsChange={(next) => setBankAccounts(next)}
          onClose={() => {
            setBankManagerVisible(false);
            refreshWallet();
          }}
        />
      )}

      {/* Interactive Withdraw Modal (exact mirror of Staff Wallet) */}
      <Modal visible={isWithdrawVisible} transparent animationType="slide" onRequestClose={() => setIsWithdrawVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Rút tiền về tài khoản</Text>
              <Pressable
                style={[styles.modalCloseBtn, { backgroundColor: colors.surfaceMuted }]}
                onPress={() => setIsWithdrawVisible(false)}
              >
                <IconSymbol name="close" size={16} color={colors.textSecondary} />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Tài khoản nhận tiền</Text>
              <View style={styles.bankSelectWrap}>
                {bankOptions.map((bank) => {
                  const selected = selectedBank?.id === bank.id;
                  return (
                    <Pressable
                      key={bank.id}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      style={[
                        styles.bankOption,
                        { borderColor: colors.border, backgroundColor: colors.surfaceElevated },
                        selected && { borderColor: colors.primary, backgroundColor: colors.accentBg },
                      ]}
                      onPress={() => setBankChoice(bank.id)}
                    >
                      <BankLogo bankName={bank.bankName} size={22} />
                      <Text
                        style={[
                          styles.bankOptionText,
                          { color: colors.text },
                          selected && { fontWeight: '800', color: colors.accentText },
                        ]}
                      >
                        {bank.bankName || 'Chưa xác định ngân hàng'} · •••• {bank.accountNumber.slice(-4)}
                      </Text>
                      {bank.isDefault && <Text style={[styles.bankDefaultBadge, { color: colors.accentText }]}>Mặc định</Text>}
                      {selected && <Text style={[styles.bankCheck, { color: colors.accentText }]}>✓</Text>}
                    </Pressable>
                  );
                })}
                {!bankOptions.length && (
                  <Pressable
                    style={[styles.addBankShortcut, { borderColor: colors.accentBorder, backgroundColor: colors.accentBg }]}
                    onPress={() => {
                      setIsWithdrawVisible(false);
                      setBankManagerVisible(true);
                    }}
                  >
                    <IconSymbol name="plus" size={16} color={colors.accentText} />
                    <Text style={[styles.addBankShortcutText, { color: colors.accentText }]}>
                      Liên kết & xác minh tài khoản ngân hàng ngay
                    </Text>
                  </Pressable>
                )}
              </View>

              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Chủ tài khoản</Text>
              <TextInput
                style={[styles.readOnlyInput, { backgroundColor: colors.surfaceMuted, color: colors.textSecondary }]}
                value={selectedBank?.accountHolder || ''}
                editable={false}
              />

              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Số tiền muốn rút (VNĐ)</Text>
              <View style={[styles.amountInputWrap, { borderColor: colors.primary, backgroundColor: colors.surfaceElevated }]}>
                <TextInput
                  style={[styles.amountInput, { color: colors.text }]}
                  accessibilityLabel="Số tiền muốn rút"
                  keyboardType="number-pad"
                  value={withdrawAmount.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
                  onChangeText={(text) => setWithdrawAmount(text.replace(/\D/g, ''))}
                  placeholder="Nhập số tiền"
                  placeholderTextColor={colors.textMuted}
                />
                <Text style={[styles.amountCurrency, { color: colors.textMuted }]}>đ</Text>
              </View>

              <Text style={[styles.availableHint, { color: colors.textMuted }]}>
                Số dư khả dụng: {available.toLocaleString('vi-VN')}đ
              </Text>

              <View style={styles.quickAmountRow}>
                {[withdrawalRules.minimum, 100000, 500000]
                  .filter((value, index, values) => value <= withdrawalRules.maximum && values.indexOf(value) === index)
                  .map((val) => (
                    <Pressable
                      key={val}
                      style={[styles.quickAmountBtn, { backgroundColor: colors.surfaceMuted }]}
                      onPress={() => handleQuickAmount(val)}
                    >
                      <Text style={[styles.quickAmountText, { color: colors.text }]}>{(val / 1000).toLocaleString('vi-VN')}k</Text>
                    </Pressable>
                  ))}
                <Pressable
                  style={[styles.quickAmountBtn, { backgroundColor: colors.accentBg }]}
                  onPress={() => handleQuickAmount(available)}
                >
                  <Text style={[styles.quickAmountAllText, { color: colors.accentText }]}>Tất cả</Text>
                </Pressable>
              </View>

              <View style={[styles.feeNotice, { backgroundColor: colors.accentBg }]}>
                <IconSymbol name="check" size={14} color={colors.accentText} />
                <Text style={[styles.feeNoticeText, { color: colors.accentText, flex: 1 }]}>{withdrawalRules.message}</Text>
              </View>

              <Pressable
                style={[styles.confirmWithdrawBtn, (saving || !selectedBank) && { opacity: 0.55 }]}
                disabled={saving || !selectedBank}
                onPress={() => void handleConfirmWithdraw()}
              >
                <Text style={styles.confirmWithdrawText}>
                  {saving ? 'Đang xử lý…' : withdrawalRules.requiresAdminApproval ? 'Gửi yêu cầu rút tiền' : 'Rút tiền tự động'}
                </Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <CelebrationOverlay
        visible={!!withdrawSuccess}
        variant="payment"
        title="Đã tạo lệnh rút tiền!"
        subtitle={withdrawSuccess?.subtitle}
        badgeText={withdrawSuccess ? `${withdrawSuccess.amount.toLocaleString('vi-VN')}đ • payOS` : undefined}
        actionLabel="Đã hiểu"
        onDone={() => setWithdrawSuccess(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  safeArea: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 20, fontWeight: '900', color: BrandColors.gray900 },
  helpBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { padding: 16, gap: 14, paddingBottom: 32, maxWidth: 600, width: '100%', alignSelf: 'center' },

  walletCard: {
    borderRadius: 22,
    padding: 18,
    overflow: 'hidden',
    shadowColor: '#022C22',
    shadowOpacity: 0.25,
    shadowRadius: 14,
    elevation: 6,
  },
  walletCardDecor: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  walletTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  walletBrandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  walletChipGold: {
    width: 14,
    height: 10,
    borderRadius: 3,
    backgroundColor: '#FCD34D',
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  walletBrandText: { color: '#ECFDF5', fontSize: 10.5, fontWeight: '800', letterSpacing: 0.2 },
  walletLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  walletEyeBtn: { padding: 2, alignItems: 'center', justifyContent: 'center' },
  walletLabel: { color: '#A7F3D0', fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  walletBalance: { color: '#FFFFFF', fontSize: 30, fontWeight: '900', marginTop: 4, letterSpacing: -0.5 },
  walletDivider: { height: 1, backgroundColor: 'rgba(255,255,255,0.18)', marginVertical: 14 },
  walletStatsGrid: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  walletStatCol: { flex: 1 },
  walletStatDivider: { width: 1, height: 26, backgroundColor: 'rgba(255,255,255,0.16)', marginHorizontal: 10 },
  statLabel: { color: '#A7F3D0', fontSize: 11, fontWeight: '600' },
  statValue: { color: '#FFFFFF', fontSize: 14, fontWeight: '900', marginTop: 3 },
  linkedBankRow: {
    backgroundColor: 'rgba(2, 44, 34, 0.42)',
    borderWidth: 1,
    borderColor: 'rgba(167, 243, 208, 0.2)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 15,
    gap: 8,
  },
  linkedBankItem: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  linkedBankItemBorder: { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.1)', paddingTop: 8 },
  linkedBankName: { flex: 1, minWidth: 0, color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
  linkedBankText: { color: '#D1FAE5', fontSize: 11.5, fontWeight: '700' },
  linkedBankPill: { backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2.5 },
  linkedBankPillDefault: { backgroundColor: 'rgba(253, 230, 138, 0.22)', borderWidth: 1, borderColor: 'rgba(253, 230, 138, 0.5)' },
  linkedBankStatus: { color: '#D1FAE5', fontSize: 9.5, fontWeight: '800' },
  linkedBankStatusDefault: { color: '#FDE68A' },

  walletActions: { flexDirection: 'row', gap: 10 },
  walletAction: {
    flex: 1,
    minWidth: 0,
    minHeight: 76,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
  },
  walletActionLabel: { color: '#334155', fontSize: 12, fontWeight: '700', textAlign: 'center' },

  errorCard: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 12, borderWidth: 1 },
  errorText: { flex: 1, fontSize: 12, lineHeight: 18 },

  chartCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  cardTitle: { fontSize: 15, fontWeight: '900', color: BrandColors.gray900 },
  chartTotal: { fontSize: 16, fontWeight: '900', color: '#047857' },
  chartSub: { fontSize: 11, color: BrandColors.gray500, marginBottom: 4 },

  historySection: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
  },
  historyHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  txCount: { fontSize: 11, color: BrandColors.gray500 },
  filterPills: { flexDirection: 'row', gap: 6 },
  pill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, backgroundColor: '#F1F5F9' },
  pillText: { fontSize: 11, color: BrandColors.gray600, fontWeight: '600' },

  emptyBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: 28, gap: 8 },
  emptyText: { fontSize: 12, textAlign: 'center' },

  txList: { gap: 10 },
  txItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  txIconWrap: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  txInfo: { flex: 1, minWidth: 0, paddingRight: 8 },
  txTitle: { fontSize: 13, fontWeight: '800', color: BrandColors.gray900 },
  txDate: { fontSize: 11, color: BrandColors.gray500, marginTop: 2 },
  txAmountWrap: { alignItems: 'flex-end', maxWidth: '46%' },
  txAmount: { fontSize: 14, fontWeight: '900' },
  txStatus: { fontSize: 10, color: '#047857', marginTop: 1, fontWeight: '700', textAlign: 'right', flexShrink: 1 },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '85%',
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  modalTitle: { fontSize: 18, fontWeight: '900', color: BrandColors.gray900 },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputLabel: { fontSize: 12, fontWeight: '800', color: BrandColors.gray700, marginTop: 10, marginBottom: 6 },
  bankSelectWrap: { gap: 6 },
  bankOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  bankOptionText: { flex: 1, fontSize: 13, color: BrandColors.gray800 },
  bankDefaultBadge: { color: '#047857', fontSize: 10, fontWeight: '700', padding: 4 },
  bankCheck: { color: '#047857', fontWeight: '900' },
  addBankShortcut: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  addBankShortcutText: { fontSize: 13, fontWeight: '700' },
  readOnlyInput: {
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: BrandColors.gray700,
    fontWeight: '700',
  },
  amountInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#10B981',
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  amountInput: { flex: 1, height: 46, fontSize: 20, fontWeight: '900', color: BrandColors.gray900 },
  amountCurrency: { fontSize: 16, fontWeight: '800', color: BrandColors.gray500 },
  availableHint: { fontSize: 11, color: BrandColors.gray500, marginTop: 4 },
  quickAmountRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  quickAmountBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, backgroundColor: '#F1F5F9', alignItems: 'center' },
  quickAmountText: { fontSize: 12, fontWeight: '700', color: BrandColors.gray700 },
  quickAmountAllText: { fontSize: 12, fontWeight: '800', color: '#047857' },
  feeNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F0FDF4',
    padding: 10,
    borderRadius: 10,
    marginTop: 14,
  },
  feeNoticeText: { color: '#166534', fontSize: 11, fontWeight: '700' },
  confirmWithdrawBtn: {
    backgroundColor: '#047857',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 20,
  },
  confirmWithdrawText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
});
