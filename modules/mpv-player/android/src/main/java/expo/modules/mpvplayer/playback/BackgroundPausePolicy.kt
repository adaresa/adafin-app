package expo.modules.mpvplayer.playback

/**
 * Whether a player pauses when its activity stops. The screen turning off stops it too, and playing
 * through that is what the service is for; leaving the app with the screen on is leaving the video.
 * TV always pauses, as tvOS and the TV quality guidelines do. A phone player without background
 * playback (the subtitle preview) keeps its own lifecycle.
 */
internal fun shouldPauseOnActivityStop(
    isTelevision: Boolean,
    backgroundPlayback: Boolean,
    screenInteractive: Boolean,
    inPictureInPicture: Boolean,
    changingConfigurations: Boolean,
    dismissing: Boolean,
): Boolean = !inPictureInPicture && !changingConfigurations && !dismissing &&
    (isTelevision || (backgroundPlayback && screenInteractive))

/** A closed picture in picture window leaves its activity stopped, and the video playing unseen. */
internal fun shouldPauseOnPictureInPictureEnd(
    inPictureInPicture: Boolean,
    activityStopped: Boolean,
    dismissing: Boolean,
): Boolean = !inPictureInPicture && activityStopped && !dismissing
