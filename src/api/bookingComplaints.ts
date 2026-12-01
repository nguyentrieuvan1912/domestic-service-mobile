import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import type { ImagePickerAsset } from 'expo-image-picker';
import { operationRequest } from './operations';

const MB = 1024 * 1024;
export const MAX_COMPLAINT_ATTACHMENTS = 3;
export type ComplaintAttachment = { type: 'image' | 'video'; url: string };
export type ComplaintDraftFile = { asset: ImagePickerAsset; type: ComplaintAttachment['type']; size: number };

export function complaintDraftFile(asset: ImagePickerAsset): ComplaintDraftFile {
  const video = asset.type === 'video' || asset.mimeType?.startsWith('video/');
  if (!video && asset.type !== 'image' && !asset.mimeType?.startsWith('image/')) {
    throw new Error('Chỉ hỗ trợ ảnh và video.');
  }
  const size = asset.fileSize ?? asset.file?.size ?? (Platform.OS === 'web' ? 0 : new File(asset.uri).size);
  if (!size) throw new Error('Chưa đọc được tệp. Vui lòng chọn lại.');
  if (size > (video ? 20 : 10) * MB) throw new Error(video ? 'Video tối đa 20 MB.' : 'Ảnh tối đa 10 MB.');
  if (video && (asset.duration ?? 0) > 120000) throw new Error('Video tối đa 2 phút.');
  return { asset, type: video ? 'video' : 'image', size };
}

export function checkComplaintFiles(files: ComplaintDraftFile[]) {
  if (files.length > MAX_COMPLAINT_ATTACHMENTS || files.reduce((sum, file) => sum + file.size, 0) > 30 * MB) {
    throw new Error('Tối đa 3 tệp và tổng dung lượng không quá 30 MB.');
  }
}

export async function sendBookingComplaint(
  bookingId: string,
  complaint: { reason: string; staffId: string; requestKey: string },
  files: ComplaintDraftFile[],
  signal: AbortSignal,
) {
  let body: unknown = { ...complaint, staffId: complaint.staffId || null };
  if (files.length) {
    const form = new FormData();
    form.append('reason', complaint.reason);
    form.append('requestKey', complaint.requestKey);
    if (complaint.staffId) form.append('staffId', complaint.staffId);
    for (const { asset, type } of files) {
      const name = asset.fileName || (type === 'video' ? 'video.mp4' : 'photo.jpg');
      const mimeType = asset.mimeType?.startsWith(type + '/') ? asset.mimeType : type === 'video' ? 'video/mp4' : 'image/jpeg';
      if (Platform.OS === 'web') {
        const file = asset.file ?? await fetch(asset.uri, { signal }).then(response => response.blob());
        if (!file) throw new Error('Chưa đọc được tệp. Vui lòng chọn lại.');
        form.append('files', file.type.startsWith(type + '/') ? file : file.slice(0, file.size, mimeType), name);
      } else {
        form.append('files', { uri: asset.uri, name, type: mimeType } as unknown as Blob);
      }
    }
    body = form;
  }
  const saved = await operationRequest<{ id: number; status: string }>(
    'booking', `/bookings/${bookingId}/incidents`, 'POST', body, signal,
  );
  if (!Number.isSafeInteger(saved?.id) || saved.id <= 0 || saved.status !== 'OPEN') {
    throw new Error('Máy chủ chưa xác nhận khiếu nại đã lưu.');
  }
}
