const fs = require('node:fs');
const path = require('node:path');
const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require('expo/config-plugins');

function cookTimerStoreKotlin(pkg) {
  return `package ${pkg}

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

data class CookTimerRecord(
  val id: String,
  val label: String,
  val recipeId: String,
  val recipeName: String,
  val stepIndex: Int,
  val initialDurationMs: Long,
  val remainingMs: Long,
  val endEpochMs: Long,
  val status: String, // "running" | "paused" | "ringing"
  val createdAt: Long
) {
  fun toJson(): JSONObject = JSONObject().apply {
    put("id", id)
    put("label", label)
    put("recipeId", recipeId)
    put("recipeName", recipeName)
    put("stepIndex", stepIndex)
    put("initialDurationMs", initialDurationMs)
    put("remainingMs", remainingMs)
    put("endEpochMs", endEpochMs)
    put("status", status)
    put("createdAt", createdAt)
  }

  companion object {
    const val STATUS_RUNNING = "running"
    const val STATUS_PAUSED = "paused"
    const val STATUS_RINGING = "ringing"

    fun fromJson(obj: JSONObject): CookTimerRecord = CookTimerRecord(
      id = obj.optString("id", ""),
      label = obj.optString("label", ""),
      recipeId = obj.optString("recipeId", ""),
      recipeName = obj.optString("recipeName", ""),
      stepIndex = obj.optInt("stepIndex", -1),
      initialDurationMs = obj.optLong("initialDurationMs", 0L),
      remainingMs = obj.optLong("remainingMs", 0L),
      endEpochMs = obj.optLong("endEpochMs", 0L),
      status = obj.optString("status", STATUS_PAUSED),
      createdAt = obj.optLong("createdAt", System.currentTimeMillis())
    )
  }
}

object CookTimerStore {
  private const val PREFS_NAME = "cookbook_cook_timers_v1"
  private const val KEY_TIMERS = "timers_json"
  private val lock = Any()

  fun getAll(context: Context): List<CookTimerRecord> = synchronized(lock) {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val raw = prefs.getString(KEY_TIMERS, "[]") ?: "[]"
    val list = mutableListOf<CookTimerRecord>()
    runCatching {
      val arr = JSONArray(raw)
      for (i in 0 until arr.length()) {
        val obj = arr.optJSONObject(i) ?: continue
        val rec = CookTimerRecord.fromJson(obj)
        if (rec.id.isNotBlank()) list.add(rec)
      }
    }
    list
  }

  fun saveAll(context: Context, timers: List<CookTimerRecord>) = synchronized(lock) {
    val arr = JSONArray()
    timers.forEach { arr.put(it.toJson()) }
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .putString(KEY_TIMERS, arr.toString())
      .apply()
  }

  fun toJsonString(timers: List<CookTimerRecord>): String {
    val arr = JSONArray()
    timers.forEach { arr.put(it.toJson()) }
    return arr.toString()
  }

  fun getById(context: Context, id: String): CookTimerRecord? =
    getAll(context).firstOrNull { it.id == id }

  fun upsert(context: Context, record: CookTimerRecord): List<CookTimerRecord> = synchronized(lock) {
    val current = getAll(context).filterNot { it.id == record.id }.toMutableList()
    current.add(record)
    saveAll(context, current)
    current
  }

  fun pause(context: Context, id: String, now: Long = System.currentTimeMillis()): List<CookTimerRecord> =
    synchronized(lock) {
      val updated = getAll(context).map { t ->
        if (t.id == id && t.status == CookTimerRecord.STATUS_RUNNING) {
          val rem = (t.endEpochMs - now).coerceAtLeast(0L)
          t.copy(status = CookTimerRecord.STATUS_PAUSED, remainingMs = rem, endEpochMs = 0L)
        } else t
      }
      saveAll(context, updated)
      updated
    }

  fun resume(context: Context, id: String, now: Long = System.currentTimeMillis()): List<CookTimerRecord> =
    synchronized(lock) {
      val updated = getAll(context).map { t ->
        if (t.id == id && t.status == CookTimerRecord.STATUS_PAUSED && t.remainingMs > 0L) {
          t.copy(status = CookTimerRecord.STATUS_RUNNING, endEpochMs = now + t.remainingMs)
        } else t
      }
      saveAll(context, updated)
      updated
    }

  fun addOneMinute(context: Context, id: String, now: Long = System.currentTimeMillis()): List<CookTimerRecord> =
    synchronized(lock) {
      val updated = getAll(context).map { t ->
        if (t.id == id) {
          when (t.status) {
            CookTimerRecord.STATUS_RUNNING -> {
              val newEnd = maxOf(t.endEpochMs, now) + 60_000L
              t.copy(
                initialDurationMs = t.initialDurationMs + 60_000L,
                remainingMs = (newEnd - now).coerceAtLeast(60_000L),
                endEpochMs = newEnd
              )
            }
            CookTimerRecord.STATUS_PAUSED -> {
              t.copy(
                initialDurationMs = t.initialDurationMs + 60_000L,
                remainingMs = t.remainingMs + 60_000L
              )
            }
            else -> {
              // Was ringing -> restart for 1 minute
              t.copy(
                status = CookTimerRecord.STATUS_RUNNING,
                initialDurationMs = t.initialDurationMs + 60_000L,
                remainingMs = 60_000L,
                endEpochMs = now + 60_000L
              )
            }
          }
        } else t
      }
      saveAll(context, updated)
      updated
    }

  fun markRinging(context: Context, id: String): List<CookTimerRecord> = synchronized(lock) {
    val updated = getAll(context).map { t ->
      if (t.id == id) t.copy(status = CookTimerRecord.STATUS_RINGING, remainingMs = 0L) else t
    }
    saveAll(context, updated)
    updated
  }

  fun remove(context: Context, id: String): List<CookTimerRecord> = synchronized(lock) {
    val updated = getAll(context).filterNot { it.id == id }
    saveAll(context, updated)
    updated
  }

  private const val KEY_SOUND_ID = "timer_sound_id"
  const val DEFAULT_SOUND_ID = "oven_ding"

  fun getSoundId(context: Context): String = synchronized(lock) {
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getString(KEY_SOUND_ID, DEFAULT_SOUND_ID) ?: DEFAULT_SOUND_ID
  }

  fun setSoundId(context: Context, soundId: String): String = synchronized(lock) {
    val clean = when (soundId) {
      "oven_ding", "kitchen_marimba", "retro_egg_timer", "ceramic_chime", "system" -> soundId
      else -> DEFAULT_SOUND_ID
    }
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .putString(KEY_SOUND_ID, clean)
      .apply()
    clean
  }

  fun resolveSoundUri(context: Context, soundId: String): android.net.Uri? {
    if (soundId != "system") {
      val rawName = when (soundId) {
        "kitchen_marimba" -> "cook_timer_kitchen_marimba"
        "retro_egg_timer" -> "cook_timer_retro_egg_timer"
        "ceramic_chime" -> "cook_timer_ceramic_chime"
        else -> "cook_timer_oven_ding"
      }
      val resId = context.resources.getIdentifier(rawName, "raw", context.packageName)
      if (resId != 0) {
        return android.net.Uri.parse("android.resource://\${context.packageName}/\$resId")
      }
    }
    return android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_ALARM)
      ?: android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_NOTIFICATION)
  }
}
`;
}

