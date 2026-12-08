import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { ImagePickerAsset } from 'expo-image-picker';
import { operationRequest } from './operations';

const MB = 1024 * 1024;
const MAX_IMAGE_EDGE = 2560;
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
  if (video && size > 20 * MB) throw new Error('Video tối đa 20 MB.');
  if (video && (asset.duration ?? 0) > 120000) throw new Error('Video tối đa 2 phút.');
  return { asset, type: video ? 'video' : 'image', size };
}

export function checkComplaintFiles(files: ComplaintDraftFile[]) {
  const videoBytes = files.reduce((sum, file) => sum + (file.type === 'video' ? file.size : 0), 0);
  if (files.length > MAX_COMPLAINT_ATTACHMENTS || videoBytes > 30 * MB) {
    throw new Error('Tối đa 3 tệp và tổng dung lượng không quá 30 MB.');
  }
}

async function convertComplaintImage(asset: ImagePickerAsset) {
  try {
    const context = ImageManipulator.manipulate(asset.uri);
    if (Math.max(asset.width, asset.height) > MAX_IMAGE_EDGE) {
      context.resize(asset.width >= asset.height ? { width: MAX_IMAGE_EDGE } : { height: MAX_IMAGE_EDGE });
    }
    const image = await context.renderAsync();
    return await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.88 });
  } catch {
    throw new Error('Không chuyển được ảnh sang JPEG. Vui lòng chọn lại tệp ảnh mở được trên thiết bị.');
  }
}

export async function sendBookingComplaint(
  bookingId: string,
  complaint: { reason: string; staffId: string; requestKey: string },
  files: ComplaintDraftFile[],
  signal: AbortSignal,
) {
  checkComplaintFiles(files);
  const temporaryFiles: File[] = [];
  try {
    let body: unknown = { ...complaint, staffId: complaint.staffId || null };
    if (files.length) {
      const form = new FormData();
      form.append('reason', complaint.reason);
      form.append('requestKey', complaint.requestKey);
      if (complaint.staffId) form.append('staffId', complaint.staffId);
      let uploadBytes = 0;
      for (const [index, { asset, type }] of files.entries()) {
        if (signal.aborted) throw new Error('Đã hủy thao tác.');
        const image = type === 'image' ? await convertComplaintImage(asset) : undefined;
        const uri = image?.uri ?? asset.uri;
        const mimeType = image ? 'image/jpeg' : asset.mimeType?.startsWith('video/') ? asset.mimeType : 'video/mp4';
        let file: File | Blob;
        if (Platform.OS === 'web') {
          file = (image ? undefined : asset.file) ?? await fetch(uri, { signal }).then(response => {
            if (!response.ok) throw new Error('Chưa đọc được tệp. Vui lòng chọn lại.');
            return response.blob();
          });
        } else {
          const source = new File(uri);
          if (image) temporaryFiles.push(source);
          file = source;
          if (!image && !source.type?.startsWith('video/')) {
            const extension = mimeType === 'video/quicktime' ? 'mov' : mimeType === 'video/webm' ? 'webm' : 'mp4';
            const copy = new File(Paths.cache, `complaint-${Date.now()}-${index}.${extension}`);
            temporaryFiles.push(copy);
            await source.copy(copy);
            file = copy;
          }
        }
        if (signal.aborted) throw new Error('Đã hủy thao tác.');
        if (!file.size) throw new Error('Chưa đọc được tệp. Vui lòng chọn lại.');
        if (file.size > (image ? 10 : 20) * MB) throw new Error(image ? 'Ảnh sau khi chuyển đổi vẫn vượt 10 MB.' : 'Video tối đa 20 MB.');
        uploadBytes += file.size;
        if (uploadBytes > 30 * MB) throw new Error('Tổng dung lượng tệp gửi lên không quá 30 MB.');
        if (file instanceof File) {
          form.append('files', file);
        } else {
          const name = image ? `photo-${index + 1}.jpg` : asset.fileName || 'video.mp4';
          const hasMediaType = image ? file.type === 'image/jpeg' : file.type.startsWith('video/');
          form.append('files', hasMediaType ? file : file.slice(0, file.size, mimeType), name);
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
  } finally {
    for (const file of temporaryFiles) {
      try {
        if (file.exists) file.delete();
      } catch {
        // The operating system can clear the temporary file if cleanup fails.
      }
    }
  }
}
