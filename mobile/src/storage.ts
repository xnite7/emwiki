import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

// The session token goes in the device keychain. The web build (the preview at
// emwiki.net/app-preview) has no keychain, so it uses regular storage, and if
// you are already signed in on the site it borrows that session.
const web = Platform.OS === 'web';

const siteSession = (key: string): string | null => {
  if (key !== 'session-token') return null;
  try {
    return (globalThis as { localStorage?: { getItem(k: string): string | null } }).localStorage?.getItem('auth_token') ?? null;
  } catch {
    return null; // storage blocked (private mode)
  }
};

export const secret = {
  get: async (key: string) => (web ? (await AsyncStorage.getItem(key)) ?? siteSession(key) : SecureStore.getItemAsync(key)),
  set: (key: string, value: string) => (web ? AsyncStorage.setItem(key, value) : SecureStore.setItemAsync(key, value)),
  remove: (key: string) => (web ? AsyncStorage.removeItem(key) : SecureStore.deleteItemAsync(key)),
};
