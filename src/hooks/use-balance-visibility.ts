import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const STORAGE_KEY = 'cleanmaster_balance_hidden_v1';

let cachedHidden: boolean | null = null;
let hydratePromise: Promise<boolean> | null = null;
const listeners = new Set<(hidden: boolean) => void>();

function notify(hidden: boolean) {
  listeners.forEach((listener) => listener(hidden));
}

async function readStored(): Promise<boolean> {
  try {
    const raw =
      Platform.OS === 'web'
        ? typeof localStorage !== 'undefined'
          ? localStorage.getItem(STORAGE_KEY)
          : null
        : await SecureStore.getItemAsync(STORAGE_KEY);
    return raw === '1' || raw === 'true';
  } catch {
    return false;
  }
}

async function writeStored(hidden: boolean): Promise<void> {
  const value = hidden ? '1' : '0';
  try {
    if (Platform.OS === 'web') {
      if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, value);
    } else {
      await SecureStore.setItemAsync(STORAGE_KEY, value);
    }
  } catch {
    // Ignore storage errors so toggle still works in memory
  }
}

function hydrate(): Promise<boolean> {
  if (cachedHidden !== null) return Promise.resolve(cachedHidden);
  if (!hydratePromise) {
    hydratePromise = readStored().then((stored) => {
      if (cachedHidden === null) {
        cachedHidden = stored;
        notify(stored);
      }
      return cachedHidden;
    });
  }
  return hydratePromise;
}

void hydrate();

export function formatCompactBalance(amount: number, millionSuffix = 'tr', millionDecimals = 2): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (Math.abs(safe) >= 1_000_000) {
    return `${(safe / 1_000_000).toFixed(millionDecimals)}${millionSuffix}`;
  }
  return `${Math.round(safe).toLocaleString('vi-VN')}đ`;
}

export function useBalanceVisibility() {
  const [hidden, setHiddenState] = useState<boolean>(() => cachedHidden ?? false);
  const [hydrated, setHydrated] = useState<boolean>(() => cachedHidden !== null);

  useEffect(() => {
    let active = true;
    const listener = (next: boolean) => {
      if (!active) return;
      setHiddenState(next);
      setHydrated(true);
    };
    listeners.add(listener);
    if (cachedHidden !== null) {
      setHiddenState(cachedHidden);
      setHydrated(true);
    } else {
      void hydrate().then((stored) => {
        if (!active) return;
        setHiddenState(stored);
        setHydrated(true);
      });
    }
    return () => {
      active = false;
      listeners.delete(listener);
    };
  }, []);

  const setBalanceHidden = useCallback((next: boolean) => {
    cachedHidden = next;
    setHiddenState(next);
    setHydrated(true);
    notify(next);
    void writeStored(next);
  }, []);

  const toggleBalanceHidden = useCallback(() => {
    const next = !(cachedHidden ?? hidden);
    setBalanceHidden(next);
  }, [hidden, setBalanceHidden]);

  return {
    /** True while hidden by user, or briefly while reading persisted preference so a hidden balance never flashes on launch. */
    balanceHidden: hydrated ? hidden : true,
    hydrated,
    setBalanceHidden,
    toggleBalanceHidden,
  };
}
