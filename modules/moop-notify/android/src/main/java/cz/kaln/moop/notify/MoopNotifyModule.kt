package cz.kaln.moop.notify

import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationManagerCompat
import androidx.core.os.bundleOf
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Phone notifications to the band. NotifyListener hands each new notification's app, flags and category (never its text) to
 * JavaScript as "onNotification"; JavaScript decides whether the band buzzes (src/notify/forward.ts). BandService is the
 * foreground service that keeps MOOP, and so its Bluetooth connection, alive in the background.
 */
class MoopNotifyModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("no context")

  override fun definition() = ModuleDefinition {
    Name("MoopNotify")
    Events("onNotification")

    OnCreate { instance = this@MoopNotifyModule }
    OnDestroy { if (instance === this@MoopNotifyModule) instance = null }

    /** Whether the owner allowed MOOP to see notifications (system settings → notification access). */
    Function("isListenerEnabled") {
      NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.packageName)
    }

    /** Starts the foreground service with its quiet, permanent notification. Must be called while the app is in front. */
    Function("startService") { title: String, text: String ->
      val intent = Intent(context, BandService::class.java).putExtra("title", title).putExtra("text", text)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent) else context.startService(intent)
    }

    Function("stopService") {
      context.stopService(Intent(context, BandService::class.java))
    }
  }

  fun emit(pkg: String, ongoing: Boolean, groupSummary: Boolean, category: String?, at: Long) {
    sendEvent("onNotification", bundleOf("pkg" to pkg, "ongoing" to ongoing, "groupSummary" to groupSummary, "category" to category, "at" to at.toDouble()))
  }

  companion object {
    @Volatile
    var instance: MoopNotifyModule? = null
  }
}
