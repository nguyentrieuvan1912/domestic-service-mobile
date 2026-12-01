import { catalogGet, TransientCatalogError } from './catalog';
import type { CatalogDetail, CatalogPage } from './catalog-types';
import type { Promotion } from '../types/service';
import { retryBookingRead } from '../utils/booking-read';

type BookingCatalog = { details: CatalogDetail[]; promotions: Promotion[] };
const CATALOG_CACHE_MS = 60_000;
let cachedCatalog: { data: BookingCatalog; expiresAt: number } | undefined;
let pendingCatalog: Promise<BookingCatalog> | undefined;

export function getCachedBookingCatalog() {
  return cachedCatalog && Date.now() < cachedCatalog.expiresAt ? cachedCatalog.data : undefined;
}

export function getBookingCatalog(refresh = false) {
  if (pendingCatalog) return pendingCatalog;
  const cached = refresh ? undefined : getCachedBookingCatalog();
  if (cached) return Promise.resolve(cached);

  // Home and booking share this public read even if one screen unmounts.
  const controller = new AbortController();
  pendingCatalog = loadBookingCatalog(controller.signal).then(data => {
    cachedCatalog = { data, expiresAt: Date.now() + CATALOG_CACHE_MS };
    return data;
  }).finally(() => {
    controller.abort();
    pendingCatalog = undefined;
  });
  return pendingCatalog;
}

function readBookingCatalog<T>(path: string, signal: AbortSignal) {
  return retryBookingRead(() => catalogGet<T>(path, signal), signal,
    error => error instanceof TransientCatalogError);
}

export async function loadCatalogServices(signal: AbortSignal) {
  const first = await readBookingCatalog<CatalogPage>('/services?size=100', signal);
  const services = [...first.items];
  for (let page = 1; page < first.totalPages; page++) {
    services.push(...(await readBookingCatalog<CatalogPage>('/services?size=100&page=' + page, signal)).items);
  }
  return services;
}

async function loadBookingCatalog(signal: AbortSignal): Promise<BookingCatalog> {
  const [services, promotions] = await Promise.all([
    loadCatalogServices(signal),
    readBookingCatalog<Promotion[]>('/promotions', signal),
  ]);
  const details: CatalogDetail[] = [];
  // Avoid filling the native HTTP queue with every service at once.
  for (let offset = 0; offset < services.length; offset += 4) {
    if (signal.aborted) throw new Error('Đã hủy tải dịch vụ.');
    details.push(...await Promise.all(services.slice(offset, offset + 4)
      .map(service => readBookingCatalog<CatalogDetail>('/services/' + service.id, signal))));
  }
  return { details, promotions };
}
