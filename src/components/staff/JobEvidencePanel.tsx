import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from 'expo-router';
import { operationRequest, operationSession } from '@/api/operations';
import { evidencePath, uploadJobEvidence, type EvidenceStage, type EvidenceUpload, type JobEvidence } from '@/api/jobEvidence';
import { IconSymbol } from '@/components/common/IconSymbol';
import { EvidencePhoto } from '@/components/common/EvidencePhoto';

const stages: EvidenceStage[] = ['BEFORE', 'AFTER'];
const stageTitle = { BEFORE: 'Trước khi thực hiện', AFTER: 'Sau khi thực hiện' };

export function JobEvidencePanel({ bookingId, status, onReadyChange, onBusyChange }: {
  bookingId: string;
  status: string;
  onReadyChange: (ready: boolean) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [items, setItems] = useState<JobEvidence[]>([]);
  const [loadError, setLoadError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [activeStage, setActiveStage] = useState<EvidenceStage | null>(null);
  const [progress, setProgress] = useState('');
  const [errors, setErrors] = useState<Partial<Record<EvidenceStage, string>>>({});
  const [failed, setFailed] = useState<Partial<Record<EvidenceStage, EvidenceUpload[]>>>({});
  const locked = useRef(false);
  const revision = useRef(0);
  const mounted = useRef(true);
  const owner = operationSession()?.token;
  const editable = status === 'EN_ROUTE' || status === 'IN_PROGRESS';
  const ready = stages.every(stage => items.some(item => item.stage === stage));

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      onBusyChange(false);
    };
  }, [onBusyChange]);
  useEffect(() => onReadyChange(loaded && ready), [loaded, ready, onReadyChange]);

  const isCurrent = useCallback(() => mounted.current && owner === operationSession()?.token, [owner]);
  const load = useCallback(async (signal?: AbortSignal) => {
    const version = revision.current;
    try {
      const rows = await operationRequest<JobEvidence[]>('booking', evidencePath(bookingId), 'GET', undefined, signal);
      if (isCurrent() && !signal?.aborted && version === revision.current) {
        setItems(rows);
        setLoaded(true);
        setLoadError('');
      }
    } catch (cause) {
      if (isCurrent() && !signal?.aborted && version === revision.current) {
        setLoadError(cause instanceof Error ? cause.message : 'Chưa tải được danh sách minh chứng.');
      }
    }
  }, [bookingId, isCurrent]);

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    let reading = false;
    const refresh = async () => {
      if (reading || locked.current || AppState.currentState !== 'active') return;
      reading = true;
      try { await load(controller.signal); }
      finally { reading = false; }
    };
    void refresh();
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    const timer = setInterval(() => void refresh(), 10000);
    return () => { controller.abort(); listener.remove(); clearInterval(timer); };
  }, [load]));

  async function run(stage: EvidenceStage, task: () => Promise<void>) {
    if (locked.current || !editable || !isCurrent()) return;
    locked.current = true;
    revision.current++;
    setActiveStage(stage);
    onBusyChange(true);
    setErrors(current => ({ ...current, [stage]: '' }));
    try {
      await task();
    } catch (cause) {
      if (isCurrent()) setErrors(current => ({
        ...current, [stage]: cause instanceof Error ? cause.message : 'Chưa xử lý được tệp minh chứng.',
      }));
    } finally {
      if (isCurrent()) {
        setActiveStage(null);
        setProgress('');
        onBusyChange(false);
      }
      locked.current = false;
    }
  }

  async function send(stage: EvidenceStage, files: EvidenceUpload[]) {
    const retry: EvidenceUpload[] = [];
    const issues: string[] = [];
    for (const [index, file] of files.entries()) {
      if (!isCurrent()) return;
      setProgress(`Đang tải ${index + 1}/${files.length}…`);
      try {
        await uploadJobEvidence(bookingId, stage, file);
        await load();
      } catch (cause) {
        retry.push(file);
        issues.push(`${file.asset.fileName || `Tệp ${index + 1}`}: ${cause instanceof Error ? cause.message : 'Chưa tải được.'}`);
      }
    }
    if (!isCurrent()) return;
    setFailed(current => ({ ...current, [stage]: retry }));
    if (issues.length) {
      await load();
      throw new Error(issues.join('\n'));
    }
  }

  function choose(stage: EvidenceStage, camera: boolean) {
    return run(stage, async () => {
      if (camera) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) throw new Error('Cần cho phép camera để chụp ảnh. Bạn cũng có thể chọn tệp từ thư viện.');
      }
      const selection = camera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images', 'videos'], allowsMultipleSelection: true, videoExportPreset: ImagePicker.VideoExportPreset.Passthrough,
          });
      if (selection.canceled || !isCurrent()) return;
      const files = selection.assets.map((asset, index) => ({
        asset,
        key: `evidence-${Date.now()}-${index}-${Math.random().toString(36).slice(2)}`,
      }));
      await send(stage, [...(failed[stage] ?? []), ...files]);
    });
  }

  function remove(item: JobEvidence) {
    return run(item.stage, async () => {
      setProgress('Đang xóa…');
      await operationRequest('booking', `${evidencePath(bookingId)}/${item.id}`, 'DELETE');
      if (!isCurrent()) return;
      setItems(current => current.filter(row => row.id !== item.id));
      await load();
    });
  }

  return (
    <View style={s.card}>
      <View style={s.heading}>
        <IconSymbol name="image" size={22} color="#008C5C" />
        <Text style={s.title}>Minh chứng & nghiệm thu</Text>
      </View>
      <Text style={s.note}>Chọn một hoặc nhiều ảnh, video dưới 10 MB mỗi tệp. Cần ít nhất một tệp ở mỗi mục Trước và Sau để nghiệm thu.</Text>
      {!loaded && !loadError && <ActivityIndicator color="#008C5C" />}
      {!!loadError && <Text accessibilityRole="alert" style={s.error}>{loadError}</Text>}
      {stages.map(stage => {
        const files = items.filter(item => item.stage === stage);
        const canAdd = editable && (stage === 'BEFORE' || status === 'IN_PROGRESS');
        const queued = failed[stage] ?? [];
        return (
          <View key={stage} style={s.group}>
            <View style={s.groupHeader}>
              <Text style={s.groupTitle}>{stageTitle[stage]}</Text>
              <Text style={s.count}>{files.length} tệp</Text>
            </View>
            {canAdd && (
              <View style={s.actions}>
                <Pressable accessibilityRole="button" disabled={!!activeStage} onPress={() => void choose(stage, false)} style={[s.primary, activeStage && s.disabled]}>
                  <Text style={s.white}>Thêm ảnh hoặc video</Text>
                </Pressable>
                <Pressable accessibilityRole="button" disabled={!!activeStage} onPress={() => void choose(stage, true)} style={[s.secondary, activeStage && s.disabled]}>
                  <Text style={s.link}>Chụp ảnh</Text>
                </Pressable>
              </View>
            )}
            {activeStage === stage && <Text accessibilityLiveRegion="polite" style={s.note}>{progress || 'Đang chọn tệp…'}</Text>}
            <View style={s.gallery}>
              {files.map((item, index) => (
                <View key={item.id} style={s.tile}>
                  <EvidencePhoto bookingId={bookingId} evidenceId={item.id} thumbnail={item.thumbnailUrl}
                    caption={`${stageTitle[stage]} · ${index + 1}`} video={item.mimeType.startsWith('video/')} compact />
                  {editable && (
                    <Pressable accessibilityRole="button" accessibilityLabel={`Xóa tệp ${index + 1} · ${stageTitle[stage]}`}
                      disabled={!!activeStage} onPress={() => void remove(item)} style={[s.remove, activeStage && s.disabled]}>
                      <Text style={s.error}>Xóa</Text>
                    </Pressable>
                  )}
                </View>
              ))}
            </View>
            {!!errors[stage] && <Text accessibilityRole="alert" style={s.error}>{errors[stage]}</Text>}
            {canAdd && queued.length > 0 && (
              <View style={s.actions}>
                <Pressable accessibilityRole="button" disabled={!!activeStage} onPress={() => void run(stage, () => send(stage, queued))} style={s.secondary}>
                  <Text style={s.link}>Tải lại {queued.length} tệp</Text>
                </Pressable>
                <Pressable accessibilityRole="button" disabled={!!activeStage} style={s.remove} onPress={() => {
                  setFailed(current => ({ ...current, [stage]: [] }));
                  setErrors(current => ({ ...current, [stage]: '' }));
                }}>
                  <Text style={s.note}>Bỏ tệp tải lỗi</Text>
                </Pressable>
              </View>
            )}
          </View>
        );
      })}
      {loaded && editable && <Text style={ready ? s.link : s.note}>{ready ? 'Đã đủ minh chứng để nghiệm thu.' : 'Chưa đủ minh chứng ở cả hai mục.'}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: '#fff', padding: 18, borderRadius: 18, borderWidth: 1, borderColor: '#DCE9E0', gap: 12, marginBottom: 16 },
  heading: { flexDirection: 'row', gap: 9, alignItems: 'center' },
  title: { fontSize: 16, fontWeight: '800', color: '#173B2F', flex: 1 },
  note: { fontSize: 12, lineHeight: 19, color: '#526B5A' },
  group: { gap: 9, padding: 12, borderRadius: 14, backgroundColor: '#F6FAF7', borderWidth: 1, borderColor: '#E5EEE8' },
  groupHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  groupTitle: { fontSize: 13, fontWeight: '700', color: '#345A42' },
  count: { fontSize: 11, color: '#008C5C' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  primary: { minHeight: 44, backgroundColor: '#008C5C', borderRadius: 10, padding: 11, alignItems: 'center', justifyContent: 'center' },
  white: { fontSize: 12, fontWeight: '700', color: '#fff' },
  secondary: { minHeight: 44, padding: 11, justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: '#D9E9DE', backgroundColor: '#fff' },
  link: { fontSize: 12, fontWeight: '700', color: '#008052' },
  disabled: { opacity: 0.5 },
  gallery: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { width: '46%', backgroundColor: '#fff', borderRadius: 10 },
  remove: { minHeight: 38, padding: 8, justifyContent: 'center', alignItems: 'center' },
  error: { fontSize: 12, lineHeight: 18, color: '#B91C1C' },
});
