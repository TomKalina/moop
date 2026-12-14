package cz.kaln.moop.notify

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Sees every new notification once the owner allows it. Passes on only the app's package name, whether it is ongoing or a
 * group summary, and its category; the title and text are never read. While MOOP is not running nothing happens.
 */
class NotifyListener : NotificationListenerService() {
  override fun onNotificationPosted(sbn: StatusBarNotification) {
    val n = sbn.notification ?: return
    MoopNotifyModule.instance?.emit(
      sbn.packageName,
      sbn.isOngoing,
      (n.flags and Notification.FLAG_GROUP_SUMMARY) != 0,
      n.category,
      sbn.postTime,
    )
  }
}
