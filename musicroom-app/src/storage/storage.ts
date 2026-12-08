import AsyncStorage from '@react-native-async-storage/async-storage';
import { tokenStore } from './tokenStore';
import { DEFAULT_BASE_URL } from './defaultBaseUrl';

const KEY_ACCESS = 'mr_access';
const KEY_REFRESH = 'mr_refresh';
const KEY_BASE_URL = 'mr_base_url';

export type Tokens = { access_token: string; refresh_token: string };

export async function getTokens(): Promise<Tokens | null> {
  const [access, refresh] = await Promise.all([
    tokenStore.get(KEY_ACCESS),
    tokenStore.get(KEY_REFRESH),
  ]);
  if (!access || !refresh) return null;
  return { access_token: access, refresh_token: refresh };
}

export async function setTokens(t: Tokens) {
  await Promise.all([
    tokenStore.set(KEY_ACCESS, t.access_token),
    tokenStore.set(KEY_REFRESH, t.refresh_token),
  ]);
}

export async function clearTokens() {
  await Promise.all([
    tokenStore.remove(KEY_ACCESS),
    tokenStore.remove(KEY_REFRESH),
  ]);
}

// A URL typed on the Login/Profile screen is an override of the default the
// app was started with (EXPO_PUBLIC_API_URL from start-cf-tunnel.sh). Expo Go
// keeps AsyncStorage across sessions, so we also remember that default and drop
// the override once the app is started with a different one.
const KEY_BASE_URL_DEFAULT = 'mr_base_url_default';

export async function getBaseUrl(): Promise<string> {
  const [[, saved], [, savedAgainst]] = await AsyncStorage.multiGet([
    KEY_BASE_URL,
    KEY_BASE_URL_DEFAULT,
  ]);
  if (saved && savedAgainst === DEFAULT_BASE_URL) return saved;
  return DEFAULT_BASE_URL;
}

export async function setBaseUrl(url: string) {
  await AsyncStorage.multiSet([
    [KEY_BASE_URL, url],
    [KEY_BASE_URL_DEFAULT, DEFAULT_BASE_URL],
  ]);
}
