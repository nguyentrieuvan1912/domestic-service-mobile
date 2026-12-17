import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { operationRequest, operationSession } from '@/api/operations';
import { BrandColors } from '@/constants/theme';

type Bank = { bin: string; shortName: string; name: string };
type Options = { minimum: number; maximum: number; banks: Bank[]; lookupAvailable: boolean; automatic?: boolean; requiresAdminApproval?: boolean; message?: string };
type Proof = { id: number; accountHolder: string };
type Withdrawal = {
  id: number; amount: number; status: string; accountHolder: string; accountLast4: string;
  automaticRequested?: boolean; payoutStatus?: string; payoutMessage?: string; rejectionReason?: string;
};
const path = '/customer/me/withdrawals';
const money = (amount: number) => amount.toLocaleString('vi-VN') + 'đ';
const statusLabels: Record<string, string> = {
  PENDING: 'Chờ duyệt', APPROVED: 'Chờ chuyển tiền', PROCESSING: 'Đang đối soát',
  PAID: 'Đã chuyển tiền', CANCELLED: 'Đã hủy', REJECTED: 'Đã từ chối', FAILED: 'Chuyển tiền thất bại',
};

export function CustomerWithdrawalPanel({ available, onClose, onChange }: {
  available: number; onClose: () => void; onChange: () => void;
}) {
  const [options, setOptions] = useState<Options | null>(null);
  const [items, setItems] = useState<Withdrawal[]>([]);
  const [bank, setBank] = useState('');
  const [account, setAccount] = useState('');
  const [amount, setAmount] = useState('');
  const [proof, setProof] = useState<Proof | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const request = useRef<{ amount: number; proof: number; key: string } | null>(null);
  const lock = useRef(false);
  const owner = useRef(operationSession()?.token);
  const active = useRef(true);
  const current = () => active.current && owner.current === operationSession()?.token;
  useEffect(() => {
    active.current = true;
    const controller = new AbortController();
    void operationRequest<Options>('finance', path + '/options', 'GET', undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setOptions(result); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause.message); });
    let loading = false;
    const refresh = async () => {
      if (loading || lock.current) return;
      loading = true;
      try {
        const history = await operationRequest<Withdrawal[]>('finance', path, 'GET', undefined, controller.signal);
        if (!controller.signal.aborted && !lock.current) setItems(history);
      } catch (cause) {
        if (!controller.signal.aborted && !lock.current) setError(cause instanceof Error ? cause.message : 'Chưa tải được yêu cầu rút.');
      } finally { loading = false; }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 5000);
    return () => { active.current = false; controller.abort(); clearInterval(timer); };
  }, []);

  const run = async (action: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try { await action(); }
    catch (cause) { if (current()) setError(cause instanceof Error ? cause.message : 'Chưa xử lý được yêu cầu.'); }
    finally { lock.current = false; if (current()) setBusy(false); }
  };
  const refreshAfterSave = async () => {
    onChange();
    const history = await operationRequest<Withdrawal[]>('finance', path);
    if (current()) setItems(history);
  };
  const verify = () => run(async () => {
    const result = await operationRequest<Proof>('finance', path + '/lookup', 'POST', { bankCode: bank, accountNumber: account });
    if (current()) setProof(result);
  });
  const submit = () => run(async () => {
    if (!options || !proof) return;
    const value = Number(amount);
    if (!Number.isSafeInteger(value) || value < options.minimum || value > options.maximum)
      throw new Error(`Nhập số tiền từ ${money(options.minimum)} đến ${money(options.maximum)}.`);
    if (request.current?.amount !== value || request.current.proof !== proof.id)
      request.current = { amount: value, proof: proof.id, key: 'customer-withdraw-' + Date.now() + '-' + Math.random().toString(36).slice(2) };
    const result = await operationRequest<{ id: number; status?: string; automatic?: boolean }>('finance', path, 'POST', { amount: value, bankProofId: proof.id, requestKey: request.current.key });
    if (!current()) return;
    request.current = null;
    setAmount('');
    setProof(null);
    setMessage(result.automatic || options.automatic
      ? `Đã tạo lệnh rút tự động #${result.id}. Hệ thống đang kiểm tra và chuyển tiền qua payOS.`
      : `Đã lưu yêu cầu #${result.id}. Bạn có thể theo dõi trạng thái bên dưới.`);
    await refreshAfterSave();
  });
  const cancel = (id: number) => run(async () => {
    await operationRequest('finance', `${path}/${id}/cancel`, 'POST');
    if (!current()) return;
    setMessage(`Đã hủy yêu cầu #${id} và hoàn khoản giữ về ví.`);
    await refreshAfterSave();
  });
  return <Modal visible animationType="slide" onRequestClose={onClose}>
    <SafeAreaView style={styles.screen}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <View style={styles.row}><Text style={styles.title}>Rút tiền về ngân hàng</Text>
          <Pressable accessibilityRole="button" onPress={onClose}><Text style={styles.link}>Đóng</Text></Pressable>
        </View>
        <Text style={styles.hint}>
          Số dư khả dụng {money(available)}. {options?.message || 'Yêu cầu rút được kiểm tra và chuyển tiền tự động qua payOS.'}
        </Text>
        {options && <>
          <Text style={styles.heading}>Ngân hàng nhận</Text>
          <ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={styles.banks}>
            {options.banks.map(item => <Pressable accessibilityRole="button" accessibilityState={{ selected: bank === item.bin }}
              key={item.bin} disabled={busy} style={[styles.bank, bank === item.bin && styles.selected]}
              onPress={() => { setBank(item.bin); setProof(null); }}><Text>{item.shortName || item.name}</Text></Pressable>)}
          </ScrollView>
          <TextInput accessibilityLabel="Số tài khoản nhận" placeholder="Số tài khoản nhận" keyboardType="number-pad"
            editable={!busy} value={account} maxLength={30} onChangeText={text => { setAccount(text.replace(/\D/g, '')); setProof(null); }} style={styles.input} />
          {proof ? <Text style={styles.heading}>Người nhận đã xác minh: {proof.accountHolder}</Text>
            : <Pressable accessibilityRole="button" disabled={busy || !options.lookupAvailable || !bank || account.length < 5} style={styles.verify} onPress={() => void verify()}><Text style={styles.link}>{busy ? 'Đang xử lý…' : 'Kiểm tra tên người nhận'}</Text></Pressable>}
          {!options.lookupAvailable && <Text style={styles.hint}>Kênh xác minh tên người nhận đang không khả dụng.</Text>}
          <TextInput accessibilityLabel="Số tiền cần rút" placeholder={`Số tiền từ ${money(options.minimum)}`} keyboardType="number-pad"
            editable={!busy} value={amount} maxLength={12} onChangeText={text => setAmount(text.replace(/\D/g, ''))} style={styles.input} />
          <Pressable accessibilityRole="button" disabled={busy || !proof || !amount} onPress={() => void submit()} style={[styles.action, (busy || !proof || !amount) && styles.disabled]}>
            <Text style={styles.actionText}>{busy ? 'Đang xử lý…' : options.automatic ? 'Rút tiền tự động' : 'Gửi yêu cầu rút tiền'}</Text>
          </Pressable>
        </>}
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        {!!message && <Text accessibilityLiveRegion="polite" style={styles.link}>{message}</Text>}
        <Text style={styles.heading}>Lịch sử rút tiền</Text>
        {items.map(item => <View key={item.id} style={styles.entry}>
          <View style={styles.row}><Text style={styles.heading}>#{item.id} · {money(item.amount)}</Text>
            <Text style={styles.hint}>{statusLabels[item.status] || item.status}</Text></View>
          <Text style={styles.hint}>{item.accountHolder} · ••••{item.accountLast4}</Text>
          {!!(item.payoutMessage || item.rejectionReason) && <Text style={styles.hint}>{item.payoutMessage || item.rejectionReason}</Text>}
          {(item.status === 'PENDING' || (item.status === 'APPROVED' && item.automaticRequested && !item.payoutStatus)) && <Pressable accessibilityRole="button" disabled={busy} onPress={() => void cancel(item.id)}><Text style={styles.error}>Hủy yêu cầu</Text></Pressable>}
        </View>)}
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  content: { width: '100%', maxWidth: 600, alignSelf: 'center', padding: 20, gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title: { fontSize: 21, fontWeight: '800', color: '#173B2F', flexShrink: 1 },
  heading: { fontSize: 14, fontWeight: '700', color: '#173B2F' },
  hint: { fontSize: 13, lineHeight: 19, color: '#50695C' },
  link: { fontSize: 14, fontWeight: '700', color: BrandColors.primaryDark },
  banks: { gap: 8 },
  bank: { borderWidth: 1, borderColor: '#DCE7E1', borderRadius: 10, padding: 10 },
  selected: { borderColor: BrandColors.primaryDark, backgroundColor: '#E7F6EE' },
  input: { padding: 13, borderWidth: 1, borderColor: '#DCE7E1', borderRadius: 11, color: '#173B2F' },
  verify: { paddingVertical: 5, alignSelf: 'flex-start' },
  action: { padding: 14, alignItems: 'center', borderRadius: 12, backgroundColor: BrandColors.primaryDark },
  actionText: { color: '#fff', fontWeight: '700' },
  disabled: { opacity: 0.45 },
  error: { color: '#B91C1C', fontSize: 13, lineHeight: 20 },
  entry: { borderTopWidth: 1, borderTopColor: '#E4ECE7', paddingVertical: 10, gap: 7 },
});
