package cz.kaln.moop.notify

import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.media.RingtoneManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.KeyEvent
import androidx.core.app.NotificationManagerCompat
import androidx.core.os.bundleOf
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Phone notifications to the band. NotifyListener hands each new notification's app, flags and category (never its text) to
 * JavaScript as "onNotification"; JavaScript decides whether the band buzzes (src/notify/forward.ts). BandService is the
 * foreground service that keeps MOOP, and so its Bluetooth connection, alive in the background. mediaKey and ring are what
 * the band's shake (the magic wand, src/notify/wand.ts) can do on the phone.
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

    /** A media button, as headphones send it: 85 play/pause, 87 next, 88 previous. The playing app decides what it does. */
    Function("mediaKey") { code: Int ->
      val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
      audio.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, code))
      audio.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, code))
    }

    /** Rings the phone's ringtone for a few seconds, to find it. */
    Function("ring") { seconds: Int ->
      val uri = RingtoneManager.getActualDefaultRingtoneUri(context, RingtoneManager.TYPE_RINGTONE)
        ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
      val tone = RingtoneManager.getRingtone(context, uri) ?: return@Function
      tone.play()
      Handler(Looper.getMainLooper()).postDelayed({ tone.stop() }, seconds.coerceIn(1, 30) * 1000L)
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
