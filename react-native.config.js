// Apple Health (@kingstinct/react-native-healthkit) runs on Nitro modules, which have Android code too. MOOP uses them only on
// iOS, so the Android build leaves them out (smaller app, nothing native that Android never calls).
module.exports = {
  dependencies: {
    'react-native-nitro-modules': { platforms: { android: null } },
  },
};
