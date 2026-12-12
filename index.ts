// Start-up, in this order:
// 1. A crash report from the last run (Android, plugins/with-crash-log.js) is shown instead of the app, so the owner can send it
//    even when the app cannot start at all.
// 2. The background read is defined before anything else runs: Android may start the app's JavaScript only for it, with no
//    screen and so without the root layout. If loading it fails, the app still starts and the root layout shows the error.
// 3. The app.
import { Platform } from 'react-native';

let crashed = false;
if (Platform.OS === 'android') {
  try {
    const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
    const file = new File(Paths.document, 'moop-crash.txt');
    if (file.exists) {
      crashed = true;
      const text = file.textSync();
      // shown once: the next start is the app again, even if the owner never taps a button here
      try { file.delete(); } catch { /* the screen offers it again */ }
      (require('./src/crash') as typeof import('./src/crash')).showCrash(file, text);
    }
  } catch {
    crashed = false;
  }
}
if (!crashed) {
  try {
    require('./src/state/background');
    // the home screen widget draws itself with MOOP closed too (Android; a no-op elsewhere)
    (require('./src/widget') as typeof import('./src/widget')).registerWidget();
  } catch (e) {
    (globalThis as { moopStartupError?: unknown }).moopStartupError = e;
  }
  require('expo-router/entry');
}
