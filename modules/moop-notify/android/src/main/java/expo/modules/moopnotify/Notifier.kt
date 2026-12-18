package expo.modules.moopnotify

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import org.json.JSONObject
import java.util.Calendar

/** A daily reminder: shown every day at `hour`:`minute` local time until cancelled. */
data class Daily(val id: String, val channel: String, val title: String, val body: String, val hour: Int, val minute: Int)

/** Posting notifications and keeping the daily reminders; used by the module and by the two receivers. */
object Notifier {
  private const val PREFS = "moop-notify-daily"
  const val ACTION_DAILY = "expo.modules.moopnotify.DAILY"
  private const val COLOR = 0xFF8467FA.toInt()

  private fun manager(ctx: Context) = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  /** The small icon the expo-notifications config plugin draws from assets/notification-icon.png, else the app icon. */
  private fun icon(ctx: Context): Int {
    val id = ctx.resources.getIdentifier("notification_icon", "drawable", ctx.packageName)
    return if (id != 0) id else ctx.applicationInfo.icon
  }

  /** A channel; a quiet one (`low`) makes no sound and no vibration, for the running workout. */
  fun channel(ctx: Context, id: String, name: String, low: Boolean) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val ch = NotificationChannel(id, name, if (low) NotificationManager.IMPORTANCE_LOW else NotificationManager.IMPORTANCE_DEFAULT)
    if (low) {
      ch.setSound(null, null)
      ch.enableVibration(false)
    }
    manager(ctx).createNotificationChannel(ch)
  }

  /** Whether notifications may be shown (the permission on Android 13+, and not switched off in the system settings). */
  fun enabled(ctx: Context) = manager(ctx).areNotificationsEnabled()

  /** Shows or replaces notification `id`. A tap opens `url` (a moop:// link) or else the app. */
  fun show(ctx: Context, id: String, channel: String, title: String, body: String, url: String?, ongoing: Boolean) {
    val open = if (url != null) Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage(ctx.packageName)
    else ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: return
    open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    val tap = PendingIntent.getActivity(ctx, id.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val n = NotificationCompat.Builder(ctx, channel)
      .setSmallIcon(icon(ctx))
      .setColor(COLOR)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setContentIntent(tap)
      .setAutoCancel(!ongoing)
      .setOngoing(ongoing)
      .setOnlyAlertOnce(true)
      .setPriority(if (ongoing) NotificationCompat.PRIORITY_LOW else NotificationCompat.PRIORITY_DEFAULT)
      .build()
    try {
      manager(ctx).notify(id.hashCode(), n)
    } catch (e: SecurityException) {
      // the permission was taken back: nothing to show
    }
  }

  fun dismiss(ctx: Context, id: String) = manager(ctx).cancel(id.hashCode())

  private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun toJson(d: Daily) = JSONObject()
    .put("id", d.id).put("channel", d.channel).put("title", d.title).put("body", d.body).put("hour", d.hour).put("minute", d.minute)
    .toString()

  private fun fromJson(s: String): Daily? = try {
    val o = JSONObject(s)
    Daily(o.getString("id"), o.getString("channel"), o.getString("title"), o.getString("body"), o.getInt("hour"), o.getInt("minute"))
  } catch (e: Exception) {
    null
  }

  fun daily(ctx: Context, id: String): Daily? = prefs(ctx).getString(id, null)?.let { fromJson(it) }

  /** Keeps the reminder and sets its next alarm. */
  fun setDaily(ctx: Context, d: Daily) {
    prefs(ctx).edit().putString(d.id, toJson(d)).apply()
    schedule(ctx, d)
  }

  fun cancelDaily(ctx: Context, id: String) {
    prefs(ctx).edit().remove(id).apply()
    (ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager).cancel(alarm(ctx, id))
  }

  /** Every kept reminder again: after a restart, an update or a change of the clock. */
  fun rescheduleAll(ctx: Context) {
    for (v in prefs(ctx).all.values) (v as? String)?.let { fromJson(it) }?.let { schedule(ctx, it) }
  }

  private fun alarm(ctx: Context, id: String): PendingIntent {
    val i = Intent(ctx, AlarmReceiver::class.java).setAction(ACTION_DAILY).putExtra("id", id)
    return PendingIntent.getBroadcast(ctx, id.hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  /**
   * The next time the clock shows `hour`:`minute`. An inexact alarm that may fire in Doze: a reminder a few minutes late is
   * fine, and exact alarms would need a special permission.
   */
  fun schedule(ctx: Context, d: Daily) {
    val at = Calendar.getInstance().apply {
      set(Calendar.HOUR_OF_DAY, d.hour)
      set(Calendar.MINUTE, d.minute)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
      if (timeInMillis <= System.currentTimeMillis() + 60_000) add(Calendar.DAY_OF_YEAR, 1)
    }
    (ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at.timeInMillis, alarm(ctx, d.id))
  }
}
