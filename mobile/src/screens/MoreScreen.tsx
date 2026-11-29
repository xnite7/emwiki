import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAuth } from '../auth';
import type { RootStackParams } from '../navigation';
import { SITE, colors } from '../theme';

const LINKS = [
  { label: 'Forum', path: '/forum' },
  { label: 'Gallery', path: '/gallery' },
  { label: 'Player directory', path: '/profile' },
  { label: 'What the value symbols mean', path: '/value-tiers' },
  { label: 'Burrito game', path: '/burrito' },
  { label: 'Privacy policy', path: '/privacy-policy' },
  { label: 'Terms of service', path: '/terms-of-service' },
];

export default function MoreScreen() {
  const insets = useSafeAreaInsets();
  const { user, push, unread, signIn, signOut } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParams>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 40 }}>
      <Text style={styles.title}>More</Text>
      <View style={styles.group}>
        {user ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open your profile"
              onPress={() => navigation.navigate('Profile', { userId: user.userId, username: user.username })}
              style={({ pressed }) => [styles.row, { gap: 12, justifyContent: 'flex-start', paddingVertical: 12 }, pressed && { backgroundColor: colors.cardHi }]}
            >
              {user.avatarUrl ? <Image source={{ uri: user.avatarUrl }} style={styles.avatar} /> : <View style={styles.avatar} />}
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={1}>{user.displayName || user.username}</Text>
                <Text style={styles.sub} numberOfLines={1}>@{user.username}</Text>
              </View>
              <Text style={styles.sub}>Profile ›</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => navigation.navigate('Inbox', undefined)} style={({ pressed }) => [styles.row, styles.rowBorder, pressed && { backgroundColor: colors.cardHi }]}>
              <Text style={styles.rowText}>Inbox</Text>
              <Text style={[styles.sub, unread > 0 && { color: colors.accent, fontWeight: '700' }]}>{unread > 0 ? `${unread} new  ›` : '›'}</Text>
            </Pressable>
            <View style={[styles.row, styles.rowBorder]}>
              <Text style={styles.rowText}>Notifications</Text>
              <Text style={styles.sub}>
                {push === 'on' ? 'On' : push === 'denied' ? 'Off — turn on in Settings' : push === 'unavailable' ? 'Not available on this build' : '…'}
              </Text>
            </View>
            <Pressable accessibilityRole="button" onPress={signOut} style={({ pressed }) => [styles.row, styles.rowBorder, pressed && { backgroundColor: colors.cardHi }]}>
              <Text style={[styles.rowText, { color: colors.danger }]}>Sign out</Text>
            </Pressable>
          </>
        ) : (
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={async () => {
              setBusy(true);
              setError(await signIn());
              setBusy(false);
            }}
            style={({ pressed }) => [styles.row, (pressed || busy) && { backgroundColor: colors.cardHi }]}
          >
            <Text style={[styles.rowText, { fontWeight: '700' }]}>{busy ? 'Signing in…' : 'Sign in with Roblox'}</Text>
            <Text style={styles.chev}>›</Text>
          </Pressable>
        )}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.group}>
        {LINKS.map((l, i) => (
          <Pressable
            key={l.path}
            accessibilityRole="link"
            onPress={() => Linking.openURL(`${SITE}${l.path}`)}
            style={({ pressed }) => [styles.row, i > 0 && styles.rowBorder, pressed && { backgroundColor: colors.cardHi }]}
          >
            <Text style={styles.rowText}>{l.label}</Text>
            <Text style={styles.chev}>›</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.foot}>EM Wiki {Constants.expoConfig?.version ?? ''} · made by xnite</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  title: { color: colors.text, fontSize: 32, fontWeight: '800', letterSpacing: -0.6, paddingHorizontal: 16 },
  group: { marginHorizontal: 16, marginVertical: 10, backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  row: { minHeight: 52, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowText: { color: colors.text, fontSize: 16 },
  chev: { color: colors.text3, fontSize: 22 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.cardHi },
  name: { color: colors.text, fontSize: 16, fontWeight: '700' },
  sub: { color: colors.text3, fontSize: 14 },
  error: { color: colors.danger, fontSize: 14, textAlign: 'center', marginTop: -6, marginBottom: 8, paddingHorizontal: 16 },
  foot: { color: colors.text3, fontSize: 12, textAlign: 'center' },
});
