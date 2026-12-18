package expo.modules.moopnotify

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** A daily reminder is due: show it and set tomorrow's alarm. */
class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(ctx: Context, intent: Intent) {
    if (intent.action != Notifier.ACTION_DAILY) return
    val d = Notifier.daily(ctx, intent.getStringExtra("id") ?: return) ?: return
    Notifier.show(ctx, d.id, d.channel, d.title, d.body, null, false)
    Notifier.schedule(ctx, d)
  }
}
