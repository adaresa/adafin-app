package expo.modules.mpvplayer.nativeplayer

import expo.modules.mpvplayer.playback.shouldPauseOnPictureInPictureEnd
import expo.modules.mpvplayer.playback.shouldPauseOnActivityStop
import android.os.PowerManager
import android.app.Activity
import android.app.PictureInPictureParams
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.util.Rational
import android.view.KeyEvent
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import androidx.core.app.OnPictureInPictureModeChangedProvider
import androidx.core.app.PictureInPictureModeChangedInfo
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ViewModelStoreOwner
import androidx.lifecycle.setViewTreeLifecycleOwner
import androidx.lifecycle.setViewTreeViewModelStoreOwner
import androidx.savedstate.SavedStateRegistryOwner
import androidx.savedstate.setViewTreeSavedStateRegistryOwner
import expo.modules.kotlin.Promise
import expo.modules.mpvplayer.DeviceKind
import expo.modules.mpvplayer.MPVLayerRenderer
import expo.modules.mpvplayer.nativeplayer.engine.ChromeEngine
import expo.modules.mpvplayer.nativeplayer.engine.ExoPlayerEngine
import expo.modules.mpvplayer.nativeplayer.engine.NativeEngineKind
import expo.modules.mpvplayer.nativeplayer.engine.PlayerEngine
import expo.modules.mpvplayer.nativeplayer.engine.RenderingEngine
import expo.modules.mpvplayer.nativeplayer.ui.PlayerScreen
import expo.modules.mpvplayer.nativeplayer.ui.PlayerTheme
import expo.modules.mpvplayer.nativeplayer.ui.tv.TvPlayerScreen
import expo.modules.mpvplayer.nativeplayer.ui.tv.TvPlayerTheme

