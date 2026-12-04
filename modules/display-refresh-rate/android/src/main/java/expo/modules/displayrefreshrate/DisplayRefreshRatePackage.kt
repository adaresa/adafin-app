package expo.modules.displayrefreshrate

import android.app.Activity
import android.app.UiModeManager
import android.content.Context
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.util.Log
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener

/**
 * Asks for the fastest refresh rate: some skins (OxygenOS) run an app at 60 Hz unless it asks. A window
 * preference, not a lock; battery saver still wins. TVs are left alone: the player sets their mode.
 */
class DisplayRefreshRatePackage : Package {
    override fun createReactActivityLifecycleListeners(
        activityContext: Context,
    ): List<ReactActivityLifecycleListener> = listOf(Listener)

    private object Listener : ReactActivityLifecycleListener {
        override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return
            val uiMode = activity.getSystemService(Context.UI_MODE_SERVICE) as? UiModeManager
            if (uiMode?.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION) return
            try {
                val display = activity.display ?: return
                val info = { m: android.view.Display.Mode ->
                    ModeInfo(m.modeId, m.physicalWidth, m.physicalHeight, m.refreshRate)
                }
                val fastest = fastestModeAtSameResolution(
                    info(display.mode),
                    display.supportedModes.map(info),
                ) ?: return
                val attributes = activity.window.attributes
                attributes.preferredDisplayModeId = fastest.id
                activity.window.attributes = attributes
            } catch (e: RuntimeException) {
                Log.w("DisplayRefreshRate", "Could not ask for the fastest refresh rate", e)
            }
        }
    }
}
