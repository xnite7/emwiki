import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import type { Item } from './api';
import { colors } from './theme';
import CatalogScreen from './screens/CatalogScreen';
import ItemScreen from './screens/ItemScreen';
import TradesScreen from './screens/TradesScreen';
import ScammersScreen from './screens/ScammersScreen';
import MoreScreen from './screens/MoreScreen';

export type CatalogStackParams = { Catalog: undefined; Item: { item: Item } };

const Stack = createNativeStackNavigator<CatalogStackParams>();
const Tabs = createBottomTabNavigator();

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colors.bg, card: colors.bg, border: colors.border, text: colors.text, primary: colors.accent },
};

function CatalogStack() {
  return (
    <Stack.Navigator screenOptions={{ headerStyle: { backgroundColor: colors.bg }, headerTintColor: colors.text, headerShadowVisible: false }}>
      <Stack.Screen name="Catalog" component={CatalogScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Item" component={ItemScreen} options={({ route }) => ({ title: route.params.item.name, headerBackTitle: 'Catalog' })} />
    </Stack.Navigator>
  );
}

const ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  Browse: 'grid',
  Trades: 'swap-horizontal',
  Scammers: 'shield-checkmark',
  More: 'ellipsis-horizontal',
};

export default function Navigation() {
  return (
    <NavigationContainer theme={theme}>
      <Tabs.Navigator
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarActiveTintColor: colors.text,
          tabBarInactiveTintColor: colors.text3,
          tabBarStyle: { backgroundColor: colors.bg, borderTopColor: colors.border },
          tabBarIcon: ({ color, size }) => <Ionicons name={ICONS[route.name]} size={size} color={color} />,
        })}
      >
        <Tabs.Screen name="Browse" component={CatalogStack} />
        <Tabs.Screen name="Trades" component={TradesScreen} />
        <Tabs.Screen name="Scammers" component={ScammersScreen} />
        <Tabs.Screen name="More" component={MoreScreen} />
      </Tabs.Navigator>
    </NavigationContainer>
  );
}
