import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import type { ImagePickerAsset } from 'expo-image-picker';
import { operationRequest } from './operations';

export type EvidenceStage = 'BEFORE' | 'AFTER';
export type JobEvidence = {
  id: number;
  stage: EvidenceStage;
  thumbnailUrl: string;
  mimeType: string;
  createdAt: string;
};

export type EvidenceUpload = { asset: ImagePickerAsset; key: string };

export function evidencePath(bookingId: string | number) {
  return `/bookings/${bookingId}/evidence`;
}

export async function uploadJobEvidence(bookingId: string, stage: EvidenceStage, { asset, key }: EvidenceUpload) {
  const video = asset.type === 'video' || asset.mimeType?.startsWith('video/');
  const kind = video ? 'video' : 'image';
  const name = asset.fileName || (video ? 'video.mp4' : 'photo.jpg');
  const mime = asset.mimeType?.startsWith(kind + '/') ? asset.mimeType : video ? 'video/mp4' : 'image/jpeg';
  const file = Platform.OS === 'web'
    ? asset.file ?? await fetch(asset.uri).then(response => response.blob())
    : new File(asset.uri);
  const size = file?.size;
  if (!file || !size) throw new Error('Chưa đọc được tệp.');
  if (size >= 10_000_000) throw new Error('Mỗi tệp phải dưới 10 MB.');

  const body = new FormData();
  body.append('stage', stage);
  body.append('requestKey', key);
  let temporaryFile: File | undefined;
  try {
    if (file instanceof File) {
      if (file.type?.startsWith(kind + '/')) {
        body.append('file', file);
      } else {
        // The picker can return a URI without an extension. Give its copy a detectable media type.
        temporaryFile = new File(Paths.cache, `${key}-${Date.now()}-${video ? 'video.mp4' : 'photo.jpg'}`);
        await file.copy(temporaryFile);
        body.append('file', temporaryFile);
      }
    } else {
      body.append('file', file.type.startsWith(kind + '/') ? file : file.slice(0, size, mime), name);
    }
    const result = await operationRequest<{ id: number; saved: boolean }>('booking', evidencePath(bookingId), 'POST', body);
    if (!result?.saved || !Number.isSafeInteger(result.id)) throw new Error('Máy chủ chưa xác nhận lưu tệp.');
  } finally {
    try {
      if (temporaryFile?.exists) temporaryFile.delete();
    } catch {
      // The operating system can clear this cache file if cleanup fails.
    }
  }
}
