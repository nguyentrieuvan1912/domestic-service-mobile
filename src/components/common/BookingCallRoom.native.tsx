import { useEffect, useRef, useState } from 'react';
import { PermissionsAndroid, Platform, Text, View } from 'react-native';
import {
  AndroidAudioTypePresets, AudioSession, LiveKitRoom, registerGlobals,
  useConnectionState, useLocalParticipant, useRemoteParticipants,
} from '@livekit/react-native';
import { ConnectionState } from 'livekit-client';
import { BookingCallControl, callControlStyles } from './BookingCallControl';
import type { BookingCallRoomProps } from './BookingCallRoom';

registerGlobals();

export default function BookingCallRoom({ serverUrl, token, busy, onEnd, onStatus, onError }: BookingCallRoomProps) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let disposed = false;
    let started = false;
    const setup = async () => {
      if (Platform.OS === 'android' && await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO) !== PermissionsAndroid.RESULTS.GRANTED) {
        throw new Error('Cần cho phép dùng micro để gọi thoại.');
      }
      if (disposed) return;
      await AudioSession.configureAudio({
        android: { audioTypeOptions: AndroidAudioTypePresets.communication, preferredOutputList: ['bluetooth', 'headset', 'earpiece', 'speaker'] },
        ios: { defaultOutput: 'earpiece' },
      });
      if (disposed) return;
      await AudioSession.startAudioSession();
      started = true;
      if (!disposed) setReady(true);
    };
    const task = setup().catch(cause => {
      if (!disposed) onError(cause instanceof Error ? cause.message : 'Chưa bật được âm thanh.');
    });
    return () => {
      disposed = true;
      void task.then(() => { if (started) return AudioSession.stopAudioSession(); }).catch(() => {});
    };
  }, [onError]);

  if (!ready) return <EndControl busy={busy} onEnd={onEnd} />;
  return (
    <LiveKitRoom
      serverUrl={serverUrl}
      token={token}
      connect
      audio
      onError={cause => onError(cause.message)}
      onMediaDeviceFailure={() => onError('Chưa truy cập được micro.')}
      onDisconnected={() => onError('Kết nối âm thanh đã ngắt.')}
    >
      <VoiceControls busy={busy} onEnd={onEnd} onStatus={onStatus} />
    </LiveKitRoom>
  );
}

function EndControl({ busy, onEnd }: Pick<BookingCallRoomProps, 'busy' | 'onEnd'>) {
  return <View style={callControlStyles.row}>
    <BookingCallControl icon="phoneDown" label="Kết thúc" tone="end" disabled={busy} onPress={onEnd} />
  </View>;
}

function VoiceControls({ busy, onEnd, onStatus }: Pick<BookingCallRoomProps, 'busy' | 'onEnd' | 'onStatus'>) {
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const connected = useConnectionState();
  const hasPeer = useRemoteParticipants().length > 0;
  const [speaker, setSpeaker] = useState(false);
  const [error, setError] = useState('');
  const [changing, setChanging] = useState(false);
  const previousRoute = useRef<string | undefined>(undefined);
  const status = connected === ConnectionState.Connected
    ? hasPeer ? 'Đang gọi thoại' : 'Đang chờ người nghe kết nối…'
    : connected === ConnectionState.Reconnecting ? 'Đang kết nối lại…' : 'Đang kết nối âm thanh…';
  useEffect(() => { onStatus(status); }, [onStatus, status]);

  const changeAudio = async (change: () => Promise<unknown>) => {
    setChanging(true);
    setError('');
    try {
      await change();
    } catch {
      setError('Chưa đổi được thiết bị âm thanh.');
    } finally {
      setChanging(false);
    }
  };

  const toggleSpeaker = () => changeAudio(async () => {
    const outputs = await AudioSession.getAudioOutputs();
    const loudspeaker = Platform.OS === 'ios' ? 'force_speaker' : 'speaker';
    const normal = Platform.OS === 'ios' ? 'default' :
      ['bluetooth', 'headset', 'earpiece'].find(output => outputs.includes(output));
    if (!speaker) previousRoute.current = normal;
    const route = speaker
      ? outputs.includes(previousRoute.current ?? '') ? previousRoute.current : normal
      : loudspeaker;
    if (!route || !outputs.includes(route)) throw new Error('Thiết bị âm thanh không khả dụng.');
    await AudioSession.selectAudioOutput(route);
    setSpeaker(!speaker);
  });
  const disabled = busy || changing || connected !== ConnectionState.Connected;

  return (
    <View>
      {!!error && <Text accessibilityRole="alert" style={callControlStyles.error}>{error}</Text>}
      <View style={callControlStyles.row}>
        <BookingCallControl icon="speaker" label={speaker ? 'Tắt loa' : 'Bật loa'} disabled={disabled}
          selected={speaker} onPress={() => void toggleSpeaker()} />
        <BookingCallControl icon="phoneDown" label="Kết thúc" tone="end" disabled={busy} onPress={onEnd} />
        <BookingCallControl icon={isMicrophoneEnabled ? 'microphone' : 'microphoneOff'}
          label={isMicrophoneEnabled ? 'Tắt mic' : 'Bật mic'} disabled={disabled} selected={!isMicrophoneEnabled}
          onPress={() => void changeAudio(() => localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled))} />
      </View>
    </View>
  );
}