function cookTimerSchedulerKotlin(pkg) {
  return `package ${pkg}

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build

object CookTimerExtras {
  const val ACTION_EXPIRED = "${pkg}.COOK_TIMER_EXPIRED"
  const val ACTION_PAUSE = "${pkg}.COOK_TIMER_PAUSE"
  const val ACTION_RESUME = "${pkg}.COOK_TIMER_RESUME"
  const val ACTION_ADD_ONE_MINUTE = "${pkg}.COOK_TIMER_ADD_1M"
  const val ACTION_DELETE = "${pkg}.COOK_TIMER_DELETE"
  const val ACTION_DISMISS = "${pkg}.COOK_TIMER_DISMISS"
  const val EXTRA_TIMER_ID = "extra_cook_timer_id"
}

object CookTimerScheduler {
  private fun requestCodeFor(timerId: String): Int =
    (timerId.hashCode() and 0x0FFFFFFF) or 0x30000000

  fun schedule(context: Context, timer: CookTimerRecord) {
    val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    if (timer.status != CookTimerRecord.STATUS_RUNNING || timer.endEpochMs <= 0L) {
      cancel(context, timer.id)
      return
    }
    val pi = buildPendingIntent(context, timer.id)
    val triggerAt = maxOf(timer.endEpochMs, System.currentTimeMillis() + 250L)
    val canExact = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      am.canScheduleExactAlarms()
    } else {
      true
    }
    runCatching {
      if (canExact) {
        val showIntent = Intent(context, MainActivity::class.java).apply {
          flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val showPi = PendingIntent.getActivity(
          context,
          requestCodeFor(timer.id) + 1,
          showIntent,
          PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        am.setAlarmClock(AlarmManager.AlarmClockInfo(triggerAt, showPi), pi)
      } else {
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
      }
    }
  }

  fun cancel(context: Context, timerId: String) {
    val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val pi = buildPendingIntent(context, timerId)
    am.cancel(pi)
    pi.cancel()
  }

  fun rescheduleAll(context: Context) {
    val now = System.currentTimeMillis()
    CookTimerStore.getAll(context).forEach { timer ->
      if (timer.status == CookTimerRecord.STATUS_RUNNING) {
        if (timer.endEpochMs <= now) {
          schedule(context, timer.copy(endEpochMs = now + 500L))
        } else {
          schedule(context, timer)
        }
      } else {
        cancel(context, timer.id)
      }
    }
  }

  private fun buildPendingIntent(context: Context, timerId: String): PendingIntent {
    val intent = Intent(context, CookTimerTriggerReceiver::class.java).apply {
      action = CookTimerExtras.ACTION_EXPIRED
      putExtra(CookTimerExtras.EXTRA_TIMER_ID, timerId)
    }
    return PendingIntent.getBroadcast(
      context,
      requestCodeFor(timerId),
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }
}
`;
}

