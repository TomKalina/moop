// Reading the band every few hours while MOOP is closed (Android; WorkManager decides the exact time, at least 2 hours apart).
// On by default once a band is known; the owner turns it off on the Band tab. Imported once by the root layout, because the task
// has to be defined when the app's JavaScript starts, also in the background.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { backgroundSync } from './store.ts';

const TASK = 'moop-background-read';
const KEY = 'moop-background';

TaskManager.defineTask(TASK, async () => {
  try {
    await backgroundSync();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

export const backgroundAvailable = Platform.OS === 'android';

async function schedule(on: boolean) {
  const registered = await TaskManager.isTaskRegisteredAsync(TASK);
  if (on && !registered) await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: 120 });
  if (!on && registered) await BackgroundTask.unregisterTaskAsync(TASK);
}

/** The owner's choice; true until they turn it off. */
export const backgroundWanted = async () => (await AsyncStorage.getItem(KEY)) !== '0';

export async function setBackgroundWanted(on: boolean, hasBand: boolean) {
  await AsyncStorage.setItem(KEY, on ? '1' : '0');
  await schedule(on && hasBand);
}

/** Keeps the schedule in line with the choice: called when the app starts and when a band becomes known. */
export async function applyBackground(hasBand: boolean) {
  if (backgroundAvailable) await schedule(hasBand && (await backgroundWanted()));
}
