package expo.modules.dantemediaengine

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import org.json.JSONObject
import java.io.File

class DanteExportService : Service() {
  private var wakeLock: PowerManager.WakeLock? = null
  private var worker: Thread? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onDestroy() {
    stopForegroundAndCleanup()
    super.onDestroy()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_CANCEL -> {
        ExportEngine.cancel()
        stopForegroundAndCleanup()
        stopSelf()
        return START_NOT_STICKY
      }
      else -> {
        val requestPath = intent?.getStringExtra(EXTRA_REQUEST_PATH)
        if (requestPath.isNullOrBlank()) {
          stopSelf()
          return START_NOT_STICKY
        }
        if (worker?.isAlive == true) {
          return START_STICKY
        }
        startInForeground(0, "Menyiapkan ekspor video…")
        acquireWakeLock()
        worker = Thread {
          runExport(requestPath)
        }.also { it.start() }
      }
    }
    return START_STICKY
  }

  private fun runExport(requestPath: String) {
    try {
      val requestJson = File(requestPath).readText()
      val request = JSONObject(requestJson)
      ExportCheckpointStore.persist(
        request.getString("outputPath"),
        JSONObject()
          .put("status", "running")
          .put("message", "Ekspor latar belakang dimulai.")
          .put("outputPath", request.getString("outputPath"))
          .put("requestPath", requestPath)
      )
      ExportEngine.start(applicationContext, requestJson)
      while (true) {
        val snapshot = ExportEngine.poll()
        val percent = ((snapshot.progress * 100).toInt()).coerceIn(0, 100)
        startInForeground(percent, "Mengekspor video… $percent%")
          if (snapshot.status != "running") {
          if (snapshot.status != "completed") {
            val recovered = try {
              startInForeground(percent, "Memulihkan segmen yang selesai…")
              SegmentExportEngine.prepareSegments(applicationContext, requestJson)
              SegmentExportEngine.concatIfComplete(applicationContext, requestJson)
            } catch (_: Exception) {
              null
            }
            if (recovered != null) {
              ExportEngine.markCompleted(recovered)
              try {
                GalleryPublisher.publishMp4(applicationContext, recovered, request.optString("displayName", "DanteCut.mp4"))
              } catch (_: Exception) {
              }
              startInForeground(100, "Ekspor dipulihkan dari segmen")
              break
            }
          }
          if (snapshot.status == "completed") {
            val output = snapshot.outputPath ?: request.getString("outputPath")
            try {
              GalleryPublisher.publishMp4(applicationContext, output, request.optString("displayName", "DanteCut.mp4"))
            } catch (_: Exception) {
              // Gallery publish is retried from JS if needed.
            }
            ExportCheckpointStore.persist(
              request.getString("outputPath"),
              JSONObject().put("status", "completed").put("message", "Ekspor selesai dan disimpan ke Movies/DanteCut.")
            )
            startInForeground(100, "Ekspor selesai")
          } else if (snapshot.status == "cancelled") {
            ExportCheckpointStore.persist(
              request.getString("outputPath"),
              JSONObject().put("status", "cancelled").put("message", "Ekspor dibatalkan. Segmen yang selesai tetap tersimpan.")
            )
          } else {
            ExportCheckpointStore.persist(
              request.getString("outputPath"),
              JSONObject().put("status", "failed").put("message", snapshot.error ?: "Ekspor gagal")
            )
          }
          break
        }
        Thread.sleep(400)
      }
    } catch (error: Exception) {
      ExportEngine.fail(error.message ?: "Ekspor latar belakang gagal")
    } finally {
      stopForegroundAndCleanup()
      stopSelf()
    }
  }

  private fun startInForeground(progress: Int, text: String) {
    ensureChannel()
    val cancelIntent = PendingIntent.getService(
      this,
      2,
      Intent(this, DanteExportService::class.java).setAction(ACTION_CANCEL),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val builder = if (Build.VERSION.SDK_INT >= 26) {
      Notification.Builder(this, CHANNEL_ID)
    } else {
      Notification.Builder(this)
    }
    val notification: Notification = builder
      .setContentTitle("Ekspor Video Dante Cut")
      .setContentText(text)
      .setSmallIcon(android.R.drawable.stat_sys_upload)
      .setOngoing(progress < 100)
      .setOnlyAlertOnce(true)
      .setProgress(100, progress, progress <= 0)
      .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Batalkan", cancelIntent)
      .build()
    if (Build.VERSION.SDK_INT >= 35) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROCESSING)
    } else if (Build.VERSION.SDK_INT >= 29) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
  }

  private fun ensureChannel() {
    if (Build.VERSION.SDK_INT >= 26) {
      val manager = getSystemService(NotificationManager::class.java)
      val channel = NotificationChannel(CHANNEL_ID, "Ekspor Video Dante Cut", NotificationManager.IMPORTANCE_LOW)
      channel.description = "Progres ekspor video Dante Cut"
      manager.createNotificationChannel(channel)
    }
  }

  private fun acquireWakeLock() {
    val power = getSystemService(Context.POWER_SERVICE) as PowerManager
    wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "dantecut:export").apply {
      setReferenceCounted(false)
      acquire(60 * 60 * 1000L)
    }
  }

  private fun stopForegroundAndCleanup() {
    try {
      wakeLock?.let { if (it.isHeld) it.release() }
    } catch (_: Exception) {
    }
    wakeLock = null
    stopForeground(STOP_FOREGROUND_REMOVE)
  }

  companion object {
    const val CHANNEL_ID = "dante_export"
    const val CHANNEL_NAME = "Ekspor Video Dante Cut"
    const val ACTION_START = "expo.modules.dantemediaengine.EXPORT_START"
    const val ACTION_CANCEL = "expo.modules.dantemediaengine.EXPORT_CANCEL"
    const val EXTRA_REQUEST_PATH = "requestPath"
    const val NOTIFICATION_ID = 2401

    fun start(context: Context, requestJson: String): ExportProgressRecord {
      val requestFile = File(context.cacheDir, "dante_cache/export-request.json")
      requestFile.parentFile?.mkdirs()
      requestFile.writeText(requestJson)
      val intent = Intent(context, DanteExportService::class.java)
        .setAction(ACTION_START)
        .putExtra(EXTRA_REQUEST_PATH, requestFile.absolutePath)
      val output = JSONObject(requestJson).optString("outputPath")
      ExportEngine.markRunning(output)
      if (Build.VERSION.SDK_INT >= 26) {
        context.startForegroundService(intent)
      } else {
        context.startService(intent)
      }
      return ExportProgressRecord(status = "running", progress = 0.0, outputPath = output, error = null)
    }

    fun cancel(context: Context): ExportProgressRecord {
      context.startService(Intent(context, DanteExportService::class.java).setAction(ACTION_CANCEL))
      return ExportEngine.cancel()
    }
  }
}
