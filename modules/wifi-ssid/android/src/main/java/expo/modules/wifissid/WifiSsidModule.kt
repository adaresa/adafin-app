package expo.modules.wifissid

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.wifi.WifiInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.provider.Settings
import android.util.Log
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class WifiSsidModule : Module() {
  companion object {
    private const val TAG = "WifiSsid"
    private const val UNKNOWN_SSID = "<unknown ssid>"
  }

  private val context
    get() = requireNotNull(appContext.reactContext)

  override fun definition() = ModuleDefinition {
    Name("WifiSsid")

    AsyncFunction("getSSID") {
      val (ssid, connectedToWifi) = readWifi()
      mapOf(
        "ssid" to ssid,
        "connectedToWifi" to connectedToWifi,
      )
    }

    Function("getSSIDSync") {
      val (ssid, connectedToWifi) = readWifi()
      mapOf(
        "ssid" to ssid,
        "connectedToWifi" to connectedToWifi,
      )
    }

    Function("openLocationSettings") {
      openLocationSettings()
    }
  }

  /** Connected with a null SSID means the OS withholds the name, typically with Location off. */
  private fun readWifi(): Pair<String?, Boolean> {
    val androidContext = context.applicationContext
    var connectedToWifi = false
    var ssid: String? = null

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      try {
        val cm = androidContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        val caps = cm?.let { manager ->
          manager.activeNetwork?.let { net -> manager.getNetworkCapabilities(net) }
        }
        connectedToWifi = caps?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true
        if (hasFineLocationPermission()) {
          ssid = (caps?.transportInfo as? WifiInfo)?.ssid?.sanitize()
        }
      } catch (e: Exception) {
        Log.e(TAG, "Error reading Wi-Fi via ConnectivityManager", e)
      }
    } else {
      // Before Q there is no transportInfo: the legacy active-network API tells a Wi-Fi connection.
      try {
        val cm = androidContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        @Suppress("DEPRECATION")
        connectedToWifi = cm?.activeNetworkInfo?.type == ConnectivityManager.TYPE_WIFI
      } catch (e: Exception) {
        Log.e(TAG, "Error reading Wi-Fi via ConnectivityManager (legacy)", e)
      }
    }

    if (ssid == null && hasFineLocationPermission()) {
      try {
        val wm = androidContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
        @Suppress("DEPRECATION")
        ssid = wm?.connectionInfo?.ssid?.sanitize()
      } catch (e: Exception) {
        Log.e(TAG, "Error reading SSID via WifiManager", e)
      }
    }

    return Pair(ssid, connectedToWifi)
  }

  private fun openLocationSettings() {
    try {
      val intent = Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      context.applicationContext.startActivity(intent)
    } catch (e: Exception) {
      Log.e(TAG, "Unable to open Location settings", e)
    }
  }

  private fun hasFineLocationPermission(): Boolean =
    context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) ==
      PackageManager.PERMISSION_GRANTED

  private fun String.sanitize(): String? {
    val cleaned = trim('"')
    return if (cleaned.isBlank() || cleaned == UNKNOWN_SSID) null else cleaned
  }
}
