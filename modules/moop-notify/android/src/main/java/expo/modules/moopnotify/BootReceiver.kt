package expo.modules.moopnotify

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Alarms do not survive a restart, and a changed clock or time zone moves the next one: set them all again. */
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(ctx: Context, intent: Intent) {
    Notifier.rescheduleAll(ctx)
  }
}
