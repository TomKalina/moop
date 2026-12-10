// app.json holds the configuration; this file only widens the processor types for a store build. A store bundle (AAB) is split
// per processor by Google Play, so adding 32-bit ARM costs no download size there; the directly installed APK stays 64-bit only.
module.exports = ({ config }) => {
  const archs = process.env.MOOP_ARCHS ? process.env.MOOP_ARCHS.split(',') : null;
  if (!archs) return config;
  return {
    ...config,
    plugins: config.plugins.map((p) => (Array.isArray(p) && p[0] === 'expo-build-properties' ? [p[0], { ...p[1], android: { ...p[1].android, buildArchs: archs } }] : p)),
  };
};
