package expo.modules.backgrounddownloader

/**
 * When DownloadService holds the foreground; free of Android types for a JVM test. Every
 * startForegroundService() must be answered with startForeground() or the process is killed, so a
 * start is answered first and whether the service has anything to run for is decided after.
 */
internal class ForegroundPromotion(
  /** Service.startForeground(); false when refused. */
  private val promote: () -> Boolean,
  private val demote: () -> Unit
) {
  private var promoted = false

  /**
   * Answers one start command, unconditionally: the system decides which starts are owed an answer.
   * False when the service is not in the foreground and has no reason to stay.
   */
  @Synchronized
  fun onStartCommand(): Boolean {
    // Android 15+ can refuse a repeat the first call got; the earlier promotion stands.
    if (promote()) promoted = true
    return promoted
  }

  /** False when the service should stop. */
  @Synchronized
  fun onActiveDownloads(count: Int): Boolean {
    if (count > 0) {
      if (!promoted) promoted = promote()
      return promoted
    }
    if (promoted) {
      demote()
      promoted = false
    }
    return false
  }
}
