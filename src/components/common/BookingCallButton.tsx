import { useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useRouter } from 'expo-router';
import { operationRequest, operationSession } from '@/api/operations';
import { callKey, supportsNativeCalls, type BookingCall } from '@/api/bookingCalls';
import { useAuth } from '@/context/AuthContext';
import { ChatRepository, getChatActor } from '@/data/connectedChatRepository';
import { IconSymbol } from './IconSymbol';

type CallTarget = { conversationId: string; bookingId?: never; staffId?: never } |
  { conversationId?: never; bookingId: string; staffId: string };

type Props = CallTarget & {
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
};

export function BookingCallButton({ conversationId, bookingId, staffId, disabled = false, style, textStyle }: Props) {
  const router = useRouter();
  const { currentUser } = useAuth();
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const request = useRef<{ target: string; key: string } | null>(null);

  const placeCall = async () => {
    if (disabled || locked.current) return;
    if (!supportsNativeCalls()) {
      Alert.alert('Cần bản cài hỗ trợ cuộc gọi', 'Hãy mở CleanMaster bằng bản cài có hỗ trợ gọi thoại.');
      return;
    }
    const session = operationSession();
    const actor = getChatActor(currentUser);
    if (!session || !actor || session.userId !== actor.userId) {
      Alert.alert('Chưa gọi được', 'Vui lòng đăng nhập để gọi trong đơn hàng.');
      return;
    }
    locked.current = true;
    setBusy(true);
    try {
      let target = conversationId;
      if (!target) {
        await ChatRepository.loadList(actor);
        if (operationSession()?.token !== session.token) return;
        const access = ChatRepository.resolveForBooking(bookingId, actor, staffId);
        if (access.kind !== 'READY') throw new Error('Chưa tìm thấy cuộc trò chuyện của người này trong đơn.');
        target = access.conversation.id;
      }
      if (request.current?.target !== target) request.current = { target, key: callKey() };
      const call = await operationRequest<BookingCall>('booking', `/conversations/${target}/calls`, 'POST', { requestKey: request.current.key });
      request.current = null;
      if (operationSession()?.token === session.token) {
        router.push({ pathname: '/call/[id]', params: { id: String(call.id) } });
      }
    } catch (cause) {
      if (operationSession()?.token === session.token) {
        Alert.alert('Chưa gọi được', cause instanceof Error ? cause.message : 'Vui lòng thử lại.');
      }
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Gọi thoại trong đơn hàng"
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      style={[styles.button, style, (disabled || busy) && styles.disabled]}
      onPress={() => void placeCall()}
    >
      <IconSymbol name="phone" size={16} color={bookingId ? '#FFFFFF' : '#00875F'} />
      <Text style={[styles.text, textStyle]} numberOfLines={1}>{busy ? 'Đang gọi…' : bookingId ? 'Gọi thoại' : 'Gọi'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 44, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1,
    borderColor: '#A7F3D0', backgroundColor: '#ECFDF5', flexDirection: 'row',
    justifyContent: 'center', alignItems: 'center', gap: 5,
  },
  disabled: { opacity: 0.45 },
  text: { color: '#00875F', fontWeight: '700', fontSize: 13 },
});