function cookTimerNotifierKotlin(pkg, scheme) {
  return `package ${pkg}

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import androidx.core.app.NotificationCompat

object CookTimerNotifier {
  const val ACTIVE_CHANNEL_ID = "cookbook_timer_active_v2"
  private const val NOTIFICATION_ID_BASE = 8200
  private const val NOTIFICATION_ID_MAX = 8999
  private const val BRAND_COLOR = 0xFF386641.toInt()

  fun notificationId(timerId: String): Int =
    NOTIFICATION_ID_BASE + ((timerId.hashCode() and 0x000001FF).coerceAtLeast(1))

  fun sync(context: Context, timers: List<CookTimerRecord>) {
    val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val active = timers.filter {
      it.status == CookTimerRecord.STATUS_RUNNING || it.status == CookTimerRecord.STATUS_PAUSED
    }
    val expectedIds = active.map { notificationId(it.id) }.toSet()

    runCatching {
      nm.activeNotifications.forEach { sbn ->
        if (sbn.id in NOTIFICATION_ID_BASE..NOTIFICATION_ID_MAX && sbn.id !in expectedIds) {
          nm.cancel(sbn.id)
        }
      }
    }

    if (active.isEmpty()) return
    ensureChannel(context, nm)
    active.forEach { timer ->
      runCatching {
        nm.notify(notificationId(timer.id), buildActiveNotification(context, timer))
      }
    }
  }

  fun cancel(context: Context, timerId: String) {
    val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    nm.cancel(notificationId(timerId))
  }

  private fun ensureChannel(context: Context, nm: NotificationManager) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      if (nm.getNotificationChannel(ACTIVE_CHANNEL_ID) == null) {
        val ch = NotificationChannel(
          ACTIVE_CHANNEL_ID,
          "טיימרים פעילים במצב בישול",
          NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
          description = "ספירה לאחור חיה לטיימרים פעילים במצב בישול"
          setSound(null, null)
          enableVibration(false)
          setShowBadge(false)
        }
        nm.createNotificationChannel(ch)
      }
    }
  }

  private fun formatCountdown(remainingMs: Long): String {
    val totalSec = ((remainingMs.coerceAtLeast(0L) + 999L) / 1000L).toInt()
    val h = totalSec / 3600
    val m = (totalSec % 3600) / 60
    val s = totalSec % 60
    return if (h > 0) String.format("%d:%02d:%02d", h, m, s) else String.format("%02d:%02d", m, s)
  }

  private fun buildOpenPendingIntent(context: Context, timer: CookTimerRecord, reqCode: Int): PendingIntent {
    val intent = if (timer.recipeId.isNotBlank()) {
      Intent(Intent.ACTION_VIEW, Uri.parse("${scheme}://recipe/\${timer.recipeId}")).apply {
        setPackage(context.packageName)
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
      }
    } else {
      Intent(context, MainActivity::class.java).apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
      }
    }
    return PendingIntent.getActivity(
      context,
      reqCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  private fun buildActionPending(
    context: Context,
    requestCode: Int,
    action: String,
    timerId: String
  ): PendingIntent {
    val intent = Intent(context, CookTimerActionReceiver::class.java).apply {
      this.action = action
      putExtra(CookTimerExtras.EXTRA_TIMER_ID, timerId)
    }
    return PendingIntent.getBroadcast(
      context,
      requestCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  private fun buildActiveNotification(context: Context, timer: CookTimerRecord): Notification {
    val notifId = notificationId(timer.id)
    val isRunning = timer.status == CookTimerRecord.STATUS_RUNNING
    val title = timer.label.ifBlank {
      if (timer.stepIndex >= 0) "שלב \${timer.stepIndex + 1}" else "טיימר בישול"
    }
    val displayTitle = if (timer.recipeName.isNotBlank()) "\$title · \${timer.recipeName}" else title

    val toggleAction = if (isRunning) CookTimerExtras.ACTION_PAUSE else CookTimerExtras.ACTION_RESUME
    val togglePending = buildActionPending(context, notifId * 10 + 1, toggleAction, timer.id)
    val addOnePending = buildActionPending(context, notifId * 10 + 2, CookTimerExtras.ACTION_ADD_ONE_MINUTE, timer.id)
    val deletePending = buildActionPending(context, notifId * 10 + 3, CookTimerExtras.ACTION_DELETE, timer.id)

    // Standard Android notification template with Chronometer + requestPromotedOngoing so
    // Android 16+ promotes active timers to a live countdown chip in the status bar.
    val extras = Bundle().apply {
      putBoolean("android.requestPromotedOngoing", true)
    }
    val subtitleParts = mutableListOf<String>()
    if (timer.recipeName.isNotBlank()) subtitleParts.add(timer.recipeName)
    if (timer.stepIndex >= 0 && !title.contains("שלב")) subtitleParts.add("שלב \${timer.stepIndex + 1}")
    val baseSubtitle = subtitleParts.joinToString(" · ")

    val builder = NotificationCompat.Builder(context, ACTIVE_CHANNEL_ID)
      .setSmallIcon(R.drawable.ic_cook_timer_status)
      .setColor(BRAND_COLOR)
      .setContentTitle(title)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setPriority(NotificationCompat.PRIORITY_DEFAULT)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setSilent(true)
      .setOnlyAlertOnce(true)
      .setOngoing(true)
      .addExtras(extras)
      .setContentIntent(buildOpenPendingIntent(context, timer, notifId))
      .addAction(0, if (isRunning) "השהה" else "המשך", togglePending)
      .addAction(0, "+1 דק׳", addOnePending)
      .addAction(0, "מחק", deletePending)

    if (isRunning) {
      builder
        .setContentText(if (baseSubtitle.isNotBlank()) baseSubtitle else "טיימר פעיל")
        .setWhen(timer.endEpochMs)
        .setShowWhen(true)
        .setUsesChronometer(true)
        .setChronometerCountDown(true)
    } else {
      val pausedText = formatCountdown(timer.remainingMs)
      builder
        .setContentText(if (baseSubtitle.isNotBlank()) "\$pausedText · \$baseSubtitle" else pausedText)
        .setShowWhen(false)
        .setUsesChronometer(false)
    }

    return builder.build()
  }
}
`;
}

