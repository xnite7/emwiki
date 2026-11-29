import { Alert, Platform } from 'react-native';

// Ask before doing something that can't be taken back. The web preview has no
// native alert, so it goes straight through there.
export function confirm(title: string, message: string, action: string, onYes: () => void) {
  if (Platform.OS === 'web') {
    onYes();
    return;
  }
  Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: action, style: 'destructive', onPress: onYes }]);
}
