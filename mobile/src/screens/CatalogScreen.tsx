import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Item, loadItems, refreshItems, timeAgo } from '../api';
import { ItemTile } from '../components/ItemTile';
import { colors } from '../theme';
import type { RootStackParams } from '../navigation';

const CATEGORIES = ['all', 'gears', 'pets', 'titles', 'effects', 'deaths'] as const;
const SORTS = [
  { key: 'name', label: 'A–Z' },
  { key: 'high', label: 'Highest value' },
  { key: 'low', label: 'Lowest value' },
  { key: 'new', label: 'Newest' },
] as const;
type SortKey = (typeof SORTS)[number]['key'];

const numeric = (p: string) => (/^\d+(\.\d+)?$/.test(p) ? Number(p) : -1);

export default function CatalogScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParams>>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [items, setItems] = useState<Item[]>([]);
  const [cachedAt, setCachedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('all');
  const [sort, setSort] = useState<SortKey>('name');

  useEffect(() => {
    let alive = true;
    loadItems((fresh) => alive && (setItems(fresh), setCachedAt(null)))
      .then((r) => alive && (setItems(r.items), setCachedAt(r.cachedAt)))
      .catch(() => alive && setError("Couldn't load the catalog. Check your connection and pull down to retry."))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      setItems(await refreshItems());
      setCachedAt(null);
      setError(null);
    } catch {
      setError(items.length ? "Couldn't refresh. Showing your saved copy." : "Couldn't load the catalog. Check your connection.");
    } finally {
      setRefreshing(false);
    }
  }, [items.length]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = items.filter((i) => !i.removed);
    if (category !== 'all') list = list.filter((i) => i.category === category);
    if (q) list = list.filter((i) => i.name.toLowerCase().includes(q) || (i.alias ?? '').toLowerCase().includes(q));
    const by: Record<SortKey, (a: Item, b: Item) => number> = {
      name: (a, b) => a.name.localeCompare(b.name),
      high: (a, b) => numeric(b.price) - numeric(a.price),
      low: (a, b) => (numeric(a.price) < 0 ? 1 : numeric(b.price) < 0 ? -1 : numeric(a.price) - numeric(b.price)),
      new: (a, b) => Number(b.new) - Number(a.new) || b.id - a.id,
    };
    return [...list].sort(by[sort]);
  }, [items, query, category, sort]);

  const columns = width >= 700 ? 5 : 3;
  const gap = 10;
  const tile = Math.floor((width - 16 * 2 - gap * (columns - 1)) / columns);

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <Text style={styles.title}>Catalog</Text>
        <Text style={styles.count}>{loading ? '' : `${shown.length} items`}</Text>
      </View>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search items"
        placeholderTextColor={colors.text3}
        style={styles.search}
        autoCorrect={false}
        clearButtonMode="while-editing"
        returnKeyType="search"
      />
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {CATEGORIES.map((c) => (
            <Chip key={c} label={c === 'all' ? 'All' : c[0].toUpperCase() + c.slice(1)} on={category === c} onPress={() => setCategory(c)} />
          ))}
          <View style={styles.divider} />
          {SORTS.map((s) => (
            <Chip key={s.key} label={s.label} on={sort === s.key} onPress={() => setSort(s.key)} />
          ))}
        </ScrollView>
      </View>
      {error ? <Text style={styles.notice}>{error}</Text> : cachedAt ? <Text style={styles.notice}>Saved copy from {timeAgo(cachedAt)}</Text> : null}
      {loading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 48 }} />
      ) : (
        <FlatList
          key={columns}
          data={shown}
          numColumns={columns}
          keyExtractor={(i) => String(i.id)}
          columnWrapperStyle={{ gap }}
          contentContainerStyle={{ padding: 16, gap, paddingBottom: 32 }}
          initialNumToRender={18}
          windowSize={7}
          removeClippedSubviews
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
          renderItem={({ item }) => <ItemTile item={item} size={tile} onPress={() => navigation.navigate('Item', { item })} />}
          ListEmptyComponent={<Text style={styles.empty}>{error ? '' : 'No items match. Try a different search or category.'}</Text>}
        />
      )}
    </View>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={[styles.chip, on && styles.chipOn]}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 16 },
  title: { color: colors.text, fontSize: 32, fontWeight: '800', letterSpacing: -0.6 },
  count: { color: colors.text3, fontSize: 14, fontWeight: '600' },
  search: { marginHorizontal: 16, marginTop: 10, height: 44, borderRadius: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14, paddingVertical: 0, fontSize: 16, minHeight: 44 },
  chips: { paddingHorizontal: 16, paddingVertical: 12, gap: 8, alignItems: 'center' },
  chip: { height: 34, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { color: colors.text2, fontSize: 14, fontWeight: '600' },
  chipTextOn: { color: '#000' },
  divider: { width: 1, height: 20, backgroundColor: colors.border, marginHorizontal: 4 },
  notice: { color: colors.text3, fontSize: 12, paddingHorizontal: 16, paddingBottom: 4 },
  empty: { color: colors.text3, fontSize: 14, textAlign: 'center', marginTop: 48, paddingHorizontal: 32 },
});
