import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { operationRequest } from '@/api/operations';
import { BorderRadius, Spacing } from '@/constants/theme';
import { StaffRepository } from '@/data/connectedStaffRepository';
import { useAppTheme } from '@/context/ThemeContext';

type Policy = { used: number; limit: number; reasons: { code: string; label: string }[] };

export function StaffBookingCancellation({ bookingId, staffId, onClose }: {
  bookingId: string;
  staffId: string;
  onClose: () => void;
}) {
  const { colors } = useAppTheme();
  const [policy, setPolicy] = useState<Policy>();
  const [policyError, setPolicyError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [choice, setChoice] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    operationRequest<Policy>('booking', '/staff/me/cancellation-policy', 'GET', undefined, controller.signal)
      .then(next => { if (!controller.signal.aborted) setPolicy(next); })
      .catch(cause => {
        if (!controller.signal.aborted) setPolicyError(cause instanceof Error ? cause.message : 'Chưa kiểm tra được lượt hủy.');
      });
    return () => controller.abort();
  }, [attempt]);

  const remaining = policy ? Math.max(0, policy.limit - policy.used) : 0;
  const canSubmit = remaining > 0 && !!choice && (choice !== 'OTHER' || !!reason.trim());
  const submit = async () => {
    if (!canSubmit || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      await StaffRepository.cancelSelectedBooking(staffId, bookingId, choice, choice === 'OTHER' ? reason.trim() : undefined);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Chưa hủy được đơn. Vui lòng thử lại.');
      setAttempt(value => value + 1);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };
  const close = () => { if (!submitting.current) onClose(); };
  const secondary = { color: colors.textSecondary };
  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView style={styles.scrim} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <SafeAreaView edges={['bottom']} style={[styles.sheet, { backgroundColor: colors.surface }]}>
          <Text style={[styles.title, { color: colors.text }]}>Hủy đơn khách chọn bạn</Text>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            <Text style={secondary}>Hệ thống sẽ báo cho khách khi đơn được hủy. Lý do hủy được lưu để quản lý xem.</Text>
            {policy && (
              <Text accessibilityLiveRegion="polite" style={[styles.notice, { backgroundColor: colors.dangerBg, color: colors.dangerText }]}>
                Tối đa {policy.limit} lần hủy mỗi tháng. Bạn đã dùng {policy.used}/{policy.limit} lượt.
                {remaining === 0 ? ' Vui lòng liên hệ quản lý để được hỗ trợ.' : remaining === 1 ? ' Đây là lượt hủy cuối cùng của tháng.' : ` Còn ${remaining} lượt.`}
              </Text>
            )}
            {!policy && !policyError && <ActivityIndicator accessibilityLabel="Đang kiểm tra lượt hủy" color={colors.accentText} />}
            {!!policyError && (
              <Pressable accessibilityRole="button" onPress={() => { setPolicyError(''); setAttempt(value => value + 1); }}>
                <Text style={{ color: colors.dangerText }}>{policyError} Chạm để thử lại.</Text>
              </Pressable>
            )}
            {policy && remaining > 0 && (
              <View accessibilityRole="radiogroup" style={styles.content}>
                <Text style={[styles.label, { color: colors.text }]}>Lý do hủy</Text>
                {policy.reasons.map(item => (
                  <Pressable key={item.code} accessibilityRole="radio" accessibilityState={{ checked: choice === item.code }}
                    disabled={busy} onPress={() => setChoice(item.code)}
                    style={[styles.option, { borderColor: choice === item.code ? colors.accentText : colors.border }]}>
                    <Text style={{ color: choice === item.code ? colors.accentText : colors.text }}>
                      {choice === item.code ? '◉' : '○'}  {item.label}
                    </Text>
                  </Pressable>
                ))}
                {choice === 'OTHER' && <TextInput accessibilityLabel="Nhập lý do hủy" placeholder="Nhập lý do hủy"
                  placeholderTextColor={colors.textMuted} multiline maxLength={2000} editable={!busy} value={reason}
                  onChangeText={setReason} style={[styles.option, styles.input, { color: colors.text, borderColor: colors.border }]} />}
              </View>
            )}
            {!!error && <Text accessibilityRole="alert" style={{ color: colors.dangerText }}>{error}</Text>}
          </ScrollView>
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" disabled={busy} onPress={close} style={[styles.option, styles.action, { borderColor: colors.border }]}>
              <Text style={{ color: colors.text }}>Đóng</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={!canSubmit || busy} onPress={() => void submit()}
              style={[styles.option, styles.action, { backgroundColor: colors.dangerText, borderColor: colors.dangerText }, (!canSubmit || busy) && styles.disabled]}>
              <Text style={styles.confirm}>{busy ? 'Đang hủy…' : 'Xác nhận hủy đơn'}</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: '#0007', justifyContent: 'flex-end' },
  sheet: { maxHeight: '90%', padding: Spacing.three, gap: Spacing.three, borderTopLeftRadius: BorderRadius.lg, borderTopRightRadius: BorderRadius.lg },
  title: { fontSize: 18, fontWeight: '700' },
  content: { gap: Spacing.two },
  notice: { borderRadius: BorderRadius.md, padding: Spacing.three, lineHeight: 20 },
  label: { fontWeight: '600' },
  option: { padding: Spacing.three, borderRadius: BorderRadius.md, borderWidth: 1 },
  input: { minHeight: 80, textAlignVertical: 'top' },
  actions: { flexDirection: 'row', gap: Spacing.two },
  action: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.45 },
  confirm: { color: '#fff', fontWeight: '700' },
});
