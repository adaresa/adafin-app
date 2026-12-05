package expo.modules.mpvplayer.nativeplayer

import android.os.Handler
import android.os.Looper
import expo.modules.mpvplayer.nativeplayer.engine.PlayerEngine
import java.util.ArrayDeque

/**
 * Process-global ownership registry for libmpv renderers. A renderer keeps its token until its
 * asynchronous decoder teardown completes; a replacement waits for that release.
 */
object MpvOwnership {
    enum class Owner {
        NONE,
        EMBEDDED_VIEW,
        NATIVE_SESSION,
    }

    private data class Claim(
        val owner: Owner,
        val token: Any,
        val onAcquired: () -> Unit,
    )

    private var currentClaim: Claim? = null
    private val pendingClaims = ArrayDeque<Claim>()

    val owner: Owner
        @Synchronized get() = currentClaim?.owner ?: Owner.NONE

    fun claim(owner: Owner, token: Any, onAcquired: () -> Unit) {
        val acquired = synchronized(this) {
            val claim = Claim(owner, token, onAcquired)
            if (currentClaim == null) {
                currentClaim = claim
                true
            } else {
                pendingClaims.addLast(claim)
                false
            }
        }

        if (acquired) onAcquired()
    }

    @Synchronized
    fun cancel(token: Any) {
        pendingClaims.removeAll { it.token === token }
    }

    fun release(token: Any) {
        val nextClaim = synchronized(this) {
            val current = currentClaim
            if (current?.token !== token) return

            val next = pendingClaims.pollFirst()
            currentClaim = next
            next
        }

        nextClaim?.onAcquired?.invoke()
    }
}

/** An engine's tokens: the claim it waits on, then the one it holds until its teardown releases it. */
internal class OwnershipTokens {
    private val mainHandler = Handler(Looper.getMainLooper())

    @Volatile var pending: Any? = null
        private set
    @Volatile var active: Any? = null

    /** Runs [onAcquired] on main once the claim is granted, unless [cancelPending] came first. */
    fun claim(owner: PlayerEngine.Owner, onAcquired: () -> Unit) {
        val mpvOwner = when (owner) {
            PlayerEngine.Owner.EMBEDDED_VIEW -> MpvOwnership.Owner.EMBEDDED_VIEW
            PlayerEngine.Owner.NATIVE_SESSION -> MpvOwnership.Owner.NATIVE_SESSION
        }
        val token = Any()
        pending = token

        MpvOwnership.claim(mpvOwner, token) {
            val startAction = Runnable {
                if (pending !== token) {
                    MpvOwnership.release(token)
                    return@Runnable
                }
                pending = null
                active = token
                onAcquired()
            }
            if (Looper.myLooper() == Looper.getMainLooper()) {
                startAction.run()
            } else {
                mainHandler.post(startAction)
            }
        }
    }

    fun cancelPending() {
        val token = pending
        pending = null
        token?.let(MpvOwnership::cancel)
    }
}
