import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { operationRequest } from '@/api/operations';

type Summary = { id: number; status: string; customerReplyClosed: boolean };
type Thread = Pick<Summary, 'customerReplyClosed'> & {
  messages: { id: number; senderRole: 'ADMIN' | 'CUSTOMER'; content: string; createdAt: string }[];
};

function useConversationData<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    let loading = false;
    const load = async () => {
      if (loading) return;
      loading = true;
      try {
        const result = await operationRequest<T>('booking', path, 'GET', undefined, controller.signal);
        if (!controller.signal.aborted) {
          setData(result);
          setError('');
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'Chưa tải được hội thoại.');
        }
      } finally {
        loading = false;
      }
    };
    void load();
    const timer = setInterval(() => void load(), 10000);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [path, revision]));
  return { data, error, reload: () => setRevision(value => value + 1) };
}

function IncidentMessages({ incidentId }: { incidentId: number }) {
  const path = `/incidents/${incidentId}/messages`;
  const thread = useConversationData<Thread>(path);
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<AbortController | null>(null);
  const request = useRef({ content: '', key: '' });
  useEffect(() => () => pending.current?.abort(), []);

  const send = async () => {
    const text = content.trim();
    if (pending.current || !thread.data || thread.data.customerReplyClosed || !text) return;
    if (request.current.content !== text) {
      request.current = { content: text, key: `reply-${Date.now()}-${Math.random().toString(36).slice(2)}` };
    }
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError('');
    try {
      await operationRequest('booking', path, 'POST', { content: text, clientKey: request.current.key }, controller.signal);
      if (!controller.signal.aborted) {
        setContent('');
        request.current = { content: '', key: '' };
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Chưa gửi được tin nhắn.');
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) {
        setBusy(false);
        thread.reload();
      }
    }
  };

  return (
    <View style={styles.thread}>
      {!thread.data && !thread.error && <Text style={styles.note}>Đang tải tin nhắn…</Text>}
      {!!thread.error && <Text accessibilityRole="alert" style={styles.error}>{thread.error}</Text>}
      {thread.data?.messages.map(message => (
        <View key={message.id} style={[styles.message, message.senderRole === 'ADMIN' && styles.adminMessage]}>
          <Text style={styles.note}>{message.senderRole === 'ADMIN' ? 'CleanMaster' : 'Bạn'}
            {' · '}{new Date(message.createdAt).toLocaleString('vi-VN')}</Text>
          <Text selectable style={styles.content}>{message.content}</Text>
        </View>
      ))}
      {thread.data?.customerReplyClosed ? (
        <Text style={styles.note}>CleanMaster đã dừng nhận phản hồi cho khiếu nại này. Bạn vẫn xem được lịch sử tin nhắn.</Text>
      ) : thread.data && (
        <>
          <TextInput accessibilityLabel="Phản hồi cho CleanMaster" placeholder="Nhập phản hồi" multiline maxLength={2000}
            editable={!busy} value={content} onChangeText={setContent} style={styles.input} />
          <Pressable accessibilityRole="button" disabled={busy || !content.trim()} onPress={() => void send()}
            style={[styles.button, (busy || !content.trim()) && styles.disabled]}>
            <Text style={styles.buttonText}>{busy ? 'Đang gửi…' : 'Gửi phản hồi'}</Text>
          </Pressable>
        </>
      )}
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    </View>
  );
}

export function BookingIncidentConversations({ bookingId }: { bookingId: string }) {
  const list = useConversationData<Summary[]>(`/bookings/${bookingId}/incident-conversations`);
  const [selected, setSelected] = useState<number | null>(null);
  if (!list.data?.length && !list.error) return null;
  return (
    <View style={styles.thread}>
      <Text style={styles.heading}>Tin nhắn khiếu nại</Text>
      {!!list.error && (
        <Pressable accessibilityRole="button" onPress={list.reload}>
          <Text style={styles.error}>{list.error} · Tải lại</Text>
        </Pressable>
      )}
      {list.data?.map(item => (
        <View key={item.id} style={styles.thread}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: selected === item.id }}
            onPress={() => setSelected(current => current === item.id ? null : item.id)} style={styles.message}>
            <Text style={styles.link}>Hội thoại #{item.id} · {item.customerReplyClosed ? 'Chỉ đọc' :
              item.status === 'RESOLVED' ? 'Đã xử lý' : 'Đang xử lý'}</Text>
          </Pressable>
          {selected === item.id && <IncidentMessages incidentId={item.id} />}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  thread: { gap: 8 },
  heading: { color: '#0f172a', fontSize: 15, fontWeight: '700' },
  content: { color: '#0f172a', fontSize: 14, marginTop: 3 },
  message: { backgroundColor: '#f1f5f9', borderRadius: 10, padding: 10 },
  adminMessage: { backgroundColor: '#ecfdf5' },
  link: { color: '#047857', fontSize: 14, fontWeight: '700' },
  note: { color: '#475569', fontSize: 12 },
  error: { color: '#be123c', fontSize: 13 },
  input: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, minHeight: 54, color: '#0f172a', padding: 10 },
  button: { alignSelf: 'flex-end', backgroundColor: '#047857', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
  buttonText: { color: '#fff', fontWeight: '700' },
  disabled: { opacity: 0.5 },
});
