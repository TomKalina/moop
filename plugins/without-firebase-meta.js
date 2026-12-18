// The expo-notifications config plugin draws the notification icon (kept for Android) and also writes two meta-data entries
// for Firebase Cloud Messaging. Android uses MOOP's own notifications (modules/moop-notify), with no Firebase in the app, so
// those entries go: nothing in the manifest should point at Google's push service.
const { withAndroidManifest } = require('expo/config-plugins');

module.exports = function withoutFirebaseMeta(config) {
  return withAndroidManifest(config, (c) => {
    const app = c.modResults.manifest.application?.[0];
    if (app?.['meta-data']) app['meta-data'] = app['meta-data'].filter((m) => !String(m.$?.['android:name'] ?? '').startsWith('com.google.firebase.'));
    return c;
  });
};
