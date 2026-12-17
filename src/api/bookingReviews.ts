import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { ImagePickerAsset } from 'expo-image-picker';
import { operationRequest } from './operations';

const MB = 1024 * 1024;
const MAX_IMAGE_EDGE = 2560;
export const MAX_REVIEW_IMAGES = 4;
export type ReviewDraftImage = { asset: ImagePickerAsset; size: number };

export function reviewDraftImage(asset: ImagePickerAsset): ReviewDraftImage {
  if (asset.type && asset.type !== 'image' && !asset.mimeType?.startsWith('image/')) {
    throw new Error('Đánh giá chỉ hỗ trợ tệp ảnh.');
  }
  const size = asset.fileSize ?? asset.file?.size ?? (Platform.OS === 'web' ? 0 : new File(asset.uri).size);
  if (!size) throw new Error('Chưa đọc được ảnh. Vui lòng chọn lại.');
  if (size > 15 * MB) throw new Error('Ảnh quá lớn, vui lòng chọn ảnh nhẹ hơn.');
  return { asset, size };
}

async function convertReviewImage(asset: ImagePickerAsset) {
  try {
    const context = ImageManipulator.manipulate(asset.uri);
    if (Math.max(asset.width, asset.height) > MAX_IMAGE_EDGE) {
      context.resize(asset.width >= asset.height ? { width: MAX_IMAGE_EDGE } : { height: MAX_IMAGE_EDGE });
    }
    const image = await context.renderAsync();
    return await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
  } catch {
    throw new Error('Không xử lý được ảnh đã chọn. Vui lòng chọn ảnh khác.');
  }
}

export async function sendBookingReview(
  bookingId: string,
  review: { staffId: string; rating: number; comment: string; tags: string[] },
  files: ReviewDraftImage[],
  signal?: AbortSignal,
) {
  if (files.length > MAX_REVIEW_IMAGES) {
    throw new Error(`Tối đa ${MAX_REVIEW_IMAGES} ảnh cho mỗi đánh giá.`);
  }
  const temporaryFiles: File[] = [];
  try {
    let body: unknown = review;
    if (files.length > 0) {
      const form = new FormData();
      form.append('staffId', review.staffId);
      form.append('rating', String(review.rating));
      form.append('comment', review.comment);
      form.append('tagsJson', JSON.stringify(review.tags));
      let totalBytes = 0;
      for (const [index, { asset }] of files.entries()) {
        if (signal?.aborted) throw new Error('Đã hủy gửi đánh giá.');
        const converted = await convertReviewImage(asset);
        let file: File | Blob;
        if (Platform.OS === 'web') {
          file = await fetch(converted.uri, { signal }).then(response => {
            if (!response.ok) throw new Error('Chưa đọc được ảnh. Vui lòng chọn lại.');
            return response.blob();
          });
        } else {
          const source = new File(converted.uri);
          temporaryFiles.push(source);
          file = source;
        }
        if (signal?.aborted) throw new Error('Đã hủy gửi đánh giá.');
        if (!file.size) throw new Error('Chưa đọc được ảnh. Vui lòng chọn lại.');
        if (file.size > 10 * MB) throw new Error('Mỗi ảnh đánh giá tối đa 10 MB.');
        totalBytes += file.size;
        if (totalBytes > 30 * MB) throw new Error('Tổng dung lượng ảnh không quá 30 MB.');
        if (file instanceof File) {
          form.append('files', file);
        } else {
          form.append('files', file.type === 'image/jpeg' ? file : file.slice(0, file.size, 'image/jpeg'), `review-${index + 1}.jpg`);
        }
      }
      body = form;
    }
    return await operationRequest<{ id: number }>('booking', `/bookings/${bookingId}/reviews`, 'POST', body, signal);
  } finally {
    for (const file of temporaryFiles) {
      try {
        if (file.exists) file.delete();
      } catch {
        // Ignore cleanup failure for cache files.
      }
    }
  }
}
