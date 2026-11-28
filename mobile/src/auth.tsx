import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { disablePush, enablePush, type PushResult } from './push';
import { secret } from './storage';
import { SITE } from './theme';

export type User = { userId: string; username: string; displayName: string; avatarUrl: string | null };

type AuthState = {
  ready: boolean;
  user: User | null;
  wishlist: string[];
  push: PushResult | null;
  /** Resolves with an error message to show, or null when signed in. */
  signIn: () => Promise<string | null>;
  signOut: () => Promise<void>;
  /** Resolves false if it could not be saved (the change is undone). */
  toggleWishlist: (itemName: string) => Promise<boolean>;
  refreshWishlist: () => Promise<void>;
};

const TOKEN_KEY = 'session-token';
const APP_REDIRECT = 'emwiki://auth';
const AuthContext = createContext<AuthState | null>(null);

const base64Url = (b64: string) => b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function api<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${SITE}${path}`, {
    ...init,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init?.headers ?? {}) },
  });
  if (!res.ok) throw Object.assign(new Error(`Request failed (${res.status})`), { status: res.status });
  return (await res.json()) as T;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [wishlist, setWishlist] = useState<string[]>([]);
  const [push, setPush] = useState<PushResult | null>(null);
  const tokenRef = useRef<string | null>(null);
  const wishlistRef = useRef<string[]>([]);
  wishlistRef.current = wishlist;

  const loadAccount = useCallback(async (token: string) => {
    const me = await api<User>('/api/auth/session', token);
    tokenRef.current = token;
    setUser({ userId: String(me.userId), username: me.username, displayName: me.displayName, avatarUrl: me.avatarUrl });
    const prefs = await api<{ wishlist?: unknown }>('/api/auth/user/preferences?key=wishlist', token).catch(() => ({ wishlist: [] }));
    setWishlist(Array.isArray(prefs.wishlist) ? prefs.wishlist.filter((n): n is string => typeof n === 'string') : []);
    enablePush(token).then(setPush);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const token = await secret.get(TOKEN_KEY);
        if (token) await loadAccount(token);
      } catch (e) {
        // A rejected session is signed out; a network error keeps the token for next launch.
        if ((e as { status?: number }).status === 401) await secret.remove(TOKEN_KEY).catch(() => {});
      } finally {
        setReady(true);
      }
    })();
  }, [loadAccount]);

  const signIn = useCallback(async (): Promise<string | null> => {
    if (Platform.OS === 'web') return 'Sign-in works in the phone app.';
    try {
      const bytes = await Crypto.getRandomBytesAsync(48);
      const verifier = base64Url(btoa(String.fromCharCode(...bytes)));
      const challenge = base64Url(
        await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 }),
      );
      const result = await WebBrowser.openAuthSessionAsync(`${SITE}/api/auth/oauth/authorize?app_challenge=${challenge}`, APP_REDIRECT);
      if (result.type !== 'success') return null; // closed the sheet
      const params = new URLSearchParams(result.url.split('?')[1] ?? '');
      const code = params.get('code');
      if (!code) return params.get('error') === 'cancelled' ? null : "Roblox sign-in didn't finish. Try again.";

      const res = await fetch(`${SITE}/api/auth/app/exchange`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, verifier }),
      });
      if (!res.ok) return "Sign-in expired. Try again.";
      const { token } = (await res.json()) as { token: string };
      await secret.set(TOKEN_KEY, token);
      await loadAccount(token);
      return null;
    } catch {
      return "Couldn't sign in. Check your connection and try again.";
    }
  }, [loadAccount]);

  const signOut = useCallback(async () => {
    const token = tokenRef.current;
    tokenRef.current = null;
    setUser(null);
    setWishlist([]);
    setPush(null);
    await secret.remove(TOKEN_KEY).catch(() => {});
    if (token) {
      await disablePush(token);
      fetch(`${SITE}/api/auth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
    }
  }, []);

  const refreshWishlist = useCallback(async () => {
    const token = tokenRef.current;
    if (!token) return;
    const prefs = await api<{ wishlist?: unknown }>('/api/auth/user/preferences?key=wishlist', token);
    setWishlist(Array.isArray(prefs.wishlist) ? prefs.wishlist.filter((n): n is string => typeof n === 'string') : []);
  }, []);

  const toggleWishlist = useCallback(async (itemName: string) => {
    const token = tokenRef.current;
    if (!token) return false;
    const before = wishlistRef.current;
    const next = before.includes(itemName) ? before.filter((n) => n !== itemName) : [...before, itemName];
    setWishlist(next);
    try {
      await api('/api/auth/user/preferences', token, { method: 'POST', body: JSON.stringify({ wishlist: next }) });
      return true;
    } catch {
      setWishlist(before);
      return false;
    }
  }, []);

  const value = useMemo(
    () => ({ ready, user, wishlist, push, signIn, signOut, toggleWishlist, refreshWishlist }),
    [ready, user, wishlist, push, signIn, signOut, toggleWishlist, refreshWishlist],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
