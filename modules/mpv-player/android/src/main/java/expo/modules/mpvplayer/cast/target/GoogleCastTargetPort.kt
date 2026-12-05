package expo.modules.mpvplayer.cast.target

import android.content.Context
import android.util.Log
import androidx.annotation.MainThread
import androidx.mediarouter.media.MediaRouter
import com.google.android.gms.cast.Cast
import com.google.android.gms.cast.CastDevice
import com.google.android.gms.cast.framework.CastContext
import com.google.android.gms.cast.framework.CastSession
import com.google.android.gms.cast.framework.SessionManagerListener
import com.google.android.gms.cast.framework.media.RemoteMediaClient
import expo.modules.mpvplayer.cast.CastMapping
import expo.modules.mpvplayer.cast.engine.mainLooperSchedule
import kotlin.math.roundToInt

/** A Cast route as the port uses it: the receiver it reaches, whether MediaRouter takes it now, and how to select it. */
internal class CastRoute(val device: TargetDevice, val enabled: Boolean = true, val select: () -> Unit)

/** The SDK's current session when the port starts: connected, or still connecting. */
internal class RunningSession(val device: TargetDevice?, val connected: Boolean)

/** The Cast SDK as the hub sees it, its calls as functions a test can stand in for; [of] wires the real ones. Main thread only. */
internal class GoogleCastTargetPort(
    private val routes: () -> List<CastRoute>,
    private val runningSession: () -> RunningSession?,
    private val endSession: (stopPlayback: Boolean) -> Unit,
    private val unselectRoute: () -> Unit,
    private val watchSessions: (((String, TargetDevice?, String?, Int?) -> Unit)?) -> Unit,
    private val watchRoutes: ((() -> Unit)?) -> Unit,
    /** The main loop, for what must wait until the SDK's current callback is done. */
    private val schedule: (Long, () -> Unit) -> (() -> Unit),
    /** The current session's receiver volume and mute, null without a session. */
    private val sessionVolume: () -> Pair<Double, Boolean>?,
    private val setSessionVolume: (Double) -> Unit,
    private val setSessionMuted: (Boolean) -> Unit,
    private val watchVolume: (((Double, Boolean) -> Unit)?) -> Unit,
    /** The device itself is muted, apart from its stream (another sender did it). */
    private val deviceMuted: () -> Boolean,
) : TargetPort {
    private var events: TargetPortEvents? = null
    private var discovering = false
    // The receiver a switch leaves, until its session ends, and the one asked back meanwhile: selected on
    // the loop turn after that end, or the SDK's cleanup selects the default route over it.
    private var leaving: TargetDevice? = null
    private var afterLeaving: TargetDevice? = null
    // A session ended before it was up (a launch, a resume), reported ended to the hub at once. Ending it then
    // reaches no receiver, so it is ended once up; its events stay away from the hub until then.
    private var endedEarly: EndedEarly? = null

    /** [stopWhenUp] is the stop asked, null once none is due. */
    private class EndedEarly(val device: TargetDevice, var stopWhenUp: Boolean?)

    override fun start(events: TargetPortEvents) {
        this.events = events
        watchSessions { event, device, error, code ->
            if (!endedEarlyEvent(event, device)) {
                this.events?.sessionEvent(event, device, error, code)
                // The receiver's volume: read once up, then followed.
                if (event == "started" || event == "resumed") reportVolume()
            }
            sessionChanged(event, device)
        }
        watchVolume { level, muted -> this.events?.volumeChanged(level, muted, deviceMuted()) }
        // A session from before the port (a JS reload, the SDK's reconnection at launch).
        runningSession()?.let { session ->
            events.sessionEvent(if (session.connected) "resumed" else "resuming", session.device, null)
            reportVolume()
        }
    }

    private fun reportVolume() {
        sessionVolume()?.let { (level, muted) -> events?.volumeChanged(level, muted, deviceMuted()) }
    }

    override fun setVolume(level: Double) = setSessionVolume(level)

    override fun setMuted(muted: Boolean) = setSessionMuted(muted)

    override fun stop() {
        leaving = null
        afterLeaving = null
        endedEarly = null
        stopDiscovery()
        watchSessions(null)
        watchVolume(null)
        events = null
    }

    override fun devices(): List<TargetDevice> = routes().map { it.device }

    override fun startDiscovery() {
        if (discovering) return
        discovering = true
        watchRoutes { events?.devicesChanged(devices()) }
        events?.devicesChanged(devices())
    }

    override fun stopDiscovery() {
        if (!discovering) return
        discovering = false
        watchRoutes(null)
    }

    override fun connect(device: TargetDevice) {
        endedEarly?.takeIf { it.device.id == device.id }?.let { early ->
            // Before it was up the session goes on; while it is being ended, it is selected again after, as a switch back.
            if (early.stopWhenUp != null) endedEarly = null else leaving = early.device
        }
        if (device.id == leaving?.id) {
            afterLeaving = device
            return
        }
        afterLeaving = null
        select(device, from = runningSession()?.device?.takeIf { it.id != device.id })
    }

    // [from] is the receiver a switch leaves, recorded only once this route can be selected.
    private fun select(device: TargetDevice, from: TargetDevice? = null) {
        val route = routes().firstOrNull { it.device.id == device.id }
        if (route == null) {
            events?.sessionEvent("startFailed", device, RECEIVER_GONE)
            return
        }
        // MediaRouter ignores a disabled route's select(), so no session event would ever come.
        if (!route.enabled) {
            events?.sessionEvent("startFailed", device, RECEIVER_BUSY)
            return
        }
        from?.let { leaving = it }
        // Another receiver's route ends the early-ended session itself: no stop is due.
        endedEarly?.takeIf { it.device.id != device.id }?.stopWhenUp = null
        // The session manager follows the route, ending a session on another one first.
        route.select()
    }

    override fun disconnect(stopPlayback: Boolean) {
        afterLeaving = null
        val session = runningSession()
        // Not up: a launch, or a suspended session reconnecting.
        val notUp = session?.device?.takeIf { !session.connected }
        if (notUp != null) {
            // A switch from it selected the next route: let go, or the SDK starts that receiver after the user left.
            if (leaving != null) unselectRoute()
            endedEarly = EndedEarly(notUp, stopPlayback)
            events?.sessionEvent("ended", notUp, null)
            return
        }
        if (session != null) {
            endSession(stopPlayback)
            return
        }
        // Asked before the SDK started a session: nothing would end, so the request ends here.
        unselectRoute()
        events?.sessionEvent("ended", null, null)
    }

    // Whether the event is the early-ended session's; once it is up, it is ended with the stop asked.
    private fun endedEarlyEvent(event: String, device: TargetDevice?): Boolean {
        val early = endedEarly ?: return false
        if (device != null && device.id != early.device.id) return false
        when (event) {
            "started", "resumed" -> early.stopWhenUp?.let { stop ->
                early.stopWhenUp = null
                endSession(stop)
            }
            "ended", "startFailed" -> endedEarly = null
        }
        return true
    }

    private fun sessionChanged(event: String, device: TargetDevice?) {
        val left = leaving ?: return
        if (event != "ended" && event != "startFailed") return
        if (device != null && device.id != left.id) return
        leaving = null
        if (afterLeaving == null) return
        // A disconnect meanwhile drops the request: it clears afterLeaving before this runs.
        schedule(0) {
            val next = afterLeaving ?: return@schedule
            afterLeaving = null
            select(next)
        }
    }

    companion object {
        const val RECEIVER_GONE = "The receiver is no longer on the network"
        const val RECEIVER_BUSY = "The receiver cannot take a session now"

        private const val TAG = "GoogleCastTargetPort"

        fun device(device: CastDevice?): TargetDevice? =
            device?.let { device(it.deviceId, it.friendlyName, it.modelName, it.hasCapability(CastDevice.CAPABILITY_VIDEO_OUT)) }

        fun device(id: String, name: String?, model: String?, videoOut: Boolean) = TargetDevice(id, name ?: "", model, videoOut)

        /** The selected route's volume step closest to [level]: MediaRouter counts in steps, 20 on a Chromecast. */
        fun routeStep(level: Double, max: Int) = (level.coerceIn(0.0, 1.0) * max).roundToInt()

        /** The step to ask a route for, or none on a route that reports no maximum: MediaRouter allows it. */
        fun volumeRequest(level: Double, max: Int): Int? = if (max > 0) routeStep(level, max) else null

        /** The app mutes the playing stream; another sender may have muted the device itself. */
        fun receiverMuted(device: Boolean, stream: Boolean?) = device || stream == true

        /**
         * The receiver's level, or none on a route MediaRouter marks fixed: a Google TV whose sound the TV sets
         * through HDMI-CEC reports 0 there, which is no level a sender can set.
         */
        fun reportedLevel(level: Double, muted: Boolean, volumeHandling: Int?): Pair<Double, Boolean>? =
            if (volumeHandling == MediaRouter.RouteInfo.PLAYBACK_VOLUME_FIXED) null else level to muted

        /** The route of the session's receiver, by its device id: on a switch the selected route is the next one. */
        fun <R> sessionRoute(sessionDeviceId: String?, routes: List<Pair<String?, R>>): R? =
            sessionDeviceId?.let { id -> routes.firstOrNull { it.first == id }?.second }

        @MainThread
        fun of(context: Context, cast: CastContext): GoogleCastTargetPort {
            val router = MediaRouter.getInstance(context.applicationContext)
            val sessions = cast.sessionManager
            var sessionListener: SessionManagerListener<CastSession>? = null
            var routerCallback: MediaRouter.Callback? = null
            var volumeRelay: ((Double, Boolean) -> Unit)? = null
            // Never CastSession.setVolume or setMute: the session stops following the receiver. The level goes
            // through the route of the session's own receiver (a switch selects the next route early), and the
            // app mutes the stream, the route having no mute.
            fun sessionCastRoute(): MediaRouter.RouteInfo? {
                val selector = cast.mergedSelector ?: return null
                // A route with no maximum stays: a fixed one still has to hide its level.
                val routes = router.routes
                    .filter { it.matchesSelector(selector) }
                    .map { CastDevice.getFromBundle(it.extras)?.deviceId to it }
                return sessionRoute(sessions.currentCastSession?.castDevice?.deviceId, routes)
            }
            // Variable from the session's start on a Chromecast, fixed for good on a Google TV whose sound the TV sets.
            fun levelOf(session: CastSession) =
                reportedLevel(
                    session.volume,
                    receiverMuted(session.isMute, session.remoteMediaClient?.mediaStatus?.isMute),
                    sessionCastRoute()?.volumeHandling,
                )
            fun relayVolume() {
                sessions.currentCastSession?.let(::levelOf)?.let { (level, muted) -> volumeRelay?.invoke(level, muted) }
            }
            // The device's level and mute come through Cast.Listener, the stream's mute through the media client.
            val volumeListener = object : Cast.Listener() {
                override fun onVolumeChanged() = relayVolume()
            }
            val streamListener = object : RemoteMediaClient.Callback() {
                override fun onStatusUpdated() = relayVolume()
            }
            fun listenToVolume(session: CastSession) {
                session.removeCastListener(volumeListener)
                session.addCastListener(volumeListener)
                session.remoteMediaClient?.let {
                    it.unregisterCallback(streamListener)
                    it.registerCallback(streamListener)
                }
            }
            fun stopListeningToVolume(session: CastSession) {
                session.removeCastListener(volumeListener)
                session.remoteMediaClient?.unregisterCallback(streamListener)
            }
            fun castRoutes(): List<CastRoute> {
                val selector = cast.mergedSelector ?: return emptyList()
                return router.routes
                    .filter { route -> !route.isDefault && route.matchesSelector(selector) }
                    .mapNotNull { route ->
                        device(CastDevice.getFromBundle(route.extras))?.let { CastRoute(it, route.isEnabled, route::select) }
                    }
            }

            // The SDK reports "Stop casting" under a status code of its own, which only the context resolves.
            fun endError(error: Int): String? = CastMapping.sessionEndError(error, cast.getCastReasonCodeForCastStatusCode(error))

            return GoogleCastTargetPort(
                routes = ::castRoutes,
                runningSession = {
                    sessions.currentCastSession?.let { session -> RunningSession(device(session.castDevice), session.isConnected) }
                },
                endSession = sessions::endCurrentSession,
                unselectRoute = { router.unselect(MediaRouter.UNSELECT_REASON_STOPPED) },
                watchSessions = { relay ->
                    sessionListener?.let { sessions.removeSessionManagerListener(it, CastSession::class.java) }
                    sessionListener = relay?.let { report ->
                        sessionListener(report, ::endError, onUp = ::listenToVolume, onGone = ::stopListeningToVolume)
                    }
                    sessionListener?.let { sessions.addSessionManagerListener(it, CastSession::class.java) }
                },
                watchRoutes = { onChange ->
                    routerCallback?.let(router::removeCallback)
                    routerCallback = null
                    val selector = cast.mergedSelector
                    if (onChange != null && selector != null) {
                        val callback = object : MediaRouter.Callback() {
                            override fun onRouteAdded(router: MediaRouter, route: MediaRouter.RouteInfo) = onChange()
                            override fun onRouteRemoved(router: MediaRouter, route: MediaRouter.RouteInfo) = onChange()
                            override fun onRouteChanged(router: MediaRouter, route: MediaRouter.RouteInfo) = onChange()
                        }
                        // Active scan finds the receivers a passive one misses; the library needed a mounted button for this.
                        router.addCallback(
                            selector,
                            callback,
                            MediaRouter.CALLBACK_FLAG_REQUEST_DISCOVERY or MediaRouter.CALLBACK_FLAG_PERFORM_ACTIVE_SCAN,
                        )
                        routerCallback = callback
                    }
                },
                schedule = mainLooperSchedule(),
                sessionVolume = { sessions.currentCastSession?.let(::levelOf) },
                setSessionVolume = { level ->
                    val route = sessionCastRoute()
                    val step = route?.let { volumeRequest(level, it.volumeMax) }
                    if (step != null) route.requestSetVolume(step) else Log.w(TAG, "setVolume: no route with a volume for the session's receiver")
                },
                // Only a stream can be muted this way: without one loaded, the receiver plays nothing to mute.
                setSessionMuted = { muted ->
                    val client = sessions.currentCastSession?.remoteMediaClient?.takeIf { it.hasMediaSession() }
                    if (client != null) client.setStreamMute(muted) else Log.w(TAG, "setMute: no media playing to mute")
                },
                watchVolume = { relay ->
                    volumeRelay = relay
                    sessions.currentCastSession?.let { session ->
                        if (relay != null) listenToVolume(session) else stopListeningToVolume(session)
                    }
                },
                deviceMuted = { sessions.currentCastSession?.isMute == true },
            )
        }

        // The module listener's event names and errors, with the SDK's status code. [onUp] and [onGone] follow the volume.
        private fun sessionListener(
            report: (String, TargetDevice?, String?, Int?) -> Unit,
            endError: (Int) -> String?,
            onUp: (CastSession) -> Unit,
            onGone: (CastSession) -> Unit,
        ) = object : SessionManagerListener<CastSession> {
            fun failure(event: String, session: CastSession, error: Int) {
                val message = endError(error)
                report(event, device(session.castDevice), message, if (message != null) error else null)
            }

            override fun onSessionStarting(session: CastSession) = report("starting", device(session.castDevice), null, null)

            override fun onSessionStarted(session: CastSession, sessionId: String) {
                onUp(session)
                report("started", device(session.castDevice), null, null)
            }

            override fun onSessionStartFailed(session: CastSession, error: Int) = failure("startFailed", session, error)

            // A resume can bring another media client: the listeners go and come back with it.
            override fun onSessionSuspended(session: CastSession, reason: Int) {
                onGone(session)
                report("suspended", device(session.castDevice), null, null)
            }

            override fun onSessionResuming(session: CastSession, sessionId: String) =
                report("resuming", device(session.castDevice), null, null)

            override fun onSessionResumed(session: CastSession, wasSuspended: Boolean) {
                onUp(session)
                report("resumed", device(session.castDevice), null, null)
            }

            override fun onSessionResumeFailed(session: CastSession, error: Int) = failure("startFailed", session, error)

            override fun onSessionEnding(session: CastSession) = report("ending", device(session.castDevice), null, null)

            override fun onSessionEnded(session: CastSession, error: Int) {
                onGone(session)
                failure("ended", session, error)
            }
        }
    }
}
