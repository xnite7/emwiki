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
  /** False until the wishlist has been read from the server at least once. */
  wishlistLoaded: boolean;
  push: PushResult | null;
  /** Resolves with an error message to show, or null when signed in. */
  signIn: () => Promise<string | null>;
  signOut: () => Promise<void>;
  /** Resolves false if it could not be saved (the list goes back to what the server has). */
  toggleWishlist: (itemName: string) => Promise<boolean>;
  /** Resolves false if the wishlist could not be read. */
  refreshWishlist: () => Promise<boolean>;
  /** Unread notifications + messages, for badges. */
  unread: number;
  refreshUnread: () => Promise<void>;
  /** Signed-in request to the site API. Throws (with `.status` and the server's message) on failure. */
  request: <T>(path: string, init?: RequestInit) => Promise<T>;
};

const TOKEN_KEY = 'session-token';
const APP_REDIRECT = 'emwiki://auth';
const AuthContext = createContext<AuthState | null>(null);

const base64Url = (b64: string) => b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((n): n is string => typeof n === 'string') : []);

async function api<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${SITE}${path}`, {
    ...init,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw Object.assign(new Error(body?.error || `Request failed (${res.status})`), { status: res.status });
  }
  return (await res.json()) as T;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [wishlist, setWishlistState] = useState<string[]>([]);
  const [wishlistLoaded, setWishlistLoaded] = useState(false);
  const [push, setPush] = useState<PushResult | null>(null);
  const [unread, setUnread] = useState(0);

  const tokenRef = useRef<string | null>(null);
  // Bumped on every sign-in and sign-out. Anything async captures it first and
  // drops its result if the account changed while it was waiting.
  const generation = useRef(0);
  const wishlistRef = useRef<string[]>([]); // what the screen shows
  const savedRef = useRef<string[]>([]); // what the server is known to have
  const loadedRef = useRef(false);
  const pendingSave = useRef<string[] | null>(null);
  const saving = useRef<Promise<boolean> | null>(null);
  const pendingPush = useRef<Promise<unknown> | null>(null);
  const unreadSeq = useRef(0);

  const setWishlist = useCallback((list: string[]) => {
    wishlistRef.current = list;
    setWishlistState(list);
  }, []);

  const readWishlist = useCallback(
    async (token: string, gen: number): Promise<boolean> => {
      try {
        const prefs = await api<{ wishlist?: unknown }>('/api/auth/user/preferences?key=wishlist', token);
        if (gen !== generation.current) return false;
        // Don't clobber an edit that is still being saved.
        if (saving.current) return true;
        const list = strings(prefs.wishlist);
        savedRef.current = list;
        loadedRef.current = true;
        setWishlistLoaded(true);
        setWishlist(list);
        return true;
      } catch {
        return false;
      }
    },
    [setWishlist],
  );

  const request = useCallback(<T,>(path: string, init?: RequestInit): Promise<T> => {
    const token = tokenRef.current;
    if (!token) return Promise.reject(Object.assign(new Error('Sign in first'), { status: 401 }));
    return api<T>(path, token, init);
  }, []);

  const refreshUnread = useCallback(async () => {
    const token = tokenRef.current;
    if (!token) return;
    const gen = generation.current;
    const seq = ++unreadSeq.current; // only the newest refresh may set the badge
    const count = (path: string) =>
      api<{ unread_count?: number }>(path, token)
        .then((r) => Number(r.unread_count) || 0)
        .catch(() => 0);
    const counts = await Promise.all([
      count('/api/trades/notifications/unread-count'),
      count('/api/trades/messages/unread'),
      count('/api/notifications/unread-count'),
    ]);
    if (gen === generation.current && seq === unreadSeq.current) setUnread(counts.reduce((a, b) => a + b, 0));
  }, []);

  const loadAccount = useCallback(
    async (token: string) => {
      const gen = ++generation.current;
      const me = await api<User>('/api/auth/session', token);
      if (gen !== generation.current) return;
      tokenRef.current = token;
      setUser({ userId: String(me.userId), username: me.username, displayName: me.displayName, avatarUrl: me.avatarUrl });
      // A failed read leaves the wishlist "not loaded" (and read-only) rather than empty.
      await readWishlist(token, gen);
      if (gen !== generation.current) return;
      refreshUnread();
      const registering = enablePush(token).then((result) => {
        if (gen === generation.current) setPush(result);
      });
      pendingPush.current = registering;
    },
    [readWishlist, refreshUnread],
  );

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
    if (Platform.OS === 'web') return 'This is the web preview. Sign in on emwiki.net first, then reload this page.';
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
      if (!res.ok) return 'Sign-in expired. Try again.';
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
    const registering = pendingPush.current;
    generation.current++;
    tokenRef.current = null;
    pendingPush.current = null;
    pendingSave.current = null;
    savedRef.current = [];
    loadedRef.current = false;
    setUser(null);
    setWishlist([]);
    setWishlistLoaded(false);
    setPush(null);
    setUnread(0);
    await secret.remove(TOKEN_KEY).catch(() => {});
    if (token) {
      // Let an in-flight registration land first, so there is something to remove.
      await registering?.catch(() => {});
      await disablePush(token);
      fetch(`${SITE}/api/auth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
    }
  }, [setWishlist]);

  const refreshWishlist = useCallback(async () => {
    const token = tokenRef.current;
    if (!token) return false;
    return readWishlist(token, generation.current);
  }, [readWishlist]);

  // One save at a time, always sending the newest list, so the server can never
  // end up with an older list than the screen shows.
  const flush = useCallback(
    async (token: string, gen: number): Promise<boolean> => {
      try {
        while (pendingSave.current) {
          const target = pendingSave.current;
          pendingSave.current = null;
          try {
            await api('/api/auth/user/preferences', token, { method: 'POST', body: JSON.stringify({ wishlist: target }) });
          } catch {
            if (gen !== generation.current) return false;
            // Unsaved edits are dropped: show what the server actually has.
            pendingSave.current = null;
            setWishlist(savedRef.current);
            return false;
          }
          if (gen !== generation.current) return false;
          savedRef.current = target;
        }
        return true;
      } finally {
        saving.current = null;
      }
    },
    [setWishlist],
  );

  const toggleWishlist = useCallback(
    (itemName: string): Promise<boolean> => {
      const token = tokenRef.current;
      // Never write a list we have not successfully read first.
      if (!token || !loadedRef.current) return Promise.resolve(false);
      const before = wishlistRef.current;
      const next = before.includes(itemName) ? before.filter((n) => n !== itemName) : [...before, itemName];
      setWishlist(next);
      pendingSave.current = next;
      if (!saving.current) saving.current = flush(token, generation.current);
      return saving.current;
    },
    [flush, setWishlist],
  );

  const value = useMemo(
    () => ({ ready, user, wishlist, wishlistLoaded, push, unread, signIn, signOut, toggleWishlist, refreshWishlist, refreshUnread, request }),
    [ready, user, wishlist, wishlistLoaded, push, unread, signIn, signOut, toggleWishlist, refreshWishlist, refreshUnread, request],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
