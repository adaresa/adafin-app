package expo.modules.mpvplayer.nativeplayer

import android.app.Activity
import android.app.PictureInPictureParams
import android.content.pm.PackageManager
import expo.modules.mpvplayer.nativeplayer.engine.ChromeEngine
import expo.modules.mpvplayer.nativeplayer.engine.RecordingLocalEngine
import expo.modules.mpvplayer.nativeplayer.engine.RemoteOnlyEngine
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

// The picture in picture paths read the device alone, past the capabilities: with a remote engine,
// leaving the app floated a window with nothing to show.
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class NativePlayerSessionPiPTest {
    class PiPRecordingActivity : Activity() {
        var paramsSet = 0
        override fun setPictureInPictureParams(params: PictureInPictureParams) {
            paramsSet++
        }
    }

    private lateinit var activity: PiPRecordingActivity

    // As present() does: the engine first, then the capabilities from the device.
    private fun session(engine: ChromeEngine): NativePlayerSession {
        shadowOf(RuntimeEnvironment.getApplication().packageManager)
            .setSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE, true)
        activity = Robolectric.buildActivity(PiPRecordingActivity::class.java).setup().get()
        val session = NativePlayerSession(emit = { _, _ -> }, onTornDown = {}, presenterProvider = { activity })
        NativePlayerSession::class.java.getDeclaredField("hostActivity")
            .apply { isAccessible = true }.set(session, activity)
        session.viewModel.engine = engine
        session.viewModel.applyCapabilities(pictureInPictureSupported = session.isPiPSupported())
        return session
    }

    private fun NativePlayerSession.updatePiPParams(isPlaying: Boolean) {
        NativePlayerSession::class.java
            .getDeclaredMethod("updatePiPParams", Boolean::class.javaPrimitiveType)
            .apply { isAccessible = true }.invoke(this, isPlaying)
    }

    @Test
    fun aLocalEngineSetsThePictureInPictureButtons() {
        session(RecordingLocalEngine()).updatePiPParams(isPlaying = true)
        assertEquals(1, activity.paramsSet)
    }

    @Test
    fun aRemoteEngineArmsNoAutoEnter() {
        session(RemoteOnlyEngine()).updatePiPParams(isPlaying = true)
        assertEquals(0, activity.paramsSet)
    }
}
