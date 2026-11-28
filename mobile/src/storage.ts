import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

// The session token goes in the device keychain. The web build (used only for
// previews) has no keychain, so it falls back to regular storage.
const web = Platform.OS === 'web';

export const secret = {
  get: (key: string) => (web ? AsyncStorage.getItem(key) : SecureStore.getItemAsync(key)),
  set: (key: string, value: string) => (web ? AsyncStorage.setItem(key, value) : SecureStore.setItemAsync(key, value)),
  remove: (key: string) => (web ? AsyncStorage.removeItem(key) : SecureStore.deleteItemAsync(key)),
};
