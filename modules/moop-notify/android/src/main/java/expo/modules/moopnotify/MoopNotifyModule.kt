package expo.modules.moopnotify

import android.Manifest
import android.content.Context
import android.os.Build
import expo.modules.interfaces.permissions.PermissionsStatus
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Local notifications for MOOP on Android (modules/moop-notify/index.ts is the JavaScript side). */
class MoopNotifyModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("MoopNotify")

    Function("channel") { id: String, name: String, low: Boolean -> Notifier.channel(context, id, name, low) }

    AsyncFunction("granted") { -> Notifier.enabled(context) }

    /** Asks for the permission on Android 13+; older versions have none to ask, only the system switch. */
    AsyncFunction("request") { promise: Promise ->
      val ctx = context
      val permissions = appContext.permissions
      if (Notifier.enabled(ctx) || Build.VERSION.SDK_INT < 33 || ctx.applicationInfo.targetSdkVersion < 33 || permissions == null) {
        promise.resolve(Notifier.enabled(ctx))
        return@AsyncFunction
      }
      permissions.askForPermissions({ result ->
        promise.resolve(result[Manifest.permission.POST_NOTIFICATIONS]?.status == PermissionsStatus.GRANTED)
      }, Manifest.permission.POST_NOTIFICATIONS)
    }

    Function("show") { id: String, channel: String, title: String, body: String, url: String?, ongoing: Boolean ->
      Notifier.show(context, id, channel, title, body, url, ongoing)
    }

    Function("dismiss") { id: String -> Notifier.dismiss(context, id) }

    Function("daily") { id: String, channel: String, title: String, body: String, hour: Int, minute: Int ->
      Notifier.setDaily(context, Daily(id, channel, title, body, hour, minute))
    }

    Function("cancelDaily") { id: String -> Notifier.cancelDaily(context, id) }
  }
}
