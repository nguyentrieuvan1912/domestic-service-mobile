import { Platform } from 'react-native';

// EXPO_PUBLIC_* values are public. Use the host LAN address on a real phone.
export const API_BASE_URL = ((Platform.OS === 'web' ? process.env.EXPO_PUBLIC_WEB_API_BASE_URL : '')
  || process.env.EXPO_PUBLIC_API_BASE_URL || (Platform.OS === 'web' ? 'http://localhost:8080' : '')).replace(/\/$/, '');
export const catalogMoney = (value: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(value);
export const catalogUnit = (unit: string) => ({ PACKAGE: 'gói', HOUR: 'giờ', SESSION: 'buổi', ITEM: 'đơn vị' }[unit] || unit);

export class TransientCatalogError extends Error {}

export async function catalogGet<T>(path: string, signal: AbortSignal): Promise<T> {
  if (!API_BASE_URL) throw new Error('Kết nối dịch vụ chưa được thiết lập. Vui lòng liên hệ hỗ trợ.');
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal.aborted) cancel();
  else signal.addEventListener('abort', cancel, { once: true });
  const timeout = setTimeout(cancel, 15000);
  try {
    let response: Response;
    try {
      response = await fetch(`${API_BASE_URL}/api/v1/catalog${path}`, { signal: controller.signal });
    } catch (error) {
      if (signal.aborted) throw error;
      // Native fetch can reject with Error (including a Java exception), not only TypeError.
      throw new TransientCatalogError('Chưa kết nối được hệ thống dịch vụ. Vui lòng thử lại sau.');
    }
    if (!response.ok) {
      if (response.status === 404) throw new Error('Không tìm thấy dịch vụ hoặc dịch vụ đã ngừng hoạt động.');
      if (response.status === 400) throw new Error('Thông tin tìm kiếm hoặc ID dịch vụ không hợp lệ.');
      if ([502, 503, 504].includes(response.status)) {
        throw new TransientCatalogError('Chưa tải được dịch vụ. Vui lòng thử lại sau.');
      }
      throw new Error('Chưa tải được dịch vụ. Vui lòng thử lại sau.');
    }
    return await response.json() as T;
  } catch (error) {
    if (controller.signal.aborted && !signal.aborted) {
      throw new TransientCatalogError('Tải dịch vụ quá lâu. Vui lòng thử lại.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
  }
}
