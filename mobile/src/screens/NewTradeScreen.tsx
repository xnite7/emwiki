import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAuth } from '../auth';
import { ItemPicker, Picked, emptyPick, pickCount, toTradeItems } from '../components/ItemPicker';
import { signals } from '../events';
import { colors } from '../theme';
import type { RootStackParams } from '../navigation';

export default function NewTradeScreen({ navigation }: NativeStackScreenProps<RootStackParams, 'NewTrade'>) {
  const { request } = useAuth();
  const [offering, setOffering] = useState<Picked>(emptyPick);
  const [seeking, setSeeking] = useState<Picked>(emptyPick);
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canPost = pickCount(offering) > 0 && !busy;

  const post = async () => {
    if (!canPost) return;
    setBusy(true);
    setError(null);
    try {
      await request('/api/trades/listings', {
        method: 'POST',
        body: JSON.stringify({
          offering_items: toTradeItems(offering),
          seeking_items: toTradeItems(seeking),
          description: description.trim() || undefined,
        }),
      });
      signals.tradePosted = true;
      navigation.goBack();
    } catch (e) {
      // Everything stays filled in so they can retry.
      setError((e as Error).message || "Couldn't post the trade. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={88}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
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
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable onPress={post} disabled={!canPost} accessibilityRole="button" style={({ pressed }) => [styles.btn, (pressed || !canPost) && { opacity: 0.55 }]}>
          <Text style={styles.btnText}>{busy ? 'Posting…' : 'Post trade'}</Text>
        </Pressable>
        {pickCount(offering) === 0 ? <Text style={styles.hint}>Add at least one item or some Robux to offer.</Text> : null}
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
