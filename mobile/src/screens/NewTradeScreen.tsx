import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { loadItems, refreshItems } from '../api';
import { useAuth } from '../auth';
import { ItemPicker, Picked, emptyPick, fromTradeItems, pickCount, toTradeItems, tradeTitle } from '../components/ItemPicker';
import { signals } from '../events';
import { colors } from '../theme';
import type { RootStackParams } from '../navigation';

export default function NewTradeScreen({ navigation, route }: NativeStackScreenProps<RootStackParams, 'NewTrade'>) {
  const { request } = useAuth();
  const editing = route.params?.listing;
  const [offering, setOffering] = useState<Picked>(emptyPick);
  const [seeking, setSeeking] = useState<Picked>(emptyPick);
  const [description, setDescription] = useState(editing?.description ?? '');
  // Editing: wait for the catalog so the saved items can be shown before anything is saved over them.
  const [ready, setReady] = useState(!editing);
  const [loadFailed, setLoadFailed] = useState(false);
  const [missing, setMissing] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!editing) return;
    let live = true;
    // Use the current item list (a cached one could be missing new items); fall back to the saved copy offline.
    refreshItems()
      .catch(() => loadItems().then((r) => r.items))
      .then((items) => {
        if (!live) return;
        const off = fromTradeItems(editing.offering_items, items);
        const seek = fromTradeItems(editing.seeking_items, items);
        const saved = [...(editing.offering_items ?? []), ...(editing.seeking_items ?? [])].filter((i) => i.type !== 'robux').length;
        setMissing(Math.max(0, saved - off.items.length - seek.items.length));
        setOffering(off);
        setSeeking(seek);
        setReady(true);
      })
      .catch(() => live && setLoadFailed(true));
    return () => {
      live = false;
    };
  }, [editing]);

  const canPost = ready && pickCount(offering) > 0 && !busy;

  const post = async () => {
    if (!canPost) return;
    setBusy(true);
    setError(null);
    try {
      const offering_items = toTradeItems(offering);
      const seeking_items = toTradeItems(seeking);
      if (editing) {
        await request(`/api/trades/listings/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({ offering_items, seeking_items, description: description.trim(), title: tradeTitle(offering_items, seeking_items) }),
        });
        signals.tradePosted = true;
        navigation.popToTop(); // the open trade page would show the old version
        return;
      }
      await request('/api/trades/listings', {
        method: 'POST',
        body: JSON.stringify({ offering_items, seeking_items, description: description.trim() || undefined }),
      });
      signals.tradePosted = true;
      navigation.goBack();
    } catch (e) {
      // Everything stays filled in so they can retry.
      setError((e as Error).message || (editing ? "Couldn't save the trade. Try again." : "Couldn't post the trade. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={88}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {ready ? (
          <>
        <View style={styles.card}>
          <Text style={[styles.label, { color: colors.brand }]}>You're offering</Text>
          <ItemPicker value={offering} onChange={setOffering} robuxLabel="Robux you'll add (optional)" />
        </View>
        <View style={styles.card}>
          <Text style={[styles.label, { color: colors.gold }]}>You're looking for</Text>
          <Text style={styles.hint}>Leave empty to be open to offers.</Text>
          <ItemPicker value={seeking} onChange={setSeeking} robuxLabel="Robux you want (optional)" />
        </View>
        <View style={styles.card}>
          <Text style={styles.label}>Note</Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="Anything traders should know (optional)"
            placeholderTextColor={colors.text3}
            style={styles.input}
            multiline
            maxLength={500}
          />
        </View>
          </>
        ) : null}
        {loadFailed ? <Text style={styles.error}>Couldn't load the item list, so this trade can't be edited right now. Go back and try again.</Text> : null}
        {missing > 0 ? <Text style={styles.error}>{missing} item{missing > 1 ? 's' : ''} from this trade couldn't be found in the item list and will be dropped if you save.</Text> : null}
        {editing && !ready && !loadFailed ? <Text style={styles.hint}>Loading your trade…</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable onPress={post} disabled={!canPost} accessibilityRole="button" style={({ pressed }) => [styles.btn, (pressed || !canPost) && { opacity: 0.55 }]}>
          <Text style={styles.btnText}>{editing ? (busy ? 'Saving…' : 'Save changes') : busy ? 'Posting…' : 'Post trade'}</Text>
        </Pressable>
        {ready && pickCount(offering) === 0 ? <Text style={styles.hint}>Add at least one item or some Robux to offer.</Text> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  card: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 10 },
  label: { color: colors.text2, fontSize: 14, fontWeight: '700' },
  hint: { color: colors.text3, fontSize: 14 },
  input: { minHeight: 72, borderRadius: 12, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 10, fontSize: 16, textAlignVertical: 'top' },
  error: { color: colors.danger, fontSize: 14 },
  btn: { height: 50, borderRadius: 12, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#04121f', fontSize: 16, fontWeight: '700' },
});
