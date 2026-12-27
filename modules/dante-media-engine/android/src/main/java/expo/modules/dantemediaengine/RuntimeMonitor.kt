package expo.modules.dantemediaengine

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.os.PowerManager

internal object RuntimeMonitor {
  fun snapshot(context: Context): RuntimeSnapshotRecord {
    val activityManager = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
    val memoryInfo = ActivityManager.MemoryInfo()
    activityManager.getMemoryInfo(memoryInfo)

    val runtime = Runtime.getRuntime()
    val thermalStatus: Int?
    val thermalLabel: String?
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      val powerManager = context.getSystemService(Context.POWER_SERVICE) as PowerManager
      thermalStatus = powerManager.currentThermalStatus
      thermalLabel = thermalLabel(thermalStatus)
    } else {
      thermalStatus = null
      thermalLabel = null
    }

    return RuntimeSnapshotRecord(
      availMemBytes = memoryInfo.availMem,
      totalMemBytes = memoryInfo.totalMem,
      lowMemory = memoryInfo.lowMemory,
      thresholdBytes = memoryInfo.threshold,
      runtimeMaxMemoryBytes = runtime.maxMemory(),
      runtimeTotalMemoryBytes = runtime.totalMemory(),
      runtimeFreeMemoryBytes = runtime.freeMemory(),
      thermalStatus = thermalStatus,
      thermalStatusLabel = thermalLabel
    )
  }

  private fun thermalLabel(status: Int): String {
    return when (status) {
      PowerManager.THERMAL_STATUS_NONE -> "none"
      PowerManager.THERMAL_STATUS_LIGHT -> "light"
      PowerManager.THERMAL_STATUS_MODERATE -> "moderate"
      PowerManager.THERMAL_STATUS_SEVERE -> "severe"
      PowerManager.THERMAL_STATUS_CRITICAL -> "critical"
      PowerManager.THERMAL_STATUS_EMERGENCY -> "emergency"
      PowerManager.THERMAL_STATUS_SHUTDOWN -> "shutdown"
      else -> "unknown"
    }
  }
}
