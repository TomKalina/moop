// Writes any crash of the app (native, and JavaScript ones, which React Native turns into native exceptions in a release build)
// to files/moop-crash.txt before Android closes the app. Installed in attachBaseContext, which runs before Android starts the
// app's content providers (WorkManager and others), so even a crash there is written. On the next start index.ts finds the file
// and shows it with a button to e-mail it. Nothing is sent by the app itself.
const { withMainApplication } = require('@expo/config-plugins');

const MARK = '// moop: crash log';
const CODE = `  ${MARK}
  override fun attachBaseContext(base: android.content.Context) {
    super.attachBaseContext(base)
    val crashFile = java.io.File(base.filesDir, "moop-crash.txt")
    val previousHandler = Thread.getDefaultUncaughtExceptionHandler()
    Thread.setDefaultUncaughtExceptionHandler { thread, error ->
      try {
        crashFile.writeText(
          "MOOP ${'$'}{BuildConfig.VERSION_NAME} (${'$'}{BuildConfig.VERSION_CODE}) crashed ${'$'}{java.util.Date()}\\nAndroid ${'$'}{android.os.Build.VERSION.RELEASE} (SDK ${'$'}{android.os.Build.VERSION.SDK_INT}), ${'$'}{android.os.Build.MANUFACTURER} ${'$'}{android.os.Build.MODEL}, thread ${'$'}{thread.name}\\n\\n" +
            android.util.Log.getStackTraceString(error)
        )
      } catch (_: Throwable) {}
      previousHandler?.uncaughtException(thread, error)
    }
  }

`;

module.exports = (config) =>
  withMainApplication(config, (cfg) => {
    const src = cfg.modResults.contents;
    if (cfg.modResults.language !== 'kt') throw new Error('with-crash-log: MainApplication is not Kotlin');
    if (src.includes(MARK)) return cfg;
    const at = src.indexOf('  override fun onCreate()');
    if (at < 0) throw new Error('with-crash-log: onCreate() not found in MainApplication');
    if (src.includes('attachBaseContext')) throw new Error('with-crash-log: MainApplication already has attachBaseContext');
    cfg.modResults.contents = src.slice(0, at) + CODE + src.slice(at);
    return cfg;
  });
