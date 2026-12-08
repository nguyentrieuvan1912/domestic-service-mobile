import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from 'expo-router';
import { operationRequest, operationSession } from '@/api/operations';
import {
  checkComplaintFiles, complaintDraftFile, MAX_COMPLAINT_ATTACHMENTS, sendBookingComplaint,
  type ComplaintAttachment, type ComplaintDraftFile,
} from '@/api/bookingComplaints';
import { CommunityMediaGallery, CommunityMediaViewer, type DisplayMedia } from '@/components/community/CommunityMediaGallery';
import type { ConnectedBooking } from '@/data/connectedBookings';
import { BookingIncidentConversations } from './BookingIncidentConversations';

type Incident = { id: number; reason: string; status: string; attachments?: ComplaintAttachment[] };
type Voucher = { code: string; description: string; expires_at: string; used_count: number; booking_id: number };

export function BookingComplaintPanel({ booking }: { booking: ConnectedBooking }) {
  const [items, setItems] = useState<Incident[]>([]);
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [reason, setReason] = useState('');
  const [staff, setStaff] = useState('');
  const [files, setFiles] = useState<ComplaintDraftFile[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [notice, setNotice] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [viewer, setViewer] = useState<{ media: DisplayMedia[]; index: number } | null>(null);
  const requestKey = useRef('');
  const activeSend = useRef<AbortController | null>(null);
  const pickingFiles = useRef(false);
  const owner = operationSession()?.token;
  useEffect(() => () => activeSend.current?.abort(), []);

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    const path = `/bookings/${booking.id}/incidents`;
    void Promise.allSettled([
      operationRequest<Incident[]>('booking', path, 'GET', undefined, controller.signal),
      operationRequest<Voucher[]>('catalog', '/customer/vouchers', 'GET', undefined, controller.signal),
    ]).then(([incidents, coupons]) => {
      if (controller.signal.aborted || owner !== operationSession()?.token) return;
      if (incidents.status === 'fulfilled') setItems(incidents.value);
      if (coupons.status === 'fulfilled') setVouchers(coupons.value.filter(coupon => String(coupon.booking_id) === booking.id));
      const failure = incidents.status === 'rejected' ? incidents.reason : coupons.status === 'rejected' ? coupons.reason : null;
      setLoadError(failure instanceof Error ? failure.message : failure ? 'Chưa tải được thông tin khiếu nại.' : '');
      setLoading(false);
    });
    return () => controller.abort();
  }, [booking.id, owner, attempt]));

  const edit = (change: () => void) => {
    if (activeSend.current) return;
    requestKey.current = '';
    setError('');
    change();
  };

  const choose = async () => {
    if (activeSend.current || pickingFiles.current || files.length >= MAX_COMPLAINT_ATTACHMENTS) return;
    pickingFiles.current = true;
    setPicking(true);
    setError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsMultipleSelection: true,
        selectionLimit: MAX_COMPLAINT_ATTACHMENTS - files.length,
        quality: 1,
      });
      if (result.canceled || owner !== operationSession()?.token) return;
      const next = [...files];
      for (const asset of result.assets) {
        if (!next.some(item => item.asset.uri === asset.uri)) next.push(complaintDraftFile(asset));
      }
      checkComplaintFiles(next);
      edit(() => setFiles(next));
    } catch (cause) {
      if (owner === operationSession()?.token) {
        setError(cause instanceof Error ? cause.message : 'Chưa chọn được tệp.');
      }
    } finally {
      pickingFiles.current = false;
      setPicking(false);
    }
  };

  const submit = async () => {
    if (activeSend.current || pickingFiles.current || !reason.trim()) return;
    const controller = new AbortController();
    activeSend.current = controller;
    if (!requestKey.current) requestKey.current = `complaint-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const isCurrent = () => !controller.signal.aborted && owner === operationSession()?.token;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await sendBookingComplaint(booking.id, { reason: reason.trim(), staffId: staff, requestKey: requestKey.current },
        files, controller.signal);
      if (!isCurrent()) return;
      setNotice('Đã gửi khiếu nại tới admin.');
      setReason('');
      setStaff('');
      setFiles([]);
      setOpen(false);
      requestKey.current = '';
      setAttempt(value => value + 1);
    } catch (cause) {
      if (isCurrent()) setError(cause instanceof Error ? cause.message : 'Chưa gửi được khiếu nại.');
    } finally {
      activeSend.current = null;
      if (isCurrent()) setBusy(false);
    }
  };

  const openMedia = (media: DisplayMedia[], index: number) => setViewer({ media, index });
  const draftMedia = files.map(({ asset, type }) => ({ uri: asset.uri, type, width: asset.width, height: asset.height }));
  const submitDisabled = busy || picking || !reason.trim();
  return (
    <View style={styles.panel}>
      <Text style={styles.title}>Khiếu nại & hỗ trợ đơn hàng</Text>
      <Text style={styles.note}>Báo cáo chất lượng, thái độ hoặc tình trạng nhân viên để admin kiểm tra đúng đơn này.</Text>
      {loading && <ActivityIndicator />}
      {!!loadError && <View style={styles.group}>
        <Text accessibilityRole="alert" style={styles.error}>{loadError}</Text>
        <Pressable onPress={() => setAttempt(value => value + 1)}><Text style={styles.link}>Tải lại</Text></Pressable>
      </View>}
      {!!notice && <Text style={styles.link}>{notice}</Text>}
      {vouchers.map(voucher => <View key={voucher.code} style={styles.voucher}>
        <Text selectable style={styles.link}>Ưu đãi xin lỗi 5%: {voucher.code}</Text>
        <Text style={styles.note}>{voucher.description} · {voucher.used_count ? 'Đã dùng' :
          `Hạn ${new Date(voucher.expires_at).toLocaleDateString('vi-VN')}`}</Text>
      </View>)}
      {items.map(item => <View key={item.id} style={styles.historyItem}>
        <Text style={styles.label}>#{item.id} · {item.status === 'OPEN' ? 'Đang chờ admin xử lý' : 'Đã xử lý'}</Text>
        <Text style={styles.note}>{item.reason}</Text>
        <CommunityMediaGallery compact media={(item.attachments ?? []).map(file => ({ type: file.type, uri: file.url }))} onOpen={openMedia} />
      </View>)}
      <BookingIncidentConversations bookingId={booking.id} />
      <Pressable accessibilityRole="button" disabled={busy || picking} onPress={() => setOpen(value => !value)} style={styles.toggle}>
        <Text style={styles.toggleText}>{open ? 'Thu gọn' : 'Gửi khiếu nại cho admin'}</Text>
      </Pressable>
      {open && <>
        <Text style={styles.label}>Nhân viên liên quan</Text>
        <Pressable accessibilityRole="radio" accessibilityState={{ selected: staff === '' }} disabled={busy}
          onPress={() => edit(() => setStaff(''))}>
          <Text style={staff === '' ? styles.link : styles.note}>○ Toàn bộ đơn / chưa xác định</Text>
        </Pressable>
        {booking.assignments.map((assignment, index) => (
          <Pressable key={`${assignment.staffId}-${index}`} accessibilityRole="radio"
            accessibilityState={{ selected: staff === assignment.staffId }} disabled={busy}
            onPress={() => edit(() => setStaff(assignment.staffId))}>
            <Text style={staff === assignment.staffId ? styles.link : styles.note}>
              ○ {String(assignment.staffSnapshot?.fullName || `Nhân viên #${assignment.staffId}`)}
            </Text>
          </Pressable>
        ))}
        <TextInput accessibilityLabel="Nội dung khiếu nại" multiline maxLength={2000} editable={!busy}
          placeholder="Mô tả rõ sự việc, thời gian và nội dung cần kiểm tra…"
          value={reason} onChangeText={value => edit(() => setReason(value))} style={styles.input} />
        <View style={styles.group}>
          <Text style={styles.label}>Ảnh và video đính kèm</Text>
          <Text style={styles.note}>Ảnh tự chuyển sang JPEG. Tối đa 3 tệp, tổng 30 MB khi gửi. Mỗi ảnh tối đa 10 MB, mỗi video tối đa 20 MB và 2 phút.</Text>
          <Pressable accessibilityRole="button" disabled={busy || picking || files.length >= MAX_COMPLAINT_ATTACHMENTS}
            onPress={() => void choose()} style={styles.attach}>
            <Text style={styles.link}>{picking ? 'Đang chọn…' : `Thêm ảnh hoặc video (${files.length}/${MAX_COMPLAINT_ATTACHMENTS})`}</Text>
          </Pressable>
          <CommunityMediaGallery compact media={draftMedia} onOpen={openMedia} />
          {files.map(({ asset, type }, index) => <View key={asset.uri} style={styles.fileRow}>
            <Text style={styles.fileName} numberOfLines={1}>{asset.fileName || `${type === 'image' ? 'Ảnh' : 'Video'} ${index + 1}`}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`Bỏ tệp ${index + 1}`} disabled={busy || picking}
              onPress={() => edit(() => setFiles(previous => previous.filter(file => file.asset.uri !== asset.uri)))}>
              <Text style={styles.error}>Bỏ tệp</Text>
            </Pressable>
          </View>)}
        </View>
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        <Pressable accessibilityRole="button" accessibilityState={{ busy }} disabled={submitDisabled}
          onPress={() => void submit()} style={[styles.submit, submitDisabled && styles.disabled]}>
          <Text style={styles.submitText}>{busy ? 'Đang gửi khiếu nại…' : 'Gửi khiếu nại'}</Text>
        </Pressable>
      </>}
      {viewer && <Modal visible animationType="fade" onRequestClose={() => setViewer(null)}>
        <CommunityMediaViewer {...viewer} onClose={() => setViewer(null)}
          onIndex={index => setViewer(previous => previous && { ...previous, index })} />
      </Modal>}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { marginHorizontal: 16, marginVertical: 12, padding: 16, borderRadius: 16, backgroundColor: '#fff', gap: 12, borderWidth: 1, borderColor: '#e2e8f0' },
  title: { fontSize: 17, fontWeight: '700' },
  label: { fontWeight: '600' },
  note: { fontSize: 13, lineHeight: 20, color: '#475569' },
  error: { color: '#b91c1c' },
  link: { color: '#047857', fontWeight: '600' },
  group: { gap: 8 },
  voucher: { backgroundColor: '#ecfdf5', padding: 12, borderRadius: 10, gap: 5 },
  historyItem: { borderTopWidth: 1, borderColor: '#e2e8f0', paddingTop: 10, gap: 6 },
  toggle: { padding: 12, borderRadius: 10, backgroundColor: '#fff7ed' },
  toggleText: { color: '#c2410c', fontWeight: '600', textAlign: 'center' },
  input: { minHeight: 110, textAlignVertical: 'top', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, padding: 12 },
  attach: { backgroundColor: '#ecfdf5', borderRadius: 10, padding: 12, alignItems: 'center' },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  fileName: { flex: 1, color: '#475569' },
  submit: { backgroundColor: '#047857', borderRadius: 10, padding: 14 },
  submitText: { color: '#fff', fontWeight: '700', textAlign: 'center' },
  disabled: { opacity: 0.5 },
});
