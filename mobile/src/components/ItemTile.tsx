import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { SvgXml } from 'react-native-svg';
import { Item, formatPrice , thumbOf } from '../api';
import { categoryColor, colors } from '../theme';

export function ItemArt({ item, size }: { item: Pick<Item, 'img' | 'svg' | 'name'>; size: number }) {
  if (item.img) {
    return <Image source={{ uri: size <= 110 ? thumbOf(item.img) : item.img }} style={{ width: size, height: size }} contentFit="contain" transition={120} />;
  }
  if (item.svg && item.svg.trim().startsWith('<svg')) {
    return <SvgXml xml={item.svg} width={size} height={size * 0.6} />;
  }
  return (
    <Text style={[styles.artText, { maxWidth: size }]} numberOfLines={2} adjustsFontSizeToFit>
      {item.name}
    </Text>
  );
}

function ItemTileBase({ item, size, onPress }: { item: Item; size: number; onPress: () => void }) {
  const tint = categoryColor[item.category] ?? colors.cardHi;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${item.name}, ${formatPrice(item.price)}`}
      style={({ pressed }) => [styles.tile, { width: size, backgroundColor: tint, opacity: pressed ? 0.8 : 1 }]}
    >
      <Text style={styles.name} numberOfLines={2}>
        {item.name}
      </Text>
      <View style={styles.art}>
        <ItemArt item={item} size={size * 0.52} />
      </View>
      <View style={styles.price}>
        <Text style={[styles.priceText, item.unstable && { color: colors.danger }]}>
          {formatPrice(item.price)}
          {item.unstable ? ' !' : ''}
        </Text>
      </View>
      {item.new ? (
        <View style={styles.new}>
          <Text style={styles.newText}>NEW</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export const ItemTile = memo(ItemTileBase);

const styles = StyleSheet.create({
  tile: { aspectRatio: 1, borderRadius: 14, padding: 6, alignItems: 'center', justifyContent: 'space-between', overflow: 'hidden' },
  name: { color: '#fff', fontSize: 12, fontWeight: '700', textAlign: 'center', textShadowColor: '#000', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } },
  art: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  artText: { color: '#fff', fontWeight: '800', fontSize: 14, textAlign: 'center' },
  price: { backgroundColor: 'rgba(0,0,0,0.72)', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 2 },
  priceText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  new: { position: 'absolute', top: 6, left: 6, backgroundColor: '#ffe14d', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 },
  newText: { color: '#000', fontSize: 9, fontWeight: '900' },
});
