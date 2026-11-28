import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { SITE, colors } from '../theme';

const LINKS = [
  { label: 'Forum', path: '/forum' },
  { label: 'Gallery', path: '/gallery' },
  { label: 'Player directory', path: '/profile' },
  { label: 'What the value symbols mean', path: '/value-tiers' },
  { label: 'Burrito game', path: '/burrito' },
  { label: 'Privacy policy', path: '/privacy-policy' },
  { label: 'Terms of service', path: '/terms-of-service' },
];

export default function MoreScreen() {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 40 }}>
      <Text style={styles.title}>More</Text>
      <View style={styles.group}>
        {LINKS.map((l, i) => (
          <Pressable
            key={l.path}
            accessibilityRole="link"
            onPress={() => Linking.openURL(`${SITE}${l.path}`)}
            style={({ pressed }) => [styles.row, i > 0 && styles.rowBorder, pressed && { backgroundColor: colors.cardHi }]}
          >
            <Text style={styles.rowText}>{l.label}</Text>
            <Text style={styles.chev}>›</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.foot}>EM Wiki {Constants.expoConfig?.version ?? ''} · made by xnite</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  title: { color: colors.text, fontSize: 32, fontWeight: '800', letterSpacing: -0.6, paddingHorizontal: 16 },
  group: { margin: 16, backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  row: { minHeight: 52, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowText: { color: colors.text, fontSize: 16 },
  chev: { color: colors.text3, fontSize: 22 },
  foot: { color: colors.text3, fontSize: 12, textAlign: 'center' },
});
