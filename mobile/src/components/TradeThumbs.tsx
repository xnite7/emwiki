import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { TradeItem, formatPrice } from '../api';
import { categoryColor, colors } from '../theme';

// One square per trade item. Items without a picture (titles) show their name.
export function TradeThumb({ item, size = 44 }: { item: TradeItem; size?: number }) {
  if (item.type === 'robux') {
    return (
      <View style={[styles.robux, { height: size }]}>
        <Text style={styles.robuxText}>R$ {formatPrice(item.amount ?? item.robux_amount ?? 0)}</Text>
      </View>
    );
  }
  const art = Math.round(size * 0.76);
  const tint = categoryColor[item.category ?? ''];
  return (
    <View
      accessible
      accessibilityLabel={item.item_name ?? 'Item'}
      style={[styles.thumb, { width: size, height: size, backgroundColor: tint ?? colors.cardHi }]}
    >
      {item.item_image ? (
        <Image source={{ uri: item.item_image }} style={{ width: art, height: art }} contentFit="contain" />
      ) : (
        <Text style={[styles.name, !tint && { color: colors.text }]} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7}>{item.item_name ?? 'Item'}</Text>
      )}
    </View>
  );
}

// A wrapped row of thumbs, capped at `max` with a "+N" square for the rest.
export function TradeThumbs({ items, max = 6, size = 44 }: { items?: TradeItem[]; max?: number; size?: number }) {
  const list = items ?? [];
  const shown = list.slice(0, max);
  const extra = list.length - shown.length;
  return (
    <View style={styles.row}>
      {shown.map((it, i) => (
        <TradeThumb key={i} item={it} size={size} />
      ))}
      {extra > 0 ? (
        <View style={[styles.thumb, { width: size, height: size, backgroundColor: colors.cardHi }]}>
          <Text style={styles.more}>+{extra}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  thumb: { borderRadius: 10, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  name: { color: '#04121f', fontSize: 10, fontWeight: '800', textAlign: 'center', paddingHorizontal: 2 },
  more: { color: colors.text2, fontSize: 13, fontWeight: '700' },
  robux: { borderRadius: 10, paddingHorizontal: 12, justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.cardHi },
  robuxText: { color: colors.text, fontSize: 14, fontWeight: '800' },
});
