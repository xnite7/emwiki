import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { Item, TradeItem, formatPrice, loadItems } from '../api';
import { categoryColor, colors } from '../theme';

export const MAX_PICK = 12;
export const MAX_ROBUX = 1_000_000; // same ceiling the site enforces

export type Picked = { items: Item[]; robux: string };
export const emptyPick: Picked = { items: [], robux: '' };

/** What the trade API expects for a picked set of items + Robux. */
export function toTradeItems(pick: Picked): TradeItem[] {
  const amount = parseInt(pick.robux, 10) || 0;
  return [
    ...pick.items.map((i) => ({ type: 'game-item', item_name: i.name, item_image: i.img ?? undefined, category: i.category })),
    ...(amount > 0 ? [{ type: 'robux', amount }] : []),
  ];
}

/** True when every entry is something the picker can show (catalog items and Robux). */
export const canEditInApp = (items: TradeItem[] | null | undefined) => (items ?? []).every((i) => i.type === 'game-item' || i.type === 'robux');

/** Turn a saved trade side back into a picker value, matching catalog items by name. */
export function fromTradeItems(items: TradeItem[] | null | undefined, catalog: Item[]): Picked {
  const out: Item[] = [];
  let robux = 0;
  for (const it of items ?? []) {
    if (it.type === 'robux') {
      robux += Number(it.amount ?? it.robux_amount ?? 0) || 0;
      continue;
    }
    const found = catalog.find((c) => c.name === it.item_name && (!it.category || c.category === it.category)) ?? catalog.find((c) => c.name === it.item_name);
    if (found && !out.some((o) => o.id === found.id)) out.push(found);
  }
  return { items: out.slice(0, MAX_PICK), robux: robux > 0 ? String(Math.min(robux, MAX_ROBUX)) : '' };
}

/** Same automatic title the site gives a trade. */
export function tradeTitle(offering: TradeItem[], seeking: TradeItem[]): string {
  const side = (list: TradeItem[]) => {
    const first = list[0];
    const text = first.type === 'robux' ? `${first.amount} R$` : first.item_name ?? 'Item';
    return list.length > 1 ? `${text} + ${list.length - 1} more` : text;
  };
  return seeking.length > 0 ? `Trading ${side(offering)} for ${side(seeking)}` : `Trading ${side(offering)}`;
}

export const pickCount = (pick: Picked) => pick.items.length + ((parseInt(pick.robux, 10) || 0) > 0 ? 1 : 0);

/** Search the catalog to add items, plus an optional Robux amount. */
export function ItemPicker({ value, onChange, robuxLabel = 'Robux (optional)' }: { value: Picked; onChange: (next: Picked) => void; robuxLabel?: string }) {
  const [catalog, setCatalog] = useState<Item[]>([]);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    loadItems(setCatalog)
      .then((r) => setCatalog(r.items))
      .catch(() => setFailed(true));
  }, []);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const chosen = new Set(value.items.map((p) => p.id));
    return catalog.filter((i) => !i.removed && i.tradable && !chosen.has(i.id) && i.name.toLowerCase().includes(q)).slice(0, 8);
  }, [catalog, query, value.items]);

  const full = value.items.length >= MAX_PICK;

  return (
    <View style={{ gap: 10 }}>
      {value.items.length ? (
        <View style={styles.items}>
          {value.items.map((i) => (
            <Pressable
              key={i.id}
              onPress={() => onChange({ ...value, items: value.items.filter((x) => x.id !== i.id) })}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${i.name}`}
              style={[styles.thumb, { backgroundColor: categoryColor[i.category] ?? colors.cardHi }]}
            >
              {i.img ? <Image source={{ uri: i.img }} style={{ width: 36, height: 36 }} contentFit="contain" /> : <Text style={styles.thumbText} numberOfLines={2}>{i.name}</Text>}
              <View style={styles.remove}><Text style={styles.removeText}>×</Text></View>
            </Pressable>
          ))}
        </View>
      ) : null}
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder={full ? `Up to ${MAX_PICK} items` : 'Search an item to add'}
        editable={!full}
        placeholderTextColor={colors.text3}
        style={styles.input}
        autoCorrect={false}
      />
      {failed && !catalog.length ? <Text style={styles.error}>Couldn't load the catalog. Check your connection.</Text> : null}
      {query.trim() && catalog.length && !matches.length ? <Text style={styles.hint}>No tradable item by that name.</Text> : null}
      {matches.map((i) => (
        <Pressable
          key={i.id}
          onPress={() => {
            onChange({ ...value, items: [...value.items, i] });
            setQuery('');
          }}
          style={({ pressed }) => [styles.match, pressed && { backgroundColor: colors.cardHi }]}
        >
          <View style={[styles.matchArt, { backgroundColor: categoryColor[i.category] ?? colors.cardHi }]}>
            {i.img ? <Image source={{ uri: i.img }} style={{ width: 26, height: 26 }} contentFit="contain" /> : null}
          </View>
          <Text style={styles.matchName} numberOfLines={1}>{i.name}</Text>
          <Text style={styles.matchPrice}>{formatPrice(i.price)}</Text>
        </Pressable>
      ))}
      <TextInput
        value={value.robux}
        onChangeText={(t) => {
          // Show exactly what will be sent: digits only, capped.
          const n = parseInt(t.replace(/\D/g, ''), 10);
          onChange({ ...value, robux: Number.isFinite(n) && n > 0 ? String(Math.min(MAX_ROBUX, n)) : '' });
        }}
        placeholder={robuxLabel}
        placeholderTextColor={colors.text3}
        keyboardType="number-pad"
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  items: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  thumb: { width: 52, height: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  thumbText: { color: '#fff', fontSize: 9, fontWeight: '700', textAlign: 'center', padding: 2 },
  remove: { position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: 10, backgroundColor: '#000', borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  removeText: { color: colors.text, fontSize: 13, fontWeight: '800', lineHeight: 15 },
  input: { minHeight: 44, borderRadius: 12, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 12, paddingVertical: 0, fontSize: 16 },
  match: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, paddingHorizontal: 4, borderRadius: 10 },
  matchArt: { width: 34, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  matchName: { color: colors.text, fontSize: 14, flex: 1 },
  matchPrice: { color: colors.text3, fontSize: 12, fontWeight: '700' },
  error: { color: colors.danger, fontSize: 14 },
  hint: { color: colors.text3, fontSize: 14 },
});