class NativePlayerSession(
    private val emit: (String, Map<String, Any?>) -> Unit,
    private val onTornDown: () -> Unit,
    private val presenterProvider: () -> Activity?
) : SurfaceHolder.Callback {

    companion object {
        private const val TAG = "NativePlayerSession"
        // After onActivityResumed, so surfaceCreated has given the holder a valid surface.
        private const val RESUME_RECOVERY_DELAY_MS = 500L
    }

    val viewModel = PlayerViewModel()
    var engine: ChromeEngine? = null

    private val rendering: RenderingEngine?
        get() = engine as? RenderingEngine
    private var mediaSessionController: MediaSessionController? = null

    private var hostActivity: Activity? = null
    private var overlayContainer: FrameLayout? = null
    private var surfaceView: SurfaceView? = null
    private var composeView: ComposeView? = null
    private var backCallback: OnBackPressedCallback? = null

    private var surfaceReady = false
    private var rendererStarted = false
    private var isDismissing = false
    private var pendingConfig: PlayerPresentConfigRecord? = null

    // Keep-screen-on clears only on a pause after the first play, never while the stream loads.
    private var playbackStarted = false

    private var pipReceiverRegistered = false
    private val mainHandler = Handler(Looper.getMainLooper())

    // A surface lost to the screensaver or the background leaves the decoder bound to dead
    // buffers; only a reload rebuilds it (see MPVLayerRenderer.recoverVideoOutput).
    private var lifecycleCallbacks: android.app.Application.ActivityLifecycleCallbacks? = null
    private var lifecycleRegistered = false
    private val recoverResumeRunnable = Runnable { runResumeRecovery() }

    private var hostActivityStopped = false

    private val displayMode = DisplayModeSwitcher { hostActivity }

    private var pipActionsPlaying: Boolean? = null

    private val pipBroadcastReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                PiPActions.ACTION_PIP_PLAY_PAUSE -> {
                    viewModel.togglePlayPause()
                    updatePiPParams(viewModel.isPlaying)
                }
                PiPActions.ACTION_PIP_SKIP_FORWARD -> {
                    viewModel.seekBy(15.0)
                }
                PiPActions.ACTION_PIP_SKIP_BACKWARD -> {
                    viewModel.seekBy(-15.0)
                }
            }
        }
    }

    init {
        viewModel.emit = { event, payload -> emit(event, payload) }
        viewModel.onDismissRequested = { reason ->
            dismiss(reason)
        }
        viewModel.onRotateRequested = {
            val orientation = hostActivity?.resources?.configuration?.orientation
            val target =
                if (orientation == Configuration.ORIENTATION_LANDSCAPE) "portrait" else "landscape"
            emit("onOrientationChangeRequested", mapOf("orientation" to target))
        }
        viewModel.onHDRModeDetected = { isHdr, fps ->
            emit("onHDRModeDetected", mapOf("isHdr" to isHdr, "fps" to fps))
        }
        viewModel.onHapticRequested = {
            hostActivity?.window?.decorView?.performHapticFeedback(
                android.view.HapticFeedbackConstants.VIRTUAL_KEY
            )
        }
    }

    fun present(config: PlayerPresentConfigRecord, promise: Promise) {
        val activity = presenterProvider() ?: run {
            promise.reject("NO_PRESENTER", "Could not find an Activity to present the native player from", null)
            return
        }
        hostActivity = activity

        registerLifecycleCallbacks()

        val isTv = DeviceKind.isTelevision(activity)
        viewModel.isTvChrome = isTv

        activity.runOnUiThread {
            try {
                val newEngine = createEngine(activity, config)
                newEngine.delegate = viewModel
                viewModel.engine = newEngine
                viewModel.applyCapabilities(pictureInPictureSupported = isPiPSupported())
                // The menus follow the engine built here: a later load never swaps it.
                viewModel.isMpvEngine = NativeEngineKind.of(config.engine) == NativeEngineKind.MPV
                this.engine = newEngine

                if (!isTv) {
                    val volumeCtrl = SystemVolumeController(activity)
                    val brightnessCtrl = BrightnessController(activity)
                    viewModel.volumeController = volumeCtrl
                    viewModel.brightnessController = brightnessCtrl

                    volumeCtrl.onExternalChange = {
                        viewModel.revealVolumeSliderTransiently()
                    }
                    volumeCtrl.onMuteStateChanged = { muted ->
                        viewModel.onDeviceMuteChanged(muted)
                    }
                    // The controller only reports changes; a player opened muted starts muted.
                    viewModel.onDeviceMuteChanged(volumeCtrl.volume <= 0.001f, seed = true)
                }

                val mediaCtrl = MediaSessionController(activity, viewModel) { dismiss("closeButton") }
                mediaSessionController = mediaCtrl
                mediaCtrl.start()

                viewModel.onPlaybackStateSync = {
                    mediaSessionController?.updatePlaybackState()
                    syncKeepScreenOn()
                    // Follows the decoder, not the press: in a SyncPlay group a press is a request.
                    if (viewModel.isPlaying != pipActionsPlaying) updatePiPParams(viewModel.isPlaying)
                }
                viewModel.onMetadataSync = {
                    mediaSessionController?.updateMetadata()
                }
                viewModel.onPositionSync = {
                    mediaSessionController?.onPositionTick()
                }

                setupOverlay(activity, config, isTv)

                newEngine.start(PlayerEngine.Owner.NATIVE_SESSION) {
                    if (engine !== newEngine) return@start
                    rendererStarted = true
                    surfaceView?.takeIf { it.holder.surface?.isValid == true }?.let { sv ->
                        rendering?.attachSurfaceView(sv)
                        syncSurfaceSize()
                    }
                    val configToLoad = pendingConfig ?: config
                    pendingConfig = null
                    viewModel.apply(configToLoad)
                    startStream(configToLoad)
                }

                promise.resolve(null)
            } catch (e: Exception) {
                Log.e(TAG, "Failed to present native player: ${e.message}", e)
                teardownImmediately()
                promise.reject("PRESENT_FAILED", e.message, e)
            }
        }
    }

    /** No `engine` field means mpv; an unknown name throws rather than start mpv in its place. */
    private fun createEngine(activity: Activity, config: PlayerPresentConfigRecord): ChromeEngine {
        val kind = NativeEngineKind.of(config.engine) ?: throw UnsupportedEngineException(config.engine)
        return when (kind) {
            NativeEngineKind.MPV -> MPVLayerRenderer(activity, voDriver = resolveMpvVoDriver(config.voDriver))
            NativeEngineKind.EXOPLAYER -> ExoPlayerEngine(activity)
        }
    }

    private fun setupOverlay(activity: Activity, config: PlayerPresentConfigRecord, isTv: Boolean) {
        val container = if (isTv) {
            val keyHandler = TvRemoteKeyHandler(viewModel, onExitRequested = { dismiss("closeButton") })
            TvOverlayContainer(activity, keyHandler).apply {
                layoutParams = matchParent()
                setBackgroundColor(Color.BLACK)
            }
        } else {
            FrameLayout(activity).apply {
                layoutParams = matchParent()
                setBackgroundColor(Color.BLACK)
                isFocusable = true
                isFocusableInTouchMode = true
                setOnKeyListener { _, keyCode, event ->
                    if (keyCode == KeyEvent.KEYCODE_BACK && event.action == KeyEvent.ACTION_UP) {
                        if (viewModel.showSubtitleScaleOverlay) {
                            viewModel.showSubtitleScaleOverlay = false
                            viewModel.scheduleAutoHide()
                        } else {
                            dismiss("closeButton")
                        }
                        true
                    } else false
                }
            }
        }
        overlayContainer = container
        container.clipChildren = false
        container.clipToPadding = false

        val sView = SurfaceView(activity).apply { layoutParams = matchParent() }
        sView.holder.addCallback(this)
        surfaceView = sView
        container.addView(sView)

        rendering?.subtitleOverlay?.let { overlay ->
            overlay.layoutParams = matchParent()
            container.addView(overlay)
        }

        container.addOnLayoutChangeListener { _, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom ->
            val w = right - left
            val h = bottom - top
            if (w > 0 && h > 0 && (w != (oldRight - oldLeft) || h != (oldBottom - oldTop))) {
                updateSurfaceGeometry(w, h)
            }
        }

        val cView = ComposeView(activity).apply { layoutParams = matchParent() }

        (activity as? LifecycleOwner)?.let { cView.setViewTreeLifecycleOwner(it) }
        (activity as? ViewModelStoreOwner)?.let { cView.setViewTreeViewModelStoreOwner(it) }
        (activity as? SavedStateRegistryOwner)?.let { cView.setViewTreeSavedStateRegistryOwner(it) }

        if (isTv) {
            val tvContainer = container as? TvOverlayContainer
            cView.setContent {
                PlayerTheme {
                    TvPlayerTheme {
                        // The ui/tv composables are authored oversized; one density override shrinks them.
                        val base = LocalDensity.current
                        CompositionLocalProvider(
                            LocalDensity provides Density(
                                density = base.density * PlayerConstants.TV_CHROME_SCALE,
                                fontScale = base.fontScale
                            )
                        ) {
                            TvPlayerScreen(
                                viewModel = viewModel,
                                onZoneChanged = { zone: TvFocusZone -> tvContainer?.onZoneChanged(zone) }
                            )
                        }
                    }
                }
            }
        } else {
            cView.setContent {
                PlayerTheme {
                    PlayerScreen(
                        viewModel = viewModel,
                        onPipClick = if (viewModel.capabilities.pictureInPicture) {
                            { enterPiP() }
                        } else null
                    )
                }
            }
        }
        composeView = cView
        container.addView(cView)

        activity.enterPlayerWindow()
        activity.addContentView(container, matchParent())
        if (!isTv) {
            container.requestFocus()
            (activity as? ComponentActivity)?.let { owner ->
                backCallback = object : OnBackPressedCallback(true) {
                    override fun handleOnBackPressed() {
                        if (viewModel.showSyncPlayQueue) {
                            viewModel.closeSyncPlayQueue()
                        } else if (viewModel.showSubtitleScaleOverlay) {
                            viewModel.showSubtitleScaleOverlay = false
                            viewModel.scheduleAutoHide()
                        } else {
                            dismiss("closeButton")
                        }
                    }
                }.also { owner.onBackPressedDispatcher.addCallback(it) }
            }
            setupPiP(activity, config.ui.allowPip)
        }
    }

    private fun matchParent() = FrameLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT
    )

    /**
     * On while playing, buffering or in a SyncPlay group, off on a pause so the screensaver can
     * start (expo-keep-awake's behaviour in the JS player). Never cleared before the first play:
     * apply() syncs before the new stream starts, and the screen must stay awake while it loads.
     */
    private fun syncKeepScreenOn() {
        val window = hostActivity?.window ?: return
        // A paused group is a break: a screen timeout would stop the activity and leave the group.
        if (viewModel.isPlaying || viewModel.isBuffering || viewModel.syncPlayActive) {
            if (viewModel.isPlaying) playbackStarted = true
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else if (playbackStarted) {
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    /** Reloads after a resume only when the video output is broken or playback is paused. */
    private fun runResumeRecovery() {
        if (!rendererStarted) return
        if (viewModel.isPipActive) return
        val surface = surfaceView?.holder?.surface?.takeIf { it.isValid }
        val videoBroken = rendering?.isVideoOutputBroken() ?: false
        val playing = viewModel.isPlaying
        if (playing && !videoBroken) {
            Log.i(TAG, "[Recover] onResume recovery — playing and pipeline healthy, skipping")
            return
        }
        Log.i(
            TAG,
            "[Recover] onResume recovery — paused=${!playing}, videoBroken=$videoBroken, surfaceValid=${surface != null}"
        )
        engine?.playbackResumeIntent = playing
        rendering?.recoverVideoOutput(surface)
    }

    private fun registerLifecycleCallbacks() {
        if (lifecycleRegistered) return
        Log.i(TAG, "[Recover] registering lifecycle recovery")
        val app = hostActivity?.applicationContext as? android.app.Application ?: run {
            Log.w(TAG, "Cannot register lifecycle callbacks: no Application")
            return
        }
        lifecycleCallbacks = object : android.app.Application.ActivityLifecycleCallbacks {
            override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}
            override fun onActivityStarted(activity: Activity) {
                if (activity === hostActivity) hostActivityStopped = false
            }
            override fun onActivityResumed(activity: Activity) {
                if (activity !== hostActivity) return
                if (!rendererStarted) return
                mainHandler.removeCallbacks(recoverResumeRunnable)
                mainHandler.postDelayed(recoverResumeRunnable, RESUME_RECOVERY_DELAY_MS)
            }
            override fun onActivityPaused(activity: Activity) {}
            override fun onActivityStopped(activity: Activity) {
                if (activity !== hostActivity) return
                hostActivityStopped = true
                val inPictureInPicture = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                    activity.isInPictureInPictureMode
                if (shouldLeaveSyncPlayOnActivityStop(
                        ownsActivity = activity === hostActivity,
                        syncPlayActive = viewModel.syncPlayActive,
                        inPictureInPicture = inPictureInPicture,
                        changingConfigurations = activity.isChangingConfigurations,
                        dismissing = isDismissing
                    )) {
                    suspendSyncPlayInBackground("stopped non-PiP host activity")
                    return
                }
                if (!viewModel.syncPlayActive && shouldPauseOnActivityStop(
                        isTelevision = DeviceKind.isTelevision(activity),
                        backgroundPlayback = true,
                        screenInteractive = isScreenInteractive(activity),
                        inPictureInPicture = inPictureInPicture,
                        changingConfigurations = activity.isChangingConfigurations,
                        dismissing = isDismissing
                    )) {
                    Log.i(TAG, "Player left with no picture in picture: pausing")
                    viewModel.pause()
                }
            }
            override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}
            override fun onActivityDestroyed(activity: Activity) {}
        }
        app.registerActivityLifecycleCallbacks(lifecycleCallbacks)
        lifecycleRegistered = true
    }

    private fun isScreenInteractive(context: Context): Boolean =
        (context.getSystemService(Context.POWER_SERVICE) as? PowerManager)?.isInteractive ?: true

    private fun unregisterLifecycleCallbacks() {
        mainHandler.removeCallbacks(recoverResumeRunnable)
        if (!lifecycleRegistered) return
        val app = hostActivity?.applicationContext as? android.app.Application
        lifecycleCallbacks?.let { app?.unregisterActivityLifecycleCallbacks(it) }
        lifecycleCallbacks = null
        lifecycleRegistered = false
    }

    private fun setupPiP(activity: Activity, allowPip: Boolean) {
        if (!viewModel.capabilities.pictureInPicture) return

        registerPiPReceiver(activity)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                val params = PictureInPictureParams.Builder()
                    .setAutoEnterEnabled(allowPip)
                    .setAspectRatio(Rational(16, 9))
                    .setActions(PiPActions.buildActions(activity, viewModel.isPlaying))
                    .build()
                activity.setPictureInPictureParams(params)
            } catch (e: Exception) {
                Log.w(TAG, "Failed to set initial PiP params: ${e.message}")
            }
        }

        if (activity is OnPictureInPictureModeChangedProvider) {
            (activity as OnPictureInPictureModeChangedProvider).addOnPictureInPictureModeChangedListener { info: PictureInPictureModeChangedInfo ->
                onPiPModeChanged(info.isInPictureInPictureMode)
            }
        }
    }

    /** Off screen with no PiP: a member nobody sees or hears would hold the group to its buffering. */
    private fun suspendSyncPlayInBackground(reason: String) {
        Log.i(TAG, "SyncPlay leaving: $reason")
        mainHandler.removeCallbacks(recoverResumeRunnable)
        // Leave before canceling: a canceled command reads in JS as a playback failure of a
        // member. "suspend", so JS rejoins when the app is back in front.
        viewModel.syncPlayAction("suspend")
        viewModel.cancelSyncPlayCommands()
        viewModel.pauseLocal()
    }

    private fun onPiPModeChanged(isInPiP: Boolean) {
        viewModel.isPipActive = isInPiP
        // Closing the PiP window stops the activity while it still reports PiP; it shows here.
        if (shouldLeaveSyncPlayOnPictureInPictureEnd(
                inPictureInPicture = isInPiP,
                activityStopped = hostActivityStopped,
                syncPlayActive = viewModel.syncPlayActive,
                dismissing = isDismissing
            )) suspendSyncPlayInBackground("picture in picture closed")
        else if (!viewModel.syncPlayActive && shouldPauseOnPictureInPictureEnd(
                inPictureInPicture = isInPiP,
                activityStopped = hostActivityStopped,
                dismissing = isDismissing
            )) {
            Log.i(TAG, "Picture in picture closed: pausing")
            viewModel.pause()
        }
        if (isInPiP) {
            viewModel.applySubtitleGeometry()
            viewModel.controlsVisible = false
            mainHandler.postDelayed({ syncSurfaceSize() }, 100)
            mainHandler.postDelayed({ syncSurfaceSize() }, 500)
        } else {
            mainHandler.postDelayed({ syncSurfaceSize() }, 100)
        }
        emit("onPictureInPictureChange", mapOf("isActive" to isInPiP))
    }

    fun isPiPSupported(): Boolean {
        val act = hostActivity ?: return false
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            act.packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
        } else false
    }

    fun enterPiP() {
        val activity = hostActivity ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && viewModel.capabilities.pictureInPicture) {
            try {
                val params = PictureInPictureParams.Builder()
                    .setAspectRatio(Rational(16, 9))
                    .setActions(PiPActions.buildActions(activity, viewModel.isPlaying))
                    .build()
                activity.enterPictureInPictureMode(params)
            } catch (e: Exception) {
                Log.e(TAG, "Failed to enter PiP: ${e.message}")
            }
        }
    }

    private fun updatePiPParams(isPlaying: Boolean) {
        val activity = hostActivity ?: return
        pipActionsPlaying = isPlaying
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && viewModel.capabilities.pictureInPicture) {
            try {
                val builder = PictureInPictureParams.Builder()
                    .setActions(PiPActions.buildActions(activity, isPlaying))
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    builder.setAutoEnterEnabled(viewModel.uiOptions.allowPip)
                }
                activity.setPictureInPictureParams(builder.build())
            } catch (e: Exception) {
            }
        }
    }

    private fun registerPiPReceiver(context: Context) {
        if (pipReceiverRegistered) return
        try {
            val filter = IntentFilter().apply {
                addAction(PiPActions.ACTION_PIP_PLAY_PAUSE)
                addAction(PiPActions.ACTION_PIP_SKIP_FORWARD)
                addAction(PiPActions.ACTION_PIP_SKIP_BACKWARD)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                context.registerReceiver(pipBroadcastReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                context.registerReceiver(pipBroadcastReceiver, filter)
            }
            pipReceiverRegistered = true
        } catch (e: Exception) {
        }
    }

    private fun unregisterPiPReceiver(context: Context) {
        if (!pipReceiverRegistered) return
        try {
            context.unregisterReceiver(pipBroadcastReceiver)
            pipReceiverRegistered = false
        } catch (e: Exception) {
        }
    }

    fun load(config: PlayerPresentConfigRecord) {
        runOnMain(hostActivity) {
            if (!rendererStarted) {
                pendingConfig = config
            } else {
                // apply() syncs the play state; with the last stream's flag still set, that would
                // clear keep-screen-on while the new stream buffers.
                playbackStarted = false
                viewModel.prepareForReload()
                viewModel.apply(config)
                startStream(config)
            }
        }
    }

    private fun startStream(config: PlayerPresentConfigRecord) {
        val loadConfig = config.stream.toVideoLoadConfig() ?: return
        if (!rendererStarted || !surfaceReady) {
            pendingConfig = config
            return
        }

        val contentFrameRate = loadConfig.contentFrameRate
        if (contentFrameRate == null) {
            // The setting is off or PlaybackInfo had no RealFrameRate: the silent exit, so logged.
            Log.i(TAG, "Refresh-rate match: config carries no content frame rate")
            displayMode.restore()
        } else {
            displayMode.matchContentFrameRate(contentFrameRate)
        }

        engine?.load(loadConfig)

        // mpv's pause survives loadfile and keep-open=always leaves it paused at EOF, so a swap
        // would inherit pause=yes. Honor stream.autoplay, like PlayerEngine.swift.
        if (loadConfig.autoplay) {
            engine?.play()
        } else {
            engine?.pause()
        }

        viewModel.setSpeed(config.ui.initialPlaybackSpeed)
        rendering?.setSubtitleDelay(viewModel.subtitleDelay)
        engine?.setAudioDelay(viewModel.audioDelay)
        engine?.setVolumeBoost(viewModel.volumeBoostPercent)
        engine?.setDialogueBoost(viewModel.dialogueBoostEnabled)
        engine?.setMonoDownmix(viewModel.monoAudioEnabled)

        config.subtitleStyle?.let { applySubtitleStyle(it) }
        viewModel.applyZoomState()
        mediaSessionController?.updateMetadata()

        // JS clears session.awaitingLoad on this, which every load-gated listener waits for.
        // Mute and play state ride along: a player opened muted, or a stream swapped in while
        // playing, sees no transition that would report them.
        emit(
            "onLoad",
            mapOf("url" to loadConfig.url, "muted" to viewModel.isMuted, "isPlaying" to loadConfig.autoplay),
        )
    }

    private fun applySubtitleStyle(style: SubtitleStyleRecord) {
        val appearance = mutableMapOf<String, Any>()
        style.color?.let { appearance["color"] = it }
        style.font?.let { appearance["font"] = it }
        style.background?.let { appearance["background"] = it }
        style.backgroundPadding?.let { appearance["backgroundPadding"] = it }
        rendering?.setSubtitleStyle(appearance)

        viewModel.applySubtitleGeometry()
        style.alignX?.let { rendering?.setSubtitleAlignX(it) }
        style.alignY?.let { rendering?.setSubtitleAlignY(it) }
        style.assOverride?.let { rendering?.setSubtitleAssOverride(it) }
    }

    private fun syncSurfaceSize() {
        if (!surfaceReady) return
        val w = overlayContainer?.width ?: 0
        val h = overlayContainer?.height ?: 0
        if (w > 0 && h > 0) {
            updateSurfaceGeometry(w, h)
        }
    }

    private fun updateSurfaceGeometry(width: Int, height: Int) {
        rendering?.updateSurfaceSize(width, height)
        viewModel.updateSubtitleGeometry(width, height)
    }

    override fun surfaceCreated(holder: SurfaceHolder) {
        surfaceReady = true
        surfaceView?.let { rendering?.attachSurfaceView(it) }
        syncSurfaceSize()

        if (rendererStarted) {
            pendingConfig?.let { config ->
                pendingConfig = null
                startStream(config)
            }
        }
    }

    override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
        syncSurfaceSize()
    }

    override fun surfaceDestroyed(holder: SurfaceHolder) {
        surfaceReady = false
        rendering?.detachSurface()
    }

    fun dismiss(reason: String, completion: (() -> Unit)? = null) {
        if (isDismissing) {
            completion?.invoke()
            return
        }
        isDismissing = true

        val activity = hostActivity
        runOnMain(activity) {
            viewModel.willTeardown()

            if (activity != null) {
                unregisterPiPReceiver(activity)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    try {
                        activity.setPictureInPictureParams(
                            PictureInPictureParams.Builder().setAutoEnterEnabled(false).build()
                        )
                    } catch (e: Exception) {
                    }
                }
            }

            // Not the UI clock: mid-scrub it is at the thumb, a position playback never reached.
            val position = viewModel.authoritativePosition
            val dur = viewModel.duration
            emit("onDismiss", mapOf(
                "positionSec" to position,
                "durationSec" to dur,
                "reason" to reason
            ))

            removeOverlay()

            if (activity != null) {
                activity.exitPlayerWindow()
                displayMode.restore()
            }

            release()
            completion?.invoke()
        }
    }

    fun teardownImmediately() {
        if (isDismissing) return
        isDismissing = true
        val activity = hostActivity
        runOnMain(activity) {
            viewModel.willTeardown()
            removeOverlay()
            activity?.let { unregisterPiPReceiver(it) }
            displayMode.restore()
            release()
        }
    }

    private fun runOnMain(activity: Activity?, action: () -> Unit) {
        if (activity != null && Looper.myLooper() != Looper.getMainLooper()) {
            activity.runOnUiThread { action() }
        } else {
            action()
        }
    }

    private fun removeOverlay() {
        backCallback?.remove()
        backCallback = null
        overlayContainer?.let { container ->
            (container.parent as? ViewGroup)?.removeView(container)
        }
        overlayContainer = null
        surfaceView = null
        composeView = null
    }

    private fun release() {
        viewModel.brightnessController?.restore()
        viewModel.volumeController?.unregister()
        mediaSessionController?.release()
        pendingConfig = null
        rendererStarted = false
        unregisterLifecycleCallbacks()
        engine?.stop()
        engine = null
        hostActivity = null
        onTornDown()
    }
}