function cookTimerRingingServiceKotlin(pkg, scheme) {
  return `package ${pkg}

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.widget.RemoteViews
import androidx.core.app.NotificationCompat

class CookTimerRingingService : Service() {
  private var mediaPlayer: MediaPlayer? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private var activeTimerId: String = ""

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val action = intent?.action ?: return START_NOT_STICKY
    val timerId = intent.getStringExtra(CookTimerExtras.EXTRA_TIMER_ID) ?: activeTimerId

    when (action) {
      ACTION_START_RINGING -> {
        activeTimerId = timerId
        val updated = CookTimerStore.markRinging(applicationContext, timerId)
        val timer = updated.firstOrNull { it.id == timerId }
        CookTimerNotifier.cancel(applicationContext, timerId)
        CookTimerModule.emitTimersUpdated(updated)

        ensureChannel()
        val notif = buildRingingNotification(timerId, timer)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          startForeground(
            RINGING_NOTIFICATION_ID,
            notif,
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
          )
        } else {
          startForeground(RINGING_NOTIFICATION_ID, notif)
        }

        acquireWakeLock()
        startAudioAndVibration()
      }

      ACTION_STOP_RINGING -> {
        stopAudioAndVibration()
        releaseWakeLock()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
      }
    }
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    stopAudioAndVibration()
    releaseWakeLock()
    super.onDestroy()
  }

  private fun ensureChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (nm.getNotificationChannel(RINGING_CHANNEL_ID) == null) {
        val ch = NotificationChannel(
          RINGING_CHANNEL_ID,
          "סיום טיימר בישול",
          NotificationManager.IMPORTANCE_HIGH
        ).apply {
          description = "התראת סיום טיימר במצב בישול"
          setSound(null, null)
          enableVibration(false)
          lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        nm.createNotificationChannel(ch)
      }
    }
  }

  private fun buildRingingNotification(timerId: String, timer: CookTimerRecord?): Notification {
    val title = timer?.label?.ifBlank { null }
      ?: if (timer != null && timer.stepIndex >= 0) "שלב \${timer.stepIndex + 1}" else "הטיימר הסתיים!"
    val body = if (!timer?.recipeName.isNullOrBlank()) {
      "הזמן נגמר · \${timer!!.recipeName}"
    } else {
      "הזמן נגמר!"
    }

    val openIntent = if (!timer?.recipeId.isNullOrBlank()) {
      Intent(Intent.ACTION_VIEW, Uri.parse("${scheme}://recipe/\${timer!!.recipeId}")).apply {
        setPackage(packageName)
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
      }
    } else {
      Intent(this, MainActivity::class.java).apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
      }
    }
    val openPending = PendingIntent.getActivity(
      this,
      RINGING_NOTIFICATION_ID,
      openIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val dismissPending = PendingIntent.getBroadcast(
      this,
      RINGING_NOTIFICATION_ID + 1,
      Intent(this, CookTimerActionReceiver::class.java).apply {
        action = CookTimerExtras.ACTION_DISMISS
        putExtra(CookTimerExtras.EXTRA_TIMER_ID, timerId)
      },
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val addOnePending = PendingIntent.getBroadcast(
      this,
      RINGING_NOTIFICATION_ID + 2,
      Intent(this, CookTimerActionReceiver::class.java).apply {
        action = CookTimerExtras.ACTION_ADD_ONE_MINUTE
        putExtra(CookTimerExtras.EXTRA_TIMER_ID, timerId)
      },
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val displayTitle = if (!timer?.recipeName.isNullOrBlank()) {
      "\$title · \${timer!!.recipeName}"
    } else {
      title
    }
    val rv = RemoteViews(packageName, R.layout.cook_timer_notification_ringing)
    rv.setTextViewText(R.id.cook_timer_ring_title, displayTitle)
    rv.setOnClickPendingIntent(R.id.cook_timer_ring_stop, dismissPending)
    rv.setOnClickPendingIntent(R.id.cook_timer_ring_add1m, addOnePending)

    return NotificationCompat.Builder(this, RINGING_CHANNEL_ID)
      .setSmallIcon(R.drawable.ic_cook_timer_status)
      .setColor(0xFFBC4749.toInt())
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setAutoCancel(false)
      .setCustomContentView(rv)
      .setCustomBigContentView(rv)
      .setContentIntent(openPending)
      .build()
  }

  private fun acquireWakeLock() {
    runCatching {
      val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
      if (wakeLock == null) {
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "${pkg}:CookTimerRinging")
      }
      if (wakeLock?.isHeld == false) {
        wakeLock?.acquire(5 * 60 * 1000L)
      }
    }
  }

  private fun releaseWakeLock() {
    runCatching {
      if (wakeLock?.isHeld == true) wakeLock?.release()
    }
  }

  private fun startAudioAndVibration() {
    stopAudioAndVibration()
    runCatching {
      val soundId = CookTimerStore.getSoundId(applicationContext)
      val uri = CookTimerStore.resolveSoundUri(applicationContext, soundId)
      if (uri != null) {
        mediaPlayer = MediaPlayer().apply {
          setDataSource(applicationContext, uri)
          setAudioAttributes(
            AudioAttributes.Builder()
              .setUsage(AudioAttributes.USAGE_ALARM)
              .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
              .build()
          )
          isLooping = true
          prepare()
          start()
        }
      }
    }
    runCatching {
      val pattern = longArrayOf(0, 500, 400, 500, 800)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
        vm.defaultVibrator.vibrate(VibrationEffect.createWaveform(pattern, 0))
      } else {
        @Suppress("DEPRECATION")
        val v = getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          v.vibrate(VibrationEffect.createWaveform(pattern, 0))
        } else {
          @Suppress("DEPRECATION")
          v.vibrate(pattern, 0)
        }
      }
    }
  }

  private fun stopAudioAndVibration() {
    runCatching {
      mediaPlayer?.stop()
      mediaPlayer?.release()
    }
    mediaPlayer = null
    runCatching {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
        vm.defaultVibrator.cancel()
      } else {
        @Suppress("DEPRECATION")
        (getSystemService(Context.VIBRATOR_SERVICE) as Vibrator).cancel()
      }
    }
  }

  companion object {
    const val RINGING_CHANNEL_ID = "cookbook_timer_ringing_v1"
    const val RINGING_NOTIFICATION_ID = 8199
    const val ACTION_START_RINGING = "${pkg}.ACTION_START_COOK_TIMER_RINGING"
    const val ACTION_STOP_RINGING = "${pkg}.ACTION_STOP_COOK_TIMER_RINGING"

    fun startRinging(context: Context, timerId: String) {
      val intent = Intent(context, CookTimerRingingService::class.java).apply {
        action = ACTION_START_RINGING
        putExtra(CookTimerExtras.EXTRA_TIMER_ID, timerId)
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(intent)
      } else {
        context.startService(intent)
      }
    }

    fun stopRinging(context: Context) {
      runCatching {
        context.stopService(Intent(context, CookTimerRingingService::class.java))
      }
    }
  }
}
`;
}

