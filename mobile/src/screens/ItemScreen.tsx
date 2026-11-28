import { useState } from 'react';
import { ScrollView, Share, StyleSheet, Text, View, useWindowDimensions, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Path } from 'react-native-svg';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { PricePoint, formatPrice } from '../api';
import { ItemArt } from '../components/ItemTile';
import { SITE, categoryColor, colors } from '../theme';
import { useAuth } from '../auth';
import type { RootStackParams } from '../navigation';

export default function ItemScreen({ route }: NativeStackScreenProps<RootStackParams, 'Item'>) {
  const { item } = route.params;
  const { user, wishlist, wishlistLoaded, toggleWishlist, refreshWishlist, signIn } = useAuth();
  const [note, setNote] = useState<string | null>(null);
  const wished = wishlist.includes(item.name);
  const { width } = useWindowDimensions();
  const tint = categoryColor[item.category] ?? colors.cardHi;
  const history = (item.priceHistory ?? []).filter((p) => Number.isFinite(Number(p.price)));
  const flags = [
    item.retired && 'Retired',
    item.premium && 'Premium',
    !item.tradable && 'Untradable',
    item.unstable && 'Unstable value',
    item.new && 'New',
  ].filter(Boolean) as string[];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingBottom: 40 }}>
      <View style={[styles.hero, { backgroundColor: tint }]}>
        <ItemArt item={item} size={Math.min(width * 0.55, 240)} />
      </View>
      <View style={styles.body}>
        <Text style={styles.name}>{item.name}</Text>
        {item.alias ? <Text style={styles.alias}>Also known as {item.alias}</Text> : null}

        <View style={styles.stats}>
          <Stat label="Value" value={formatPrice(item.price)} danger={item.unstable} />
          <Stat label="Demand" value={item.demand > 0 ? `${item.demand} / 5` : 'Not rated'} />
          <Stat label="Likes" value={String(item.flikes ?? 0)} />
        </View>

        {flags.length ? (
          <View style={styles.flags}>
            {flags.map((f) => (
              <View key={f} style={styles.flag}>
                <Text style={styles.flagText}>{f}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {item.from ? <Row label="From" value={plain(item.from)} /> : null}
        {item.price_code_rarity ? <Row label="Price in game" value={plain(item.price_code_rarity)} /> : null}
        {item.credits ? <Row label="Made by" value={item.credits} /> : null}

        {history.length > 1 ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Value history</Text>
            <Chart points={history} width={width - 16 * 2 - 16 * 2} />
          </View>
        ) : null}

        {item.lore ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Lore</Text>
            <Text style={styles.lore}>{item.lore}</Text>
          </View>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: wished }}
          style={({ pressed }) => [styles.wish, wished && styles.wishOn, pressed && { opacity: 0.8 }]}
          onPress={async () => {
            setNote(null);
            if (!user) {
              const error = await signIn();
              if (error) setNote(error);
              return;
            }
            // The list must be read before it can be changed, or a save would wipe it.
            if (!wishlistLoaded && !(await refreshWishlist())) {
              setNote("Couldn't load your wishlist. Check your connection and try again.");
              return;
            }
            if (!(await toggleWishlist(item.name))) setNote("Couldn't save that. Check your connection and try again.");
          }}
        >
          <Ionicons name={wished ? 'star' : 'star-outline'} size={20} color={wished ? '#1a1400' : colors.text} />
          <Text style={[styles.wishText, wished && { color: '#1a1400' }]}>
            {!user ? 'Sign in to add to wishlist' : wished ? 'On your wishlist' : 'Add to wishlist'}
          </Text>
        </Pressable>
        {note ? <Text style={styles.note}>{note}</Text> : null}

        <Pressable
          style={({ pressed }) => [styles.share, pressed && { opacity: 0.8 }]}
          onPress={() => Share.share({ message: `${item.name} is worth ${formatPrice(item.price)} on EM Wiki ${SITE}/catalog?item=${encodeURIComponent(item.name)}` })}
        >
          <Text style={styles.shareText}>Share item</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

/** The site stores a few fields with HTML line breaks. */
const plain = (v: string) => v.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '');

function Stat({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, danger && { color: colors.danger }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

function Chart({ points, width }: { points: PricePoint[]; width: number }) {
  const h = 120;
  const pad = 8;
  const ys = points.map((p) => Number(p.price));
  const xs = points.map((p) => p.timestamp);
  const [minY, maxY] = [Math.min(...ys), Math.max(...ys)];
  const [minX, maxX] = [Math.min(...xs), Math.max(...xs)];
  const x = (t: number) => pad + ((t - minX) / (maxX - minX || 1)) * (width - pad * 2);
  const y = (v: number) => h - pad - ((v - minY) / (maxY - minY || 1)) * (h - pad * 2);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.timestamp).toFixed(1)},${y(Number(p.price)).toFixed(1)}`).join(' ');
  const first = new Date(minX).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  const last = new Date(maxX).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  return (
    <View>
      <Svg width={width} height={h}>
        <Path d={d} stroke={colors.accent} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p) => (
          <Circle key={p.timestamp} cx={x(p.timestamp)} cy={y(Number(p.price))} r={3.5} fill={colors.accent} />
        ))}
      </Svg>
      <View style={styles.axis}>
        <Text style={styles.axisText}>{first} · {formatPrice(ys[0])}</Text>
        <Text style={styles.axisText}>{last} · {formatPrice(ys[ys.length - 1])}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  hero: { height: 280, alignItems: 'center', justifyContent: 'center' },
  body: { padding: 16, gap: 12 },
  name: { color: colors.text, fontSize: 28, fontWeight: '800', letterSpacing: -0.4 },
  alias: { color: colors.text3, fontSize: 14, marginTop: -8 },
  stats: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border, paddingVertical: 12, paddingHorizontal: 8, alignItems: 'center' },
  statValue: { color: colors.text, fontSize: 20, fontWeight: '800' },
  statLabel: { color: colors.text3, fontSize: 12, marginTop: 2 },
  flags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  flag: { backgroundColor: colors.cardHi, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  flagText: { color: colors.text2, fontSize: 12, fontWeight: '700' },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, paddingVertical: 10 },
  rowLabel: { color: colors.text3, fontSize: 14 },
  rowValue: { color: colors.text, fontSize: 14, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  card: { backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 10 },
  cardTitle: { color: colors.text2, fontSize: 14, fontWeight: '700' },
  lore: { color: colors.text, fontSize: 16, lineHeight: 23 },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
  axisText: { color: colors.text3, fontSize: 12 },
  wish: { height: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  wishOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  wishText: { color: colors.text, fontSize: 16, fontWeight: '700' },
  note: { color: colors.danger, fontSize: 14, textAlign: 'center' },
  share: { height: 48, borderRadius: 12, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  shareText: { color: '#04121f', fontSize: 16, fontWeight: '700' },
});
