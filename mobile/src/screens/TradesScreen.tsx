import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParams } from '../navigation';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Listing, TradeItem, formatPrice, loadListings, timeAgo } from '../api';
import { useAuth } from '../auth';
import { signals } from '../events';
import { categoryColor, colors } from '../theme';

const PAGE = 20;

export default function TradesScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParams>>();
  const { user, signIn } = useAuth();
  const [mine, setMine] = useState(false);
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [more, setMore] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Bumped on every reset; a page that was requested before a reset is dropped.
  const epoch = useRef(0);
  const paging = useRef(false);

  const load = useCallback(async (reset: boolean, from: number) => {
    if (!reset && paging.current) return;
    const mineOnly = mine && user ? user.userId : undefined;
    const run = reset ? ++epoch.current : epoch.current;
    if (!reset) paging.current = true;
    try {
      const page = await loadListings(reset ? 0 : from, PAGE, mineOnly);
      if (run !== epoch.current) return;
      setMore(page.length === PAGE);
      setListings((prev) => {
        if (reset) return page;
        const seen = new Set(prev.map((l) => l.id));
        return [...prev, ...page.filter((l) => !seen.has(l.id))];
      });
      setError(null);
    } catch {
      if (run === epoch.current) setError("Couldn't load trades. Pull down to try again.");
    } finally {
      if (!reset) paging.current = false;
    }
  }, [mine, user]);

  useEffect(() => {
    setLoading(true);
    load(true, 0).finally(() => setLoading(false));
  }, [load]);

  // Back from posting a trade: show mine, freshly loaded.
  useFocusEffect(
    useCallback(() => {
      if (!signals.tradePosted) return;
      signals.tradePosted = false;
      if (mine) load(true, 0);
      else setMine(true);
    }, [mine, load]),
  );

  // Signed out while looking at "Mine": fall back to everything.
  useEffect(() => {
    if (!user && mine) setMine(false);
  }, [user, mine]);

  const newTrade = async () => {
    if (!user) {
      const problem = await signIn();
      if (problem) setError(problem);
      return;
    }
    navigation.navigate('NewTrade');
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <Text style={styles.title}>Trades</Text>
        <Pressable onPress={newTrade} accessibilityRole="button" style={({ pressed }) => [styles.newBtn, pressed && { opacity: 0.7 }]}>
          <Text style={styles.newBtnText}>New trade</Text>
        </Pressable>
      </View>
      {user ? (
        <View style={styles.chips}>
          {[
            { label: 'All trades', on: !mine, set: false },
            { label: 'Mine', on: mine, set: true },
          ].map((c) => (
            <Pressable key={c.label} onPress={() => setMine(c.set)} accessibilityRole="button" accessibilityState={{ selected: c.on }} style={[styles.chip, c.on && styles.chipOn]}>
              <Text style={[styles.chipText, c.on && styles.chipTextOn]}>{c.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {error ? <Text style={styles.notice}>{error}</Text> : null}
      {loading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 48 }} />
      ) : (
        <FlatList
          data={listings}
          keyExtractor={(l) => String(l.id)}
          contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={colors.accent}
              onRefresh={async () => {
                setRefreshing(true);
                await load(true, 0);
                setRefreshing(false);
              }}
            />
          }
          onEndReachedThreshold={0.6}
          onEndReached={() => more && listings.length > 0 && load(false, listings.length)}
          renderItem={({ item }) => <TradeCard listing={item} />}
          ListEmptyComponent={<Text style={styles.empty}>{error ? '' : mine ? "You have no active trades. Tap New trade to post one." : 'No active trades right now.'}</Text>}
          ListFooterComponent={more && listings.length ? <ActivityIndicator color={colors.text3} style={{ marginVertical: 16 }} /> : undefined}
        />
      )}
    </View>
  );
}

function TradeCard({ listing }: { listing: Listing }) {
  const user = listing.user ?? {};
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParams>>();
  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}
      onPress={() => navigation.navigate('Trade', { listing })}
      accessibilityRole="button"
      accessibilityLabel={`Trade by ${user.username ?? 'a trader'}`}
    >
      <View style={styles.who}>
        {user.avatar_url ? <Image source={{ uri: user.avatar_url }} style={styles.avatar} /> : <View style={styles.avatar} />}
        <View style={{ flex: 1 }}>
          <Text style={styles.user} numberOfLines={1}>{user.username ?? 'Trader'}</Text>
          <Text style={styles.when}>{timeAgo(listing.created_at)}</Text>
        </View>
      </View>
      <Side label="Offering" items={listing.offering_items} tint={colors.brand} />
      <Side label="Looking for" items={listing.seeking_items} tint={colors.gold} />
      {listing.description ? <Text style={styles.desc} numberOfLines={2}>{listing.description}</Text> : null}
    </Pressable>
  );
}

function Side({ label, items, tint }: { label: string; items: TradeItem[]; tint: string }) {
  const shown = (items ?? []).slice(0, 7);
  const extra = (items?.length ?? 0) - shown.length;
  return (
    <View style={{ gap: 6 }}>
      <Text style={[styles.side, { color: tint }]}>{label}</Text>
      {shown.length === 0 ? (
        <Text style={styles.open}>Open to offers</Text>
      ) : (
        <View style={styles.items}>
          {shown.map((it, i) =>
            it.type === 'robux' ? (
              <View key={i} style={styles.robux}>
                <Text style={styles.robuxText}>R$ {formatPrice(it.amount ?? it.robux_amount ?? 0)}</Text>
              </View>
            ) : (
              <View key={i} style={[styles.thumb, { backgroundColor: categoryColor[it.category ?? ''] ?? colors.cardHi }]}>
                {it.item_image ? (
                  <Image source={{ uri: it.item_image }} style={{ width: 34, height: 34 }} contentFit="contain" />
                ) : (
                  <Text style={styles.thumbText} numberOfLines={2}>{it.item_name}</Text>
                )}
              </View>
            ),
          )}
          {extra > 0 ? (
            <View style={[styles.thumb, { backgroundColor: colors.cardHi }]}>
              <Text style={styles.more}>+{extra}</Text>
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  title: { color: colors.text, fontSize: 32, fontWeight: '800', letterSpacing: -0.6 },
  newBtn: { height: 38, paddingHorizontal: 14, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  newBtnText: { color: '#04121f', fontSize: 14, fontWeight: '700' },
  chips: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 10 },
  chip: { height: 34, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { color: colors.text2, fontSize: 14, fontWeight: '600' },
  chipTextOn: { color: '#000' },
  notice: { color: colors.text3, fontSize: 12, paddingHorizontal: 16, paddingTop: 6 },
  empty: { color: colors.text3, fontSize: 14, textAlign: 'center', marginTop: 48 },
  card: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 12 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.cardHi },
  user: { color: colors.text, fontSize: 16, fontWeight: '700' },
  when: { color: colors.text3, fontSize: 12 },
  side: { fontSize: 12, fontWeight: '700' },
  items: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  thumb: { width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  thumbText: { color: '#fff', fontSize: 9, fontWeight: '700', textAlign: 'center', padding: 2 },
  more: { color: colors.text2, fontSize: 12, fontWeight: '700' },
  robux: { height: 44, borderRadius: 10, paddingHorizontal: 12, justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.cardHi },
  robuxText: { color: colors.text, fontSize: 14, fontWeight: '800' },
  open: { color: colors.text2, fontSize: 14, fontStyle: 'italic' },
  desc: { color: colors.text2, fontSize: 14, lineHeight: 20 },
});