function cookTimerReceiversKotlin(pkg) {
  return `package ${pkg}

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class CookTimerTriggerReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val timerId = intent.getStringExtra(CookTimerExtras.EXTRA_TIMER_ID) ?: return
    val existing = CookTimerStore.getById(context, timerId) ?: return
    if (existing.status != CookTimerRecord.STATUS_RUNNING) return
    CookTimerRingingService.startRinging(context, timerId)
  }
}

class CookTimerActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val timerId = intent.getStringExtra(CookTimerExtras.EXTRA_TIMER_ID) ?: return
    val updated = when (intent.action) {
      CookTimerExtras.ACTION_PAUSE -> {
        val list = CookTimerStore.pause(context, timerId)
        CookTimerScheduler.cancel(context, timerId)
        list
      }
      CookTimerExtras.ACTION_RESUME -> {
        val list = CookTimerStore.resume(context, timerId)
        list.firstOrNull { it.id == timerId }?.let { CookTimerScheduler.schedule(context, it) }
        list
      }
      CookTimerExtras.ACTION_ADD_ONE_MINUTE -> {
        val wasRinging = CookTimerStore.getById(context, timerId)?.status == CookTimerRecord.STATUS_RINGING
        val list = CookTimerStore.addOneMinute(context, timerId)
        if (wasRinging) CookTimerRingingService.stopRinging(context)
        list.firstOrNull { it.id == timerId }?.let {
          if (it.status == CookTimerRecord.STATUS_RUNNING) CookTimerScheduler.schedule(context, it)
        }
        list
      }
      CookTimerExtras.ACTION_DISMISS,
      CookTimerExtras.ACTION_DELETE -> {
        val wasRinging = CookTimerStore.getById(context, timerId)?.status == CookTimerRecord.STATUS_RINGING
        CookTimerScheduler.cancel(context, timerId)
        CookTimerNotifier.cancel(context, timerId)
        if (wasRinging) CookTimerRingingService.stopRinging(context)
        CookTimerStore.remove(context, timerId)
      }
      else -> return
    }
    CookTimerNotifier.sync(context, updated)
    CookTimerModule.emitTimersUpdated(updated)
  }
}

class CookTimerBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == Intent.ACTION_BOOT_COMPLETED || intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) {
      CookTimerScheduler.rescheduleAll(context)
      CookTimerNotifier.sync(context, CookTimerStore.getAll(context))
    }
  }
}
`;
}

