// Android's list of apps and their battery optimisation: there the owner lets MOOP run without limits, so the background read is
// not put to sleep. Opens the list only; MOOP does not ask for the exemption itself (Google Play restricts that permission).
import { ActivityAction, startActivityAsync } from 'expo-intent-launcher';
import { Linking } from 'react-native';

export const batteryGuide = true;
export const openBatterySettings = () => startActivityAsync(ActivityAction.IGNORE_BATTERY_OPTIMIZATION_SETTINGS).catch(() => Linking.openSettings());
