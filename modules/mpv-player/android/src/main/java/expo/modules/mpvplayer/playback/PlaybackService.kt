package expo.modules.mpvplayer.playback

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.annotation.VisibleForTesting
import androidx.core.content.ContextCompat

/**
 * The media playback foreground service that keeps a video player audible with the screen off. The
 * current player's [MediaPlaybackController] owns the session and the notification; this only puts it
 * in the foreground, from that controller's start to its release.
 */
class PlaybackService : Service() {

    companion object {
        private const val TAG = "PlaybackService"

        const val CHANNEL_ID = "streamyfin_video_playback"
        private const val NOTIFICATION_ID = 0x5F1D

        private const val ACTION_START = "expo.modules.mpvplayer.playback.START"
        const val ACTION_PLAY = "expo.modules.mpvplayer.playback.PLAY"
        const val ACTION_PAUSE = "expo.modules.mpvplayer.playback.PAUSE"
        const val ACTION_REWIND = "expo.modules.mpvplayer.playback.REWIND"
        const val ACTION_FORWARD = "expo.modules.mpvplayer.playback.FORWARD"

        @Volatile private var owner: MediaPlaybackController? = null
        @Volatile private var running = false
        // A start not answered yet: stopping now would kill the process, so onStartCommand answers and stops.
        @Volatile private var startPending = false

        fun attach(context: Context, controller: MediaPlaybackController) {
            owner = controller
            // A handover, maybe with the screen off: take over the notification; a background start is refused.
            if (running) {
                refresh(context, controller)
                return
            }
            val intent = Intent(context, PlaybackService::class.java).setAction(ACTION_START)
            try {
                startPending = true
                ContextCompat.startForegroundService(context, intent)
            } catch (e: Exception) {
                startPending = false
                // Not visible (ForegroundServiceStartNotAllowedException): only the background protection is lost.
                Log.w(TAG, "Could not start the playback service: ${e.message}")
            }
        }

        /** Retries a start refused in the background; never takes the service from another player. */
        fun ensureStarted(context: Context, controller: MediaPlaybackController) {
            if (running || startPending) return
            if (owner != null && owner !== controller) return
            attach(context, controller)
        }

        fun refresh(context: Context, controller: MediaPlaybackController) {
            if (owner !== controller || !running) return
            try {
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                nm.notify(NOTIFICATION_ID, controller.buildNotification(context))
            } catch (e: Exception) {
                Log.w(TAG, "Could not update the playback notification: ${e.message}")
            }
        }

        fun detach(context: Context, controller: MediaPlaybackController) {
            if (owner !== controller) return
            owner = null
            // The next owner starts it again rather than post to one going away.
            running = false
            if (startPending) return
            context.stopService(Intent(context, PlaybackService::class.java))
        }

        /** Forgets the owner and the start state, which outlive one test. */
        @VisibleForTesting
        internal fun resetForTests() {
            owner = null
            running = false
            startPending = false
        }

        fun ensureChannel(context: Context) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (nm.getNotificationChannel(CHANNEL_ID) != null) return
            val channel = NotificationChannel(CHANNEL_ID, "Video playback", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Controls for the video that is playing"
                setShowBadge(false)
            }
            nm.createNotificationChannel(channel)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startPending = false
        val controller = owner
        // startForeground() first, even when about to stop: an unanswered start kills the process.
        val notification = controller?.buildNotification(this) ?: placeholderNotification()
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
            running = controller != null
        } catch (e: Exception) {
            Log.w(TAG, "startForeground refused: ${e.message}")
        }

        if (controller == null) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (intent?.action != ACTION_START) controller.handleAction(intent?.action)
        return START_NOT_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        owner?.onTaskRemoved()
        // Nothing may post to a service on its way out: a refresh would leave a plain notification
        // nothing cancels. An unanswered start is stopped in onStartCommand instead.
        running = false
        if (!startPending) stopSelf()
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        running = false
        super.onDestroy()
    }

    private fun placeholderNotification(): Notification {
        ensureChannel(this)
        return Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle("Streamyfin")
            .build()
    }
}
