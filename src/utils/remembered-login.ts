import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { UserRole } from '@/types/user';

const legacySessionKey = 'cleanmaster_identity_session';
const rememberedSessionKey = 'cleanmaster_remembered_session_v1';
const savedLoginsKey = 'cleanmaster_saved_logins_v1';
const storageOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

type RememberedSession = { accessToken: string; expiresAt: string };
export type LoginRole = Extract<UserRole, 'CUSTOMER' | 'STAFF'>;
type SavedLogin = { userId: number; identifier: string; password: string };
export type SavedLogins = { lastRole?: LoginRole; accounts: Partial<Record<LoginRole, SavedLogin>> };

export const supportsRememberedLogin = Platform.OS === 'android' || Platform.OS === 'ios';

let pendingWrite = Promise.resolve();
let pendingLoginWrite = Promise.resolve();

export function storeRememberedSession(session: RememberedSession | null): Promise<void> {
  if (!supportsRememberedLogin) return Promise.resolve();
  const write = pendingWrite.then(() => session
    ? SecureStore.setItemAsync(rememberedSessionKey, JSON.stringify({ accessToken: session.accessToken, expiresAt: session.expiresAt }), storageOptions)
    : SecureStore.deleteItemAsync(rememberedSessionKey, storageOptions));
  pendingWrite = write.catch(() => {});
  return write;
}

export async function readRememberedSession(): Promise<RememberedSession | null> {
  if (!supportsRememberedLogin) return null;
  await pendingWrite;
  const saved = await SecureStore.getItemAsync(rememberedSessionKey, storageOptions);
  if (saved === null) return null;
  let session: Partial<RememberedSession> | null = null;
  try { session = JSON.parse(saved); } catch { /* Remove obsolete or corrupted local data. */ }
  if (typeof session?.accessToken === 'string' && session.accessToken
    && typeof session.expiresAt === 'string' && Date.parse(session.expiresAt) > Date.now()) {
    return { accessToken: session.accessToken, expiresAt: session.expiresAt };
  }
  await storeRememberedSession(null);
  return null;
}

async function loadSavedLogins(): Promise<SavedLogins> {
  const accounts: SavedLogins['accounts'] = {};
  const raw = await SecureStore.getItemAsync(savedLoginsKey, storageOptions);
  if (!raw) return { accounts };
  let saved: SavedLogins | null;
  try { saved = JSON.parse(raw); } catch { return { accounts }; }
  for (const role of ['CUSTOMER', 'STAFF'] as const) {
    const login = saved?.accounts?.[role];
    if (typeof login?.userId === 'number' && typeof login.identifier === 'string' && login.identifier.trim()
      && typeof login.password === 'string' && login.password) {
      accounts[role] = { userId: login.userId, identifier: login.identifier, password: login.password };
    }
  }
  const lastRole = saved?.lastRole;
  return { accounts, lastRole: (lastRole === 'CUSTOMER' || lastRole === 'STAFF') && accounts[lastRole] ? lastRole : undefined };
}

export async function readSavedLogins(): Promise<SavedLogins> {
  if (!supportsRememberedLogin) return { accounts: {} };
  await pendingLoginWrite;
  return loadSavedLogins();
}

function updateSavedLogins(update: (logins: SavedLogins) => void): Promise<void> {
  if (!supportsRememberedLogin) return Promise.resolve();
  const write = pendingLoginWrite.then(async () => {
    const logins = await loadSavedLogins();
    update(logins);
    if (Object.keys(logins.accounts).length) {
      await SecureStore.setItemAsync(savedLoginsKey, JSON.stringify(logins), storageOptions);
    } else {
      await SecureStore.deleteItemAsync(savedLoginsKey, storageOptions);
    }
  });
  pendingLoginWrite = write.catch(() => {});
  return write;
}

export function saveLoginDetails(role: LoginRole, login: SavedLogin | null): Promise<void> {
  return updateSavedLogins(logins => {
    if (login) {
      logins.accounts[role] = login;
      logins.lastRole = role;
    } else {
      delete logins.accounts[role];
      if (logins.lastRole === role) {
        logins.lastRole = logins.accounts.CUSTOMER ? 'CUSTOMER' : logins.accounts.STAFF ? 'STAFF' : undefined;
      }
    }
  });
}

export function updateSavedPassword(role: LoginRole, userId: number, password: string): Promise<void> {
  return updateSavedLogins(logins => {
    const login = logins.accounts[role];
    if (login?.userId === userId) login.password = password;
  });
}

const legacyLoginKeys = [
  legacySessionKey,
  'cleanmaster_remembered_login_role',
  'cleanmaster_remembered_login_CUSTOMER',
  'cleanmaster_remembered_login_STAFF',
];

export async function clearLegacyLoginStorage(): Promise<void> {
  const cleanup = legacyLoginKeys.map(async key => {
    if (Platform.OS === 'web') {
      localStorage.removeItem(key);
    } else {
      await SecureStore.deleteItemAsync(key);
    }
  });
  if (Platform.OS === 'web') {
    cleanup.push(Promise.resolve().then(() => sessionStorage.removeItem(legacySessionKey)));
  }
  await Promise.allSettled(cleanup);
}
