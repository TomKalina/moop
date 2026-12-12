// The background read has to be defined before anything else runs: Android may start the app's JavaScript only for it, with no
// screen and so without the root layout. If loading it fails, the app still starts and the root layout shows the error.
try {
  require('./src/state/background');
} catch (e) {
  (globalThis as { moopStartupError?: unknown }).moopStartupError = e;
}
require('expo-router/entry');
