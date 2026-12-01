import type { LocationGeocodedAddress } from 'expo-location';
import { administrativeSearchKey } from '@/api/administrative-units';
import { hcmWardAtLocation } from './hcm-ward-at-location';

export class AddressLocationError extends Error {}

function streetAddress(address: LocationGeocodedAddress) {
  const street = address.street?.trim();
  const number = address.streetNumber?.trim();
  const firstLine = address.formattedAddress?.split(',')[0]?.trim() || '';
  // Android sometimes puts the complete house number and street only in the formatted line.
  const numberedStreet = /^\d+[a-zđ]?(?:[/.\-]\d+[a-zđ]?)*\s+\p{L}/iu;
  const streetKey = administrativeSearchKey(street || '');
  if (number && street) {
    return streetKey.startsWith(administrativeSearchKey(number) + ' ') ? street : `${number} ${street}`;
  }
  if (numberedStreet.test(firstLine) && (!street || administrativeSearchKey(firstLine).endsWith(' ' + streetKey))) {
    return firstLine;
  }
  if (street) return street;
  const name = address.name?.trim() || '';
  return numberedStreet.test(name) ? name : '';
}

async function within<T>(task: Promise<T>, milliseconds: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([task, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new AddressLocationError('Chưa xác định được vị trí. Bạn thử lại ở nơi thoáng hơn hoặc nhập địa chỉ nhé.')), milliseconds);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

export async function currentAddressLocation() {
  // Load native location only when requested, including on older installed builds.
  const Location: typeof import('expo-location') = require('expo-location');
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) throw new AddressLocationError('Bạn chưa cho phép truy cập vị trí. Bạn có thể cấp quyền trong cài đặt hoặc nhập địa chỉ bên dưới.');
  if (!await Location.hasServicesEnabledAsync()) throw new AddressLocationError('Vui lòng bật vị trí/GPS trên điện thoại rồi thử lại.');
  if (permission.android?.accuracy === 'coarse') {
    throw new AddressLocationError('Bạn hãy bật Vị trí chính xác cho CleanMaster trong cài đặt hoặc nhập địa chỉ bên dưới.');
  }
  const position = await within(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest, timeInterval: 0 }), 20000);
  const { latitude, longitude, accuracy } = position.coords;
  if (accuracy == null || accuracy > 100) {
    throw new AddressLocationError('Tín hiệu GPS chưa đủ chính xác. Bạn thử lại ở nơi thoáng hơn hoặc nhập địa chỉ bên dưới.');
  }
  const ward = hcmWardAtLocation(latitude, longitude, accuracy);
  let addresses: LocationGeocodedAddress[] = [];
  try {
    addresses = await within(Location.reverseGeocodeAsync({ latitude, longitude }), 10000);
  } catch { /* Coordinates are available even when the address provider cannot resolve them. */ }
  const address = addresses[0];
  const region = administrativeSearchKey(address?.region || '');
  const country = address?.isoCountryCode;
  if (!ward && ((country && country !== 'VN') || (region && !/ho chi minh|binh duong|ba ria.*vung tau/.test(region)))) {
    throw new AddressLocationError('Vị trí hiện tại nằm ngoài khu vực TP. Hồ Chí Minh đang hỗ trợ. Bạn có thể nhập địa chỉ phục vụ bên dưới.');
  }
  return { latitude, longitude, ward, street: addresses.map(streetAddress).find(Boolean) ?? '' };
}
