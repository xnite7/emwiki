import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Scammer, loadScammers } from '../api';
import { colors } from '../theme';

export default function ScammersScreen() {
  const insets = useSafeAreaInsets();
  const [list, setList] = useState<Scammer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setList(await loadScammers());
      setError(null);
    } catch {
      setError("Couldn't load the list. Pull down to try again.");
    }
  }, []);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((s) => [s.robloxDisplay, s.robloxUser, s.discordDisplay, s.user_id].some((v) => (v ?? '').toLowerCase().includes(q)));
  }, [list, query]);

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
      <Text style={styles.title}>Scammers</Text>
      <Text style={styles.sub}>Check a name before you trade.</Text>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search by Roblox or Discord name"
        placeholderTextColor={colors.text3}
        style={styles.search}
        autoCorrect={false}
        autoCapitalize="none"
        clearButtonMode="while-editing"
      />
      {error ? <Text style={styles.notice}>{error}</Text> : null}
      {loading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 48 }} />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(s, i) => `${s.user_id}-${i}`}
          contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 32 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={colors.accent}
              onRefresh={async () => {
                setRefreshing(true);
                await load();
                setRefreshing(false);
              }}
            />
          }
          renderItem={({ item: s }) => (
            <View style={styles.card}>
              {s.avatar ? <Image source={{ uri: s.avatar }} style={styles.avatar} /> : <View style={styles.avatar} />}
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.name}>{s.robloxDisplay || s.robloxUser}</Text>
                <Text style={styles.handle}>@{s.robloxUser}{s.discordDisplay ? `  ·  Discord: ${s.discordDisplay}` : ''}</Text>
                {s.itemsScammed ? <Text style={styles.detail}><Text style={styles.label}>Took: </Text>{s.itemsScammed}</Text> : null}
                {s.victims ? <Text style={styles.detail}><Text style={styles.label}>From: </Text>{s.victims}</Text> : null}
              </View>
            </View>
          )}
          ListEmptyComponent={<Text style={styles.empty}>{error ? '' : query ? 'No one by that name is on the list.' : 'The list is empty.'}</Text>}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  title: { color: colors.text, fontSize: 32, fontWeight: '800', letterSpacing: -0.6, paddingHorizontal: 16 },
  sub: { color: colors.text3, fontSize: 14, paddingHorizontal: 16, marginTop: 2 },
  search: { marginHorizontal: 16, marginTop: 10, height: 44, borderRadius: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14, paddingVertical: 0, fontSize: 16, minHeight: 44 },
  notice: { color: colors.text3, fontSize: 12, paddingHorizontal: 16, paddingTop: 6 },
  empty: { color: colors.text3, fontSize: 14, textAlign: 'center', marginTop: 48 },
  card: { flexDirection: 'row', gap: 12, backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14 },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.cardHi },
  name: { color: colors.text, fontSize: 16, fontWeight: '700' },
  handle: { color: colors.text3, fontSize: 12 },
  detail: { color: colors.text2, fontSize: 14, lineHeight: 20 },
  label: { color: colors.text3 },
});
