import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Item, formatPrice, loadItems, refreshItems } from '../api';
import { useAuth } from '../auth';
import { ItemTile } from '../components/ItemTile';
import { colors } from '../theme';
import type { RootStackParams } from '../navigation';

export default function WishlistScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParams>>();
  const { ready, user, wishlist, wishlistLoaded, signIn, refreshWishlist } = useAuth();
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [catalogFailed, setCatalogFailed] = useState(false);

  useEffect(() => {
    loadItems(setItems)
      .then((r) => setItems(r.items))
      .catch(() => setCatalogFailed(true));
  }, []);

  const reload = useCallback(async () => {
    const [, fresh] = await Promise.all([refreshWishlist(), refreshItems().catch(() => null)]);
    // Keep the saved catalog if the refresh failed.
    if (fresh) {
      setItems(fresh);
      setCatalogFailed(false);
    } else if (!items.length) {
      setCatalogFailed(true);
    }
  }, [refreshWishlist, items.length]);

  const loadProblem = !wishlistLoaded
    ? "Couldn't load your wishlist. Pull down to try again."
    : catalogFailed && !items.length
      ? "Couldn't load the catalog. Pull down to try again."
      : null;

  // Pick up changes made on the website.
  useFocusEffect(
    useCallback(() => {
      if (user) refreshWishlist();
    }, [user, refreshWishlist]),
  );

  const wanted = useMemo(() => {
    const byName = new Map(items.map((i) => [i.name, i]));
    return wishlist.map((n) => byName.get(n)).filter((i): i is Item => Boolean(i));
  }, [items, wishlist]);

  const total = useMemo(() => wanted.reduce((sum, i) => sum + (/^\d+(\.\d+)?$/.test(i.price) ? Number(i.price) : 0), 0), [wanted]);

  const columns = width >= 700 ? 5 : 3;
  const gap = 10;
  const tile = Math.floor((width - 16 * 2 - gap * (columns - 1)) / columns);

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <Text style={styles.title}>Wishlist</Text>
        {user && wanted.length ? <Text style={styles.count}>{wanted.length} items · worth {formatPrice(total)}</Text> : null}
      </View>

      {!ready ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 48 }} />
      ) : !user ? (
        <View style={styles.center}>
          <Text style={styles.lead}>Sign in to see your wishlist</Text>
          <Text style={styles.body}>It's the same wishlist as on emwiki.net, and you'll get a notification when someone sends you a trade offer.</Text>
          <Pressable
            disabled={busy}
            style={({ pressed }) => [styles.button, (pressed || busy) && { opacity: 0.7 }]}
            onPress={async () => {
              setBusy(true);
              setError(await signIn());
              setBusy(false);
            }}
          >
            <Text style={styles.buttonText}>{busy ? 'Signing in…' : 'Sign in with Roblox'}</Text>
          </Pressable>
          {error ? <Text style={styles.error}>{error}</Text> : null}
        </View>
      ) : (
        <FlatList
          key={columns}
          data={wanted}
          numColumns={columns}
          keyExtractor={(i) => String(i.id)}
          columnWrapperStyle={{ gap }}
          contentContainerStyle={{ padding: 16, gap, paddingBottom: 32, flexGrow: 1 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={colors.accent}
              onRefresh={async () => {
                setRefreshing(true);
                await reload();
                setRefreshing(false);
              }}
            />
          }
          renderItem={({ item }) => <ItemTile item={item} size={tile} onPress={() => navigation.navigate('Item', { item })} />}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.lead}>{loadProblem ? 'Something went wrong' : 'Nothing on your wishlist yet'}</Text>
              <Text style={styles.body}>{loadProblem ?? 'Open any item in Browse and tap the star to add it.'}</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 16 },
  title: { color: colors.text, fontSize: 32, fontWeight: '800', letterSpacing: -0.6 },
  count: { color: colors.text3, fontSize: 14, fontWeight: '600' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, gap: 10 },
  lead: { color: colors.text, fontSize: 20, fontWeight: '700', textAlign: 'center' },
  body: { color: colors.text2, fontSize: 16, lineHeight: 23, textAlign: 'center' },
  button: { marginTop: 10, height: 50, paddingHorizontal: 24, borderRadius: 12, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
  buttonText: { color: '#000', fontSize: 16, fontWeight: '700' },
  error: { color: colors.danger, fontSize: 14, textAlign: 'center' },
});
