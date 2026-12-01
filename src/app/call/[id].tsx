import { lazy, Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, BackHandler, Image, Pressable, StyleSheet, Text, Vibration, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { callAction, getCall, getCallCredentials, supportsNativeCalls, type BookingCall, type CallAction, type CallCredentials } from '@/api/bookingCalls';
import { BookingCallControl, callControlStyles } from '@/components/common/BookingCallControl';
import { IconSymbol } from '@/components/common/IconSymbol';
import { BrandColors } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { ChatRepository, getChatActor } from '@/data/connectedChatRepository';
import { remoteImageSource } from '@/utils/image-source';

const Room = lazy(() => import('@/components/common/BookingCallRoom'));
const callFinished = { ENDED: 'Cuộc gọi đã kết thúc', DECLINED: 'Cuộc gọi đã bị từ chối', MISSED: 'Cuộc gọi nhỡ' };

export default function BookingCallRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { currentUser } = useAuth();
  return <BookingCallScreen key={`${currentUser?.id}:${id}`} id={id} />;
}

function BookingCallScreen({ id }: { id: string }) {
  const router = useRouter();
  const { currentUser } = useAuth();
  const { height, width } = useWindowDimensions();
  const [call, setCall] = useState<BookingCall | null>(null);
  const [credentials, setCredentials] = useState<CallCredentials | null>(null);
  const [readError, setReadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [mediaError, setMediaError] = useState('');
  const [mediaStatus, setMediaStatus] = useState('Đang kết nối âm thanh…');
  const [mediaAttempt, setMediaAttempt] = useState(0);
  const [mediaStopped, setMediaStopped] = useState(false);
  const [answeredHere, setAnsweredHere] = useState(false);
  const [pending, setPending] = useState<CallAction | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const lifetime = useRef<AbortController | null>(null);
  const revision = useRef(0);
  const mutation = useRef(false);
  const nativeCalls = supportsNativeCalls();
  const isStaff = currentUser?.role === 'STAFF';
  const conversationId = call ? String(call.conversationId) : undefined;
  const conversations = useSyncExternalStore(ChatRepository.subscribe, ChatRepository.list, ChatRepository.list);
  const conversation = conversations.find(item => item.id === conversationId);
  const avatar = isStaff ? conversation?.customerAvatar : conversation?.staffAvatar;
  const peerName = (isStaff ? conversation?.customerName : conversation?.staffName)?.trim() ||
    (isStaff ? 'Khách hàng' : 'Nhân viên');
  const avatarSource = avatarFailed ? undefined : remoteImageSource(avatar);

  useEffect(() => {
    if (conversationId && !conversation) {
      void ChatRepository.loadList(getChatActor(currentUser)).catch(() => {});
    }
  }, [conversationId, conversation, currentUser]);
  useEffect(() => { setAvatarFailed(false); }, [avatar]);

  const close = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace(isStaff ? '/staff/jobs' : '/(tabs)/chat');
  }, [router, isStaff]);

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    let reading = false;
    let finished = false;
    const refresh = async () => {
      if (reading || finished || mutation.current || AppState.currentState !== 'active') return;
      reading = true;
      const version = revision.current;
      const isCurrent = () => !controller.signal.aborted && version === revision.current;
      try {
        const result = await getCall(id, controller.signal);
        if (isCurrent()) {
          setCall(result);
          setReadError('');
          finished = result.status in callFinished;
        }
      } catch (cause) {
        if (isCurrent()) setReadError(cause instanceof Error ? cause.message : 'Chưa tải được cuộc gọi.');
      } finally {
        reading = false;
      }
    };
    void refresh();
    const timer = setInterval(refresh, 2000);
    const foreground = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    return () => { controller.abort(); clearInterval(timer); foreground.remove(); };
  }, [id]);

  const status = call?.status;
  const isCallee = call && String(call.calleeId) === currentUser?.id;
  const incoming = status === 'RINGING' && isCallee;
  const answeredElsewhere = status === 'ACCEPTED' && isCallee && !answeredHere;
  const terminal = status === 'ENDED' || status === 'DECLINED' || status === 'MISSED';
  const finished = terminal || answeredElsewhere;
  const inRoom = status === 'ACCEPTED' && nativeCalls && !answeredElsewhere && !mediaStopped;
  useEffect(() => {
    if (!incoming || !nativeCalls || pending) return;
    const ring = (state: typeof AppState.currentState) => {
      if (state === 'active') Vibration.vibrate([0, 600, 650, 600, 2000], true);
      else Vibration.cancel();
    };
    ring(AppState.currentState);
    const foreground = AppState.addEventListener('change', ring);
    return () => { foreground.remove(); Vibration.cancel(); };
  }, [incoming, nativeCalls, pending]);

  useEffect(() => {
    if (!inRoom) return;
    const controller = new AbortController();
    setCredentials(null);
    setMediaError('');
    setMediaStatus('Đang kết nối âm thanh…');
    void getCallCredentials(id, controller.signal)
      .then(result => { if (!controller.signal.aborted) setCredentials(result); })
      .catch(cause => {
        if (!controller.signal.aborted) setMediaError(cause instanceof Error ? cause.message : 'Chưa mở được phòng gọi.');
      });
    return () => controller.abort();
  }, [id, inRoom, mediaAttempt]);

  const action = useCallback(async (value: CallAction) => {
    const controller = lifetime.current;
    if (!controller || controller.signal.aborted || mutation.current) return;
    mutation.current = true;
    revision.current++;
    setPending(value);
    setActionError('');
    if (value === 'END') setMediaStopped(true);
    try {
      const result = await callAction(id, value, controller.signal);
      if (controller.signal.aborted) return;
      if (value === 'ACCEPT' && result.status === 'ACCEPTED') setAnsweredHere(true);
      setCall(result);
      if (value !== 'ACCEPT') close();
    } catch (cause) {
      if (!controller.signal.aborted) setActionError(cause instanceof Error ? cause.message : 'Chưa cập nhật được cuộc gọi.');
    } finally {
      mutation.current = false;
      if (!controller.signal.aborted) setPending(null);
    }
  }, [id, close]);
  const end = useCallback(() => { void action('END'); }, [action]);
  useEffect(() => {
    if (!finished) return;
    const timer = setTimeout(close, 2000);
    return () => clearTimeout(timer);
  }, [finished, close]);
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!call || finished) close();
      else void action(incoming ? 'DECLINE' : 'END');
      return true;
    });
    return () => back.remove();
  }, [action, call, close, finished, incoming]);

  let statusLabel = 'Đang tải cuộc gọi…';
  if (terminal) statusLabel = callFinished[status];
  else if (answeredElsewhere) statusLabel = 'Cuộc gọi đã được nhận';
  else if (!nativeCalls) statusLabel = 'Cần bản cài có hỗ trợ gọi thoại';
  else if (readError && !call) statusLabel = 'Chưa mở được cuộc gọi';
  else if (pending === 'ACCEPT') statusLabel = 'Đang nhận cuộc gọi…';
  else if (pending) statusLabel = 'Đang kết thúc…';
  else if (incoming) statusLabel = 'Cuộc gọi thoại đến';
  else if (status === 'RINGING') statusLabel = 'Đang đổ chuông…';
  else if (mediaStopped) statusLabel = 'Chờ xác nhận kết thúc';
  else if (mediaError) statusLabel = 'Chưa kết nối được âm thanh';
  else if (inRoom) statusLabel = mediaStatus;
  const ringSize = Math.min(width - 36, height * 0.4, 326);
  const avatarSize = ringSize * 0.48;
  const endControl = <View style={callControlStyles.row}>
    <BookingCallControl icon="phoneDown" label="Kết thúc" tone="end" disabled={pending !== null} onPress={end} />
  </View>;
  const error = finished ? '' : actionError || mediaError || readError;

  return (
    <LinearGradient colors={['#007E59', '#075846', '#112E2B']} locations={[0, 0.48, 1]} style={styles.screen}>
      <StatusBar style="light" />
      <SafeAreaView style={styles.content}>
        <Text style={styles.brand}>CleanMaster</Text>
        <View style={styles.identity}>
          <View style={[styles.ring, { width: ringSize, height: ringSize }]}>
            <View style={[styles.ring, { width: ringSize * 0.76, height: ringSize * 0.76 }]}>
              <View style={[styles.avatar, { width: avatarSize, height: avatarSize }]}>
                {avatarSource
                  ? <Image source={avatarSource} style={StyleSheet.absoluteFill} onError={() => setAvatarFailed(true)} />
                  : <IconSymbol name="user" size={avatarSize * 0.48} color={BrandColors.primaryDark} />}
              </View>
            </View>
          </View>
          {!!conversationId && <Text style={styles.name} numberOfLines={2}>{peerName}</Text>}
          <Text accessibilityLiveRegion="polite" style={styles.status}>{statusLabel}</Text>
          {!!call && <Text style={styles.booking}>Đơn {conversation?.bookingCode || `#${call.bookingId}`}</Text>}
        </View>
        <View style={styles.actions}>
          {!!error && <Text accessibilityRole="alert" style={callControlStyles.error}>{error}</Text>}
          {inRoom && mediaError ? <Pressable accessibilityRole="button" disabled={pending !== null}
            style={styles.retry} onPress={() => setMediaAttempt(value => value + 1)}><Text style={styles.retryLabel}>Kết nối lại</Text></Pressable> : null}
          {finished || !call ? (
            <View style={callControlStyles.row}>
              <BookingCallControl icon="close" label="Đóng" onPress={close} />
            </View>
          ) : incoming ? (
            <View style={[callControlStyles.row, styles.incomingActions]}>
              <BookingCallControl icon="phoneDown" label="Từ chối" tone="end" disabled={pending !== null} onPress={() => void action('DECLINE')} />
              <BookingCallControl icon="phone" label="Nghe máy" tone="accept" disabled={pending !== null || !nativeCalls} onPress={() => void action('ACCEPT')} />
            </View>
          ) : inRoom && credentials ? (
            <Suspense fallback={endControl}>
              <Room {...credentials} busy={pending !== null} onEnd={end} onStatus={setMediaStatus} onError={setMediaError} />
            </Suspense>
          ) : endControl}
        </View>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flex: 1, paddingHorizontal: 24, paddingBottom: 18 },
  brand: { color: BrandColors.white, textAlign: 'center', fontSize: 18, fontWeight: '800', marginTop: 14 },
  identity: { alignItems: 'center', marginTop: 12, gap: 6 },
  ring: { backgroundColor: '#FFFFFF13', borderWidth: 1, borderColor: '#FFFFFF1D', borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  avatar: { borderWidth: 3, borderColor: '#FFFFFF90', borderRadius: 999, backgroundColor: BrandColors.primaryLight, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  name: { color: BrandColors.white, fontSize: 29, fontWeight: '800', textAlign: 'center' },
  status: { color: '#DEFFF2', textAlign: 'center', fontSize: 16, fontWeight: '600' },
  booking: { marginTop: 6, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, overflow: 'hidden', backgroundColor: '#FFFFFF18', color: '#DEFFF2', fontSize: 12 },
  actions: { marginTop: 'auto', paddingTop: 10, width: '100%', maxWidth: 440, alignSelf: 'center' },
  incomingActions: { justifyContent: 'space-evenly' },
  retry: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 16, marginBottom: 12, borderRadius: 20, backgroundColor: '#FFFFFF24' },
  retryLabel: { color: BrandColors.white, fontWeight: '600' },
});
