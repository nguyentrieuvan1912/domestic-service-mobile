import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { SafeAreaView } from 'react-native-safe-area-context';
import { evidencePath } from '@/api/jobEvidence';
import { operationRequest, operationSession } from '@/api/operations';
import { IconSymbol } from './IconSymbol';

type Original = { type?: 'image' | 'video'; url?: string; dataUrl?: string };

function FullVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri);
  return <VideoView player={player} style={s.original} contentFit="contain" nativeControls />;
}

export function EvidencePhoto({ bookingId, evidenceId, thumbnail, caption, video = false, compact = false }: {
  bookingId: string | number;
  evidenceId: string | number;
  thumbnail: string;
  caption: string;
  video?: boolean;
  compact?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const [original, setOriginal] = useState<Original | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const request = useRef<AbortController | null>(null);
  const owner = operationSession()?.token;
  useEffect(() => () => request.current?.abort(), [bookingId, evidenceId, owner]);

  async function open() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setVisible(true);
    setOriginal(null);
    setLoading(true);
    setError('');
    try {
      const result = await operationRequest<Original>('booking', `${evidencePath(bookingId)}/${evidenceId}/original`, 'GET', undefined, controller.signal);
      if (!controller.signal.aborted && owner === operationSession()?.token) setOriginal(result);
    } catch (cause) {
      if (!controller.signal.aborted && owner === operationSession()?.token)
        setError(cause instanceof Error ? cause.message : 'Chưa xem được minh chứng.');
    } finally {
      if (request.current === controller) {
        request.current = null;
        setLoading(false);
      }
    }
  }

  function close() {
    request.current?.abort();
    request.current = null;
    setVisible(false);
    setOriginal(null);
  }

  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={`Xem ${video ? 'video' : 'ảnh'}: ${caption}`} onPress={() => void open()} style={[s.photo, compact && s.compact]}>
      <View>
        <Image source={{ uri: thumbnail }} style={[s.thumbnail, compact && s.compactThumbnail]} resizeMode="cover" />
        {video && <View style={s.play}><IconSymbol name="play" size={16} color="#fff" /><Text style={s.closeText}>Video</Text></View>}
      </View>
      {!compact && <Text style={s.hint}>Chạm để xem {video ? 'video' : 'ảnh gốc'}</Text>}
    </Pressable>
    <Modal visible={visible} animationType="fade" onRequestClose={close}>
      <SafeAreaView style={s.overlay}>
        <Text style={s.caption}>{caption}</Text>
        {loading && <ActivityIndicator color="#fff" />}
        {!!error && <Text style={s.error}>{error}</Text>}
        {original?.type === 'video' && original.url ? <FullVideo uri={original.url} /> : (
          <Image source={{ uri: original?.url || original?.dataUrl || thumbnail }} resizeMode="contain" style={s.original} />
        )}
        <Pressable accessibilityRole="button" onPress={close} style={s.close}><Text style={s.closeText}>Đóng</Text></Pressable>
      </SafeAreaView>
    </Modal>
  </>;
}

const s = StyleSheet.create({
  photo: { gap: 6, marginVertical: 8, padding: 8, backgroundColor: '#fff', borderRadius: 14 },
  compact: { padding: 4, marginVertical: 0 },
  thumbnail: { width: 210, maxWidth: '100%', height: 150, borderRadius: 12, backgroundColor: '#E2E8F0' },
  compactThumbnail: { width: '100%', height: 100, borderRadius: 8 },
  play: { position: 'absolute', left: 7, bottom: 7, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#173B2F', padding: 5, borderRadius: 6 },
  hint: { fontSize: 11, color: '#526B5A' },
  overlay: { flex: 1, backgroundColor: '#05120C', paddingHorizontal: 16, gap: 14, alignItems: 'center' },
  caption: { color: '#fff', fontSize: 15, fontWeight: '700', textAlign: 'center', paddingTop: 8 },
  original: { flex: 1, width: '100%' },
  error: { color: '#FCA5A5', textAlign: 'center' },
  close: { padding: 15, borderRadius: 12, backgroundColor: '#008052', alignSelf: 'stretch', alignItems: 'center', marginBottom: 8 },
  closeText: { color: '#fff', fontWeight: '700' },
});