function cookTimerModuleKotlin(pkg) {
  return `package ${pkg}

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.uimanager.ViewManager
import android.media.AudioAttributes
import android.media.MediaPlayer
import java.lang.ref.WeakReference

class CookTimerModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  private var previewPlayer: MediaPlayer? = null

  init {
    activeReactContext = WeakReference(reactContext)
  }

  override fun getName(): String = "CookTimerBridge"

  @ReactMethod
  fun addListener(eventName: String) {
    // Required for NativeEventEmitter
  }

  @ReactMethod
  fun removeListeners(count: Int) {
    // Required for NativeEventEmitter
  }

  @ReactMethod
  fun getTimers(promise: Promise) {
    try {
      val timers = CookTimerStore.getAll(reactApplicationContext)
      CookTimerNotifier.sync(reactApplicationContext, timers)
      promise.resolve(CookTimerStore.toJsonString(timers))
    } catch (e: Exception) {
      promise.reject("COOK_TIMER_GET_ERR", e)
    }
  }

  @ReactMethod
  fun startTimer(
    id: String,
    label: String,
    recipeId: String,
    recipeName: String,
    stepIndex: Int,
    durationMs: Double,
    promise: Promise
  ) {
    try {
      val now = System.currentTimeMillis()
      val dur = durationMs.toLong().coerceAtLeast(1000L)
      val rec = CookTimerRecord(
        id = id,
        label = label,
        recipeId = recipeId,
        recipeName = recipeName,
        stepIndex = stepIndex,
        initialDurationMs = dur,
        remainingMs = dur,
        endEpochMs = now + dur,
        status = CookTimerRecord.STATUS_RUNNING,
        createdAt = now
      )
      val updated = CookTimerStore.upsert(reactApplicationContext, rec)
      CookTimerScheduler.schedule(reactApplicationContext, rec)
      CookTimerNotifier.sync(reactApplicationContext, updated)
      promise.resolve(CookTimerStore.toJsonString(updated))
    } catch (e: Exception) {
      promise.reject("COOK_TIMER_START_ERR", e)
    }
  }

  @ReactMethod
  fun pauseTimer(id: String, promise: Promise) {
    try {
      val updated = CookTimerStore.pause(reactApplicationContext, id)
      CookTimerScheduler.cancel(reactApplicationContext, id)
      CookTimerNotifier.sync(reactApplicationContext, updated)
      promise.resolve(CookTimerStore.toJsonString(updated))
    } catch (e: Exception) {
      promise.reject("COOK_TIMER_PAUSE_ERR", e)
    }
  }

  @ReactMethod
  fun resumeTimer(id: String, promise: Promise) {
    try {
      val updated = CookTimerStore.resume(reactApplicationContext, id)
      updated.firstOrNull { it.id == id }?.let { CookTimerScheduler.schedule(reactApplicationContext, it) }
      CookTimerNotifier.sync(reactApplicationContext, updated)
      promise.resolve(CookTimerStore.toJsonString(updated))
    } catch (e: Exception) {
      promise.reject("COOK_TIMER_RESUME_ERR", e)
    }
  }

  @ReactMethod
  fun addOneMinute(id: String, promise: Promise) {
    try {
      val wasRinging = CookTimerStore.getById(reactApplicationContext, id)?.status == CookTimerRecord.STATUS_RINGING
      val updated = CookTimerStore.addOneMinute(reactApplicationContext, id)
      if (wasRinging) CookTimerRingingService.stopRinging(reactApplicationContext)
      updated.firstOrNull { it.id == id }?.let {
        if (it.status == CookTimerRecord.STATUS_RUNNING) CookTimerScheduler.schedule(reactApplicationContext, it)
      }
      CookTimerNotifier.sync(reactApplicationContext, updated)
      promise.resolve(CookTimerStore.toJsonString(updated))
    } catch (e: Exception) {
      promise.reject("COOK_TIMER_ADD1M_ERR", e)
    }
  }

  @ReactMethod
  fun triggerExpired(id: String, promise: Promise) {
    try {
      val existing = CookTimerStore.getById(reactApplicationContext, id)
      if (existing != null && existing.status == CookTimerRecord.STATUS_RUNNING) {
        CookTimerScheduler.cancel(reactApplicationContext, id)
        CookTimerRingingService.startRinging(reactApplicationContext, id)
      }
      promise.resolve(CookTimerStore.toJsonString(CookTimerStore.getAll(reactApplicationContext)))
    } catch (e: Exception) {
      promise.reject("COOK_TIMER_EXPIRE_ERR", e)
    }
  }

  @ReactMethod
  fun dismissTimer(id: String, promise: Promise) {
    try {
      val wasRinging = CookTimerStore.getById(reactApplicationContext, id)?.status == CookTimerRecord.STATUS_RINGING
      CookTimerScheduler.cancel(reactApplicationContext, id)
      CookTimerNotifier.cancel(reactApplicationContext, id)
      if (wasRinging) CookTimerRingingService.stopRinging(reactApplicationContext)
      val updated = CookTimerStore.remove(reactApplicationContext, id)
      CookTimerNotifier.sync(reactApplicationContext, updated)
      promise.resolve(CookTimerStore.toJsonString(updated))
    } catch (e: Exception) {
      promise.reject("COOK_TIMER_DISMISS_ERR", e)
    }
  }

  @ReactMethod
  fun getSoundId(promise: Promise) {
    try {
      promise.resolve(CookTimerStore.getSoundId(reactApplicationContext))
    } catch (e: Exception) {
      promise.reject("COOK_TIMER_SOUND_GET_ERR", e)
    }
  }

  @ReactMethod
  fun setSoundId(soundId: String, promise: Promise) {
    try {
      val saved = CookTimerStore.setSoundId(reactApplicationContext, soundId)
      promise.resolve(saved)
    } catch (e: Exception) {
      promise.reject("COOK_TIMER_SOUND_SET_ERR", e)
    }
  }

  @ReactMethod
  fun previewSound(soundId: String, promise: Promise) {
    try {
      stopPreviewInternal()
      val uri = CookTimerStore.resolveSoundUri(reactApplicationContext, soundId)
      if (uri != null) {
        previewPlayer = MediaPlayer().apply {
          setDataSource(reactApplicationContext, uri)
          setAudioAttributes(
            AudioAttributes.Builder()
              .setUsage(AudioAttributes.USAGE_MEDIA)
              .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
              .build()
          )
          isLooping = false
          setOnCompletionListener { mp ->
            runCatching { mp.release() }
            if (previewPlayer === mp) previewPlayer = null
          }
          prepare()
          start()
        }
      }
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("COOK_TIMER_PREVIEW_ERR", e)
    }
  }

  @ReactMethod
  fun stopPreview(promise: Promise) {
    stopPreviewInternal()
    promise.resolve(true)
  }

  private fun stopPreviewInternal() {
    runCatching {
      previewPlayer?.stop()
      previewPlayer?.release()
    }
    previewPlayer = null
  }

  companion object {
    @Volatile
    private var activeReactContext: WeakReference<ReactApplicationContext>? = null

    fun emitTimersUpdated(timers: List<CookTimerRecord>) {
      val ctx = activeReactContext?.get() ?: return
      if (!ctx.hasActiveReactInstance()) return
      runCatching {
        ctx
          .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
          .emit("CookTimerChanged", CookTimerStore.toJsonString(timers))
      }
    }
  }
}

class CookTimerPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(CookTimerModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}
`;
}

function addUsesPermission(manifest, name) {
  manifest['uses-permission'] = manifest['uses-permission'] || [];
  const exists = manifest['uses-permission'].some((p) => p?.$?.['android:name'] === name);
  if (!exists) {
    manifest['uses-permission'].push({ $: { 'android:name': name } });
  }
}

