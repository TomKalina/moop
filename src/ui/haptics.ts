// A light tick under the finger for choices (tabs, switches, segments) on the phone; nothing in the browser.
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

export const tick = () => { if (Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => {}); };
