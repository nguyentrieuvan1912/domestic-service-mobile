import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getBookingCatalog, getCachedBookingCatalog } from '@/api/booking-catalog';
import { catalogDetailView, catalogTemplate } from '@/api/catalog-view';
import type { CatalogDetail } from '@/api/catalog-types';
import type { Promotion } from '@/types/service';
export function useBookingCatalog(refreshRevision = 0) {
  const [attempt, setAttempt] = useState(0);
  const previousRequest = useRef({ attempt, refreshRevision });
  const [state, setState] = useState<{ details: CatalogDetail[]; promotions: Promotion[]; loading: boolean; error: string }>(() => {
    const cached = getCachedBookingCatalog();
    return { details: cached?.details ?? [], promotions: cached?.promotions ?? [], loading: !cached, error: '' };
  });
  useEffect(() => {
    const refresh = previousRequest.current.attempt !== attempt ||
      previousRequest.current.refreshRevision !== refreshRevision;
    previousRequest.current = { attempt, refreshRevision };
    const cached = refresh ? undefined : getCachedBookingCatalog();
    if (cached) {
      setState({ ...cached, loading: false, error: '' });
      return;
    }

    let active = true;
    setState(previous => ({ ...previous, loading: true, error: '' }));
    void getBookingCatalog(refresh).then(
      data => { if (active) setState({ ...data, loading: false, error: '' }); },
      error => { if (active) setState(previous => ({ ...previous, loading: false, error: error instanceof Error ? error.message : 'Chưa tải được dịch vụ.' })); },
    );
    return () => { active = false; };
  }, [attempt, refreshRevision]);
  // Keep derived references stable across parent refreshes so package/extras
  // calculations can keep their memoized results.
  const views = useMemo(() => {
    const details=state.details.map(catalogDetailView);
    return { services: details.map(v => v.service), packages: details.flatMap(v => v.packages), addOns: details.flatMap(v => v.addOns) };
  }, [state.details]);
  const resolveId=useCallback((id?: string) => state.details.find(d => String(d.service.id) === id || catalogTemplate(d.service)?.id === id)?.service.id.toString(), [state.details]);
  const retry=useCallback(() => setAttempt(x => x + 1), []);
  return { ...state, ...views, resolveId, retry };
}
