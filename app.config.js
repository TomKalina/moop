// app.json holds the configuration; this file only widens the processor types for a store build. A store bundle (AAB) is split
// per processor by Google Play, so adding 32-bit ARM costs no download size there; the directly installed APK stays 64-bit only.
module.exports = ({ config: base }) => {
  // MOOP_APP_ID: a build with its own id, installed beside the one from Google Play; MOOP_APP_NAME tells the two icons apart
  const id = process.env.MOOP_APP_ID;
  const config = id ? { ...base, name: process.env.MOOP_APP_NAME || 'MOOP dev', android: { ...base.android, package: id } } : base;
  const archs = process.env.MOOP_ARCHS ? process.env.MOOP_ARCHS.split(',') : null;
  if (!archs) return config;
  return {
    ...config,
    plugins: config.plugins.map((p) => (Array.isArray(p) && p[0] === 'expo-build-properties' ? [p[0], { ...p[1], android: { ...p[1].android, buildArchs: archs } }] : p)),
  };
};
