// The background read has to be defined before anything else runs: Android may start the app's JavaScript only for it, with no
// screen and so without the root layout.
import './src/state/background';
import 'expo-router/entry';
