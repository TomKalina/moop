// A light tick under the finger for choices (tabs, switches, segments), and a short double buzz for good news (a goal reached,
// the band read), on the phone; nothing in the browser.
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

export const tick = () => { if (Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => {}); };
export const success = () => { if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); };