function withCookTimers(config) {
  const scheme = typeof config.scheme === 'string' ? config.scheme : 'cookbook';

  // 1. Register permissions, service, and receivers in AndroidManifest.xml
  let updated = withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    addUsesPermission(manifest, 'android.permission.FOREGROUND_SERVICE');
    addUsesPermission(manifest, 'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK');
    addUsesPermission(manifest, 'android.permission.WAKE_LOCK');
    addUsesPermission(manifest, 'android.permission.VIBRATE');
    addUsesPermission(manifest, 'android.permission.RECEIVE_BOOT_COMPLETED');
    addUsesPermission(manifest, 'android.permission.SCHEDULE_EXACT_ALARM');
    addUsesPermission(manifest, 'android.permission.USE_EXACT_ALARM');
    addUsesPermission(manifest, 'android.permission.POST_NOTIFICATIONS');
    addUsesPermission(manifest, 'android.permission.POST_PROMOTED_NOTIFICATIONS');

    const app = manifest.application?.[0];
    if (!app) return mod;

    app.service = (app.service || []).filter(
      (s) => s?.$?.['android:name'] !== '.CookTimerRingingService',
    );
    app.service.push({
      $: {
        'android:name': '.CookTimerRingingService',
        'android:exported': 'false',
        'android:foregroundServiceType': 'mediaPlayback',
      },
    });

    app.receiver = (app.receiver || []).filter(
      (r) =>
        ![
          '.CookTimerTriggerReceiver',
          '.CookTimerActionReceiver',
          '.CookTimerBootReceiver',
        ].includes(r?.$?.['android:name']),
    );
    app.receiver.push(
      {
        $: {
          'android:name': '.CookTimerTriggerReceiver',
          'android:exported': 'false',
        },
      },
      {
        $: {
          'android:name': '.CookTimerActionReceiver',
          'android:exported': 'false',
        },
      },
      {
        $: {
          'android:name': '.CookTimerBootReceiver',
          'android:exported': 'true',
        },
        'intent-filter': [
          {
            action: [
              { $: { 'android:name': 'android.intent.action.BOOT_COMPLETED' } },
              { $: { 'android:name': 'android.intent.action.MY_PACKAGE_REPLACED' } },
            ],
          },
        ],
      },
    );

    return mod;
  });

  // 2. Write Kotlin sources + Android RemoteViews resources + Nano Banana icons
  updated = withDangerousMod(updated, [
    'android',
    async (mod) => {
      const pkg = mod.android?.package || 'com.roiguri.cookbook.e2e';
      const platformRoot = mod.modRequest.platformProjectRoot;
      const pkgDir = path.join(platformRoot, 'app/src/main/java', ...pkg.split('.'));
      const resDir = path.join(platformRoot, 'app/src/main/res');
      const drawableDir = path.join(resDir, 'drawable');
      const layoutDir = path.join(resDir, 'layout');
      const valuesDir = path.join(resDir, 'values');
      const valuesNightDir = path.join(resDir, 'values-night');

      [pkgDir, drawableDir, layoutDir, valuesDir, valuesNightDir].forEach((dir) =>
        fs.mkdirSync(dir, { recursive: true }),
      );

      // Copy Nano Banana generated transparent PNGs
      const assetsDir = path.join(mod.modRequest.projectRoot, 'assets');
      const badgeSrc = path.join(assetsDir, 'cook-timer-badge.png');
      const monoSrc = path.join(assetsDir, 'cook-timer-status-mono.png');
      if (fs.existsSync(badgeSrc)) {
        fs.copyFileSync(badgeSrc, path.join(drawableDir, 'ic_cook_timer_badge.png'));
      }
      if (fs.existsSync(monoSrc)) {
        fs.copyFileSync(monoSrc, path.join(drawableDir, 'ic_cook_timer_status.png'));
      }

      // Light & Dark adaptive notification colors
      fs.writeFileSync(
        path.join(valuesDir, 'cook_timer_colors.xml'),
        `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <color name="cook_timer_text_primary">#1F1D18</color>
  <color name="cook_timer_text_secondary">#6B6A63</color>
  <color name="cook_timer_pill_bg">#F6EED6</color>
  <color name="cook_timer_pill_stroke">#4D386641</color>
  <color name="cook_timer_pill_text">#386641</color>
  <color name="cook_timer_stop_bg">#BC4749</color>
  <color name="cook_timer_stop_text">#FFFFFF</color>
</resources>
`,
        'utf8',
      );
      fs.writeFileSync(
        path.join(valuesNightDir, 'cook_timer_colors.xml'),
        `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <color name="cook_timer_text_primary">#F6F4EE</color>
  <color name="cook_timer_text_secondary">#B7BFB2</color>
  <color name="cook_timer_pill_bg">#2E372B</color>
  <color name="cook_timer_pill_stroke">#66A7C957</color>
  <color name="cook_timer_pill_text">#D9EAB3</color>
  <color name="cook_timer_stop_bg">#BC4749</color>
  <color name="cook_timer_stop_text">#FFFFFF</color>
</resources>
`,
        'utf8',
      );

      // Rounded pill button drawables (Google Clock style)
      fs.writeFileSync(
        path.join(drawableDir, 'cook_timer_pill_bg.xml'),
        `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <solid android:color="@color/cook_timer_pill_bg" />
  <stroke android:width="1dp" android:color="@color/cook_timer_pill_stroke" />
  <corners android:radius="999dp" />
</shape>
`,
        'utf8',
      );
      fs.writeFileSync(
        path.join(drawableDir, 'cook_timer_stop_pill_bg.xml'),
        `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <solid android:color="@color/cook_timer_stop_bg" />
  <corners android:radius="999dp" />
</shape>
`,
        'utf8',
      );

      // Active Timer RemoteViews Layout (Big Countdown + Large Pill Buttons, no duplicate app header)
      fs.writeFileSync(
        path.join(layoutDir, 'cook_timer_notification_active.xml'),
        `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
  android:layout_width="match_parent"
  android:layout_height="wrap_content"
  android:orientation="vertical"
  android:layoutDirection="rtl"
  android:paddingTop="2dp"
  android:paddingBottom="2dp">

  <LinearLayout
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    android:orientation="horizontal"
    android:gravity="center_vertical">

    <LinearLayout
      android:layout_width="0dp"
      android:layout_height="wrap_content"
      android:layout_weight="1"
      android:orientation="vertical"
      android:paddingEnd="8dp">

      <TextView
        android:id="@+id/cook_timer_notif_title"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:maxLines="1"
        android:ellipsize="end"
        android:textSize="15sp"
        android:textStyle="bold"
        android:textColor="@color/cook_timer_text_primary" />

      <TextView
        android:id="@+id/cook_timer_notif_subtitle"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:maxLines="1"
        android:ellipsize="end"
        android:visibility="gone"
        android:textSize="12sp"
        android:textColor="@color/cook_timer_text_secondary" />
    </LinearLayout>

    <Chronometer
      android:id="@+id/cook_timer_chrono"
      android:layout_width="wrap_content"
      android:layout_height="wrap_content"
      android:textSize="28sp"
      android:textStyle="bold"
      android:textColor="@color/cook_timer_text_primary" />

    <TextView
      android:id="@+id/cook_timer_paused_time"
      android:layout_width="wrap_content"
      android:layout_height="wrap_content"
      android:visibility="gone"
      android:textSize="28sp"
      android:textStyle="bold"
      android:textColor="@color/cook_timer_text_secondary" />
  </LinearLayout>

  <LinearLayout
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    android:orientation="horizontal"
    android:layout_marginTop="10dp">

    <TextView
      android:id="@+id/cook_timer_btn_toggle"
      android:layout_width="0dp"
      android:layout_height="38dp"
      android:layout_weight="1"
      android:gravity="center"
      android:background="@drawable/cook_timer_pill_bg"
      android:text="השהה"
      android:textSize="14sp"
      android:textStyle="bold"
      android:textColor="@color/cook_timer_pill_text" />

    <TextView
      android:id="@+id/cook_timer_btn_add1m"
      android:layout_width="0dp"
      android:layout_height="38dp"
      android:layout_weight="1"
      android:layout_marginStart="8dp"
      android:gravity="center"
      android:background="@drawable/cook_timer_pill_bg"
      android:text="+1 דק׳"
      android:textSize="14sp"
      android:textStyle="bold"
      android:textColor="@color/cook_timer_pill_text" />

    <TextView
      android:id="@+id/cook_timer_btn_delete"
      android:layout_width="38dp"
      android:layout_height="38dp"
      android:layout_marginStart="8dp"
      android:gravity="center"
      android:background="@drawable/cook_timer_pill_bg"
      android:text="✕"
      android:textSize="14sp"
      android:textStyle="bold"
      android:textColor="@color/cook_timer_text_secondary" />
  </LinearLayout>
</LinearLayout>
`,
        'utf8',
      );

      // Ringing Timer RemoteViews Layout (no duplicate app header)
      fs.writeFileSync(
        path.join(layoutDir, 'cook_timer_notification_ringing.xml'),
        `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
  android:layout_width="match_parent"
  android:layout_height="wrap_content"
  android:orientation="vertical"
  android:layoutDirection="rtl"
  android:paddingTop="2dp"
  android:paddingBottom="2dp">

  <LinearLayout
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    android:orientation="horizontal"
    android:gravity="center_vertical">

    <LinearLayout
      android:layout_width="0dp"
      android:layout_height="wrap_content"
      android:layout_weight="1"
      android:orientation="vertical"
      android:paddingEnd="8dp">

      <TextView
        android:layout_width="wrap_content"
        android:layout_height="wrap_content"
        android:text="הזמן נגמר!"
        android:textSize="12sp"
        android:textStyle="bold"
        android:textColor="@color/cook_timer_stop_bg" />

      <TextView
        android:id="@+id/cook_timer_ring_title"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:maxLines="1"
        android:ellipsize="end"
        android:textSize="15sp"
        android:textStyle="bold"
        android:textColor="@color/cook_timer_text_primary" />
    </LinearLayout>

    <TextView
      android:layout_width="wrap_content"
      android:layout_height="wrap_content"
      android:text="00:00"
      android:textSize="28sp"
      android:textStyle="bold"
      android:textColor="@color/cook_timer_stop_bg" />
  </LinearLayout>

  <LinearLayout
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    android:orientation="horizontal"
    android:layout_marginTop="10dp">

    <TextView
      android:id="@+id/cook_timer_ring_stop"
      android:layout_width="0dp"
      android:layout_height="40dp"
      android:layout_weight="1"
      android:gravity="center"
      android:background="@drawable/cook_timer_stop_pill_bg"
      android:text="עצור"
      android:textSize="15sp"
      android:textStyle="bold"
      android:textColor="@color/cook_timer_stop_text" />

    <TextView
      android:id="@+id/cook_timer_ring_add1m"
      android:layout_width="0dp"
      android:layout_height="40dp"
      android:layout_weight="1"
      android:layout_marginStart="8dp"
      android:gravity="center"
      android:background="@drawable/cook_timer_pill_bg"
      android:text="+1 דק׳"
      android:textSize="15sp"
      android:textStyle="bold"
      android:textColor="@color/cook_timer_pill_text" />
  </LinearLayout>
</LinearLayout>
`,
        'utf8',
      );

      fs.writeFileSync(path.join(pkgDir, 'CookTimerStore.kt'), cookTimerStoreKotlin(pkg), 'utf8');
      fs.writeFileSync(
        path.join(pkgDir, 'CookTimerScheduler.kt'),
        cookTimerSchedulerKotlin(pkg),
        'utf8',
      );
      fs.writeFileSync(
        path.join(pkgDir, 'CookTimerNotifier.kt'),
        cookTimerNotifierKotlin(pkg, scheme),
        'utf8',
      );
      fs.writeFileSync(
        path.join(pkgDir, 'CookTimerRingingService.kt'),
        cookTimerRingingServiceKotlin(pkg, scheme),
        'utf8',
      );
      fs.writeFileSync(
        path.join(pkgDir, 'CookTimerReceivers.kt'),
        cookTimerReceiversKotlin(pkg),
        'utf8',
      );
      fs.writeFileSync(path.join(pkgDir, 'CookTimerModule.kt'), cookTimerModuleKotlin(pkg), 'utf8');

      // Copy kitchen-themed timer WAV sounds into res/raw/
      const rawDir = path.join(
        mod.modRequest.projectRoot,
        'android',
        'app',
        'src',
        'main',
        'res',
        'raw',
      );
      fs.mkdirSync(rawDir, { recursive: true });
      const soundsDir = path.join(mod.modRequest.projectRoot, 'assets', 'sounds');
      for (const fileName of [
        'cook_timer_oven_ding.wav',
        'cook_timer_kitchen_marimba.wav',
        'cook_timer_retro_egg_timer.wav',
        'cook_timer_ceramic_chime.wav',
      ]) {
        const src = path.join(soundsDir, fileName);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, path.join(rawDir, fileName));
        }
      }
      return mod;
    },
  ]);

  // 3. Register CookTimerPackage() in MainApplication.kt
  updated = withMainApplication(updated, (mod) => {
    let contents = mod.modResults.contents;
    if (!contents.includes('CookTimerPackage()')) {
      contents = contents.replace(
        'return packages',
        'packages.add(CookTimerPackage())\n            return packages',
      );
    }
    mod.modResults.contents = contents;
    return mod;
  });

  return updated;
}

module.exports = { withCookTimers };
