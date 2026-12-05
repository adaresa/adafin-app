package expo.modules.mpvplayer.cast

import android.content.Context
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import expo.modules.mpvplayer.DeviceKind

/** False on Android TV (which links the SDK anyway) and without Play Services. */
object CastSupport {
    fun playServicesState(context: Context): Int =
        GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context)

    fun isAvailable(context: Context): Boolean =
        !DeviceKind.isTelevision(context) && playServicesState(context) == ConnectionResult.SUCCESS
}
