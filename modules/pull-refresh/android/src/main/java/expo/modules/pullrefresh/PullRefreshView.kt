package expo.modules.pullrefresh

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.os.Build
import android.os.SystemClock
import android.view.Choreographer
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.animation.DecelerateInterpolator
import android.view.animation.LinearInterpolator
import android.widget.ScrollView
import com.facebook.react.bridge.ReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.events.NativeGestureUtil
import com.facebook.react.views.scroll.ScrollEvent
import com.facebook.react.views.scroll.ScrollEventType
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

/**
 * UIScrollView's edges on Android, for a scroll view with this as its
 * `refreshControl`.
 *
 * Pull to refresh as iOS does it: the scroll view follows the finger down with
 * UIScrollView's rubber band, a spinner draws itself spoke by spoke in the gap
 * above it, the refresh starts once the pull passes the trigger (with a tick of
 * haptics), the content rests below the spinner while it runs, and it springs
 * back when JS sets `refreshing` false.
 *
 * And iOS's bounce at the end: the content follows the finger up past its end
 * on the same rubber band and springs back on release, and a fling that runs
 * into either end carries on past it a little and springs back, both with
 * UIScrollView's spring. While the content is past its end, the scroll view's
 * scroll events say so (an offset past the end), as on iOS. Android's own
 * stretch at the edges is off, so the two never meet.
 *
 * React Native's ScrollView makes its `refreshControl` the parent of the native
 * scroll view on Android, so this view wraps it and listens to it as its nested
 * scrolling parent. The scroll view keeps every touch: horizontal rows inside
 * it and its flings are untouched.
 */
@SuppressLint("ViewConstructor")
class PullRefreshView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onRefresh by EventDispatcher()

  private val density = resources.displayMetrics.density

  /** Where the spinner's area starts: the status bar's height on a page that draws under it. */
  var progressOffset = 0f
  var tint = Color.WHITE
    set(value) {
      field = value
      paint.color = value
      invalidate()
    }

  /** Whether a pull at the top refreshes. The edges bounce either way. */
  var pullEnabled = true

  /** What JS last said. */
  var refreshingProp = false

  /** The refresh is running, from the trigger (or JS) until JS ends it. */
  private var refreshing = false

  /**
   * The finger's travel past an edge, signed as [offset]: down past the top is
   * positive, up past the end negative. The content sits at its rubber band.
   */
  private var pull = 0f

  /** The scroll view's shift: down past the top while above zero, up past the end below it. */
  private var offset = 0f
  private var dragging = false
  /** This gesture has started a refresh: one per pull, even if JS ends it with the finger still down. */
  private var triggered = false
  private var animator: ValueAnimator? = null
  private var spinStart = 0L

  /** The finger's speed down the screen as it let go, in px/s: a bounce starts with it. */
  private var releaseVelocity = 0f

  /** JS has been told the content is past its end, and must hear when it is back. */
  private var reportedPastEnd = false

  private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    color = tint
    style = Paint.Style.STROKE
    strokeCap = Paint.Cap.ROUND
    strokeWidth = SPOKE_WIDTH_DP * density
  }

  init {
    setWillNotDraw(false)
  }

  private val target: View?
    get() = if (childCount > 0) getChildAt(0) else null

  private val spinnerCentre get() = progressOffset + SPINNER_AREA_DP * density / 2f
  private val restOffset get() = progressOffset + SPINNER_AREA_DP * density
  private val triggerOffset get() = progressOffset + TRIGGER_DP * density
  private val extent get() = height.toFloat().coerceAtLeast(1f)

  // Fabric lays out the scroll view; LinearLayout's own pass would undo it.
  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) = Unit

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    setMeasuredDimension(
      MeasureSpec.getSize(widthMeasureSpec),
      MeasureSpec.getSize(heightMeasureSpec),
    )
  }

  override fun onViewAdded(child: View) {
    super.onViewAdded(child)
    // React Native's scroll view only reports to a nested parent when asked to.
    child.isNestedScrollingEnabled = true
    // The bounce stands in for Android's stretch, which would otherwise play
    // on top of it after a fling.
    child.overScrollMode = OVER_SCROLL_NEVER
    child.translationY = offset
  }

  override fun onViewRemoved(child: View) {
    super.onViewRemoved(child)
    animator?.cancel()
    stopFlingWatch()
    // The scroll view may be mounted elsewhere: it leaves as it came.
    child.translationY = 0f
    child.overScrollMode = OVER_SCROLL_IF_CONTENT_SCROLLS
    offset = 0f
    pull = 0f
    reportedPastEnd = false
  }

  // region Own drag, for content shorter than the screen. ScrollView won't take a
  // gesture it can't scroll (and React Native's views take the touch first), so
  // nothing reaches the nested-scroll path below: this view takes it instead,
  // as SwipeRefreshLayout does.

  private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop
  private val minFlingVelocity = ViewConfiguration.get(context).scaledMinimumFlingVelocity
  private var downX = 0f
  private var downY = 0f
  private var lastY = 0f
  private var ownDrag = false
  private var velocityTracker: VelocityTracker? = null

  private fun cannotScroll(): Boolean {
    val view = target ?: return false
    return !view.canScrollVertically(-1) && !view.canScrollVertically(1)
  }

  override fun onInterceptTouchEvent(ev: MotionEvent): Boolean {
    when (ev.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        target?.isNestedScrollingEnabled = true
        // A finger on a bouncing page holds it where it is, as on iOS.
        stopFlingWatch()
        downX = ev.x
        downY = ev.y
        ownDrag = false
      }
      MotionEvent.ACTION_MOVE -> {
        if (!ownDrag && isEnabled && !dragging && cannotScroll()) {
          val dy = ev.y - downY
          // Mostly vertical: a sideways swipe over a horizontal row stays the row's.
          val vertical = abs(dy) > abs(ev.x - downX)
          if (vertical && abs(dy) > touchSlop) startOwnDrag(ev)
        }
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> ownDrag = false
    }
    return ownDrag
  }

  private fun startOwnDrag(ev: MotionEvent) {
    ownDrag = true
    dragging = true
    triggered = false
    lastY = ev.y
    animator?.cancel()
    pull = PullMath.signedFingerTravel(offset, extent)
    velocityTracker?.recycle()
    velocityTracker = VelocityTracker.obtain().also { it.addMovement(ev) }
    parent?.requestDisallowInterceptTouchEvent(true)
    // React Native cancels the press its views had started.
    NativeGestureUtil.notifyNativeGestureStarted(this, ev)
  }

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(ev: MotionEvent): Boolean {
    if (!ownDrag) return false
    velocityTracker?.addMovement(ev)
    when (ev.actionMasked) {
      MotionEvent.ACTION_MOVE -> {
        pull += ev.y - lastY
        lastY = ev.y
        moveTo(PullMath.signedRubberBand(pull, extent))
        maybeBeginRefresh()
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
        releaseVelocity = if (ev.actionMasked == MotionEvent.ACTION_UP) {
          velocityTracker?.let {
            it.computeCurrentVelocity(1000)
            it.yVelocity
          } ?: 0f
        } else {
          0f
        }
        velocityTracker?.recycle()
        velocityTracker = null
        ownDrag = false
        dragging = false
        triggered = false
        NativeGestureUtil.notifyNativeGestureEnded(this, ev)
        settle()
        releaseVelocity = 0f
      }
    }
    return true
  }

  // endregion

  // region Nested scrolling (the framework ScrollView speaks the ViewParent API)

  override fun onStartNestedScroll(child: View, target: View, axes: Int): Boolean =
    isEnabled && axes and SCROLL_AXIS_VERTICAL != 0

  override fun onNestedScrollAccepted(child: View, target: View, axes: Int) {
    super.onNestedScrollAccepted(child, target, axes)
    animator?.cancel()
    stopFlingWatch()
    dragging = true
    triggered = false
    releaseVelocity = 0f
    pull = PullMath.signedFingerTravel(offset, extent)
  }

  override fun onNestedPreScroll(target: View, dx: Int, dy: Int, consumed: IntArray) {
    // The content grew under a pull past its end (a page loaded at the end):
    // the shift becomes scroll, so the finger scrolls on from where it is.
    if (pull < 0f && target.canScrollVertically(1)) {
      target.scrollBy(0, ceil(-offset).toInt())
      pull = 0f
      moveTo(0f)
    }
    // The finger going back closes the gap before the list scrolls.
    if (dy > 0 && pull > 0f) {
      val used = min(dy, ceil(pull).toInt())
      pull = (pull - used).coerceAtLeast(0f)
      consumed[1] = used
      moveTo(PullMath.signedRubberBand(pull, extent))
    } else if (dy < 0 && pull < 0f) {
      val used = min(-dy, ceil(-pull).toInt())
      pull = (pull + used).coerceAtMost(0f)
      consumed[1] = -used
      moveTo(PullMath.signedRubberBand(pull, extent))
    }
  }

  override fun onNestedScroll(target: View, dxConsumed: Int, dyConsumed: Int, dxUnconsumed: Int, dyUnconsumed: Int) {
    // What the scroll view couldn't take is a pull past its top or its end.
    if (dyUnconsumed != 0) {
      pull -= dyUnconsumed
      moveTo(PullMath.signedRubberBand(pull, extent))
      maybeBeginRefresh()
    }
  }

  override fun onNestedPreFling(target: View, velocityX: Float, velocityY: Float): Boolean {
    if (offset == 0f) return false
    // Let go past an edge: the content springs back with the finger's speed.
    releaseVelocity = -velocityY
    return true
  }

  override fun onNestedFling(target: View, velocityX: Float, velocityY: Float, consumed: Boolean): Boolean {
    if (consumed && velocityY != 0f) watchFling(velocityY)
    return false
  }

  override fun onStopNestedScroll(child: View) {
    super.onStopNestedScroll(child)
    dragging = false
    triggered = false
    settle()
    releaseVelocity = 0f
  }

  // endregion

  // region A fling into an edge. The scroll view stops dead there; iOS carries
  // the fling's speed on past the edge into the bounce. Its position is read
  // each frame for that speed.

  private val choreographer = Choreographer.getInstance()
  private var watching = false
  private var watchDirection = 0
  private var watchLastY = 0
  private var watchLastTime = 0L
  private var watchStartTime = 0L
  /** The fling's speed over the last whole frame, px/s along the scroll. */
  private var watchSpeed = 0f
  private var watchStillFrames = 0
  private val flingFrame = Choreographer.FrameCallback { now -> onFlingFrame(now) }

  private fun watchFling(scrollVelocity: Float) {
    val view = target ?: return
    stopFlingWatch()
    watching = true
    watchDirection = if (scrollVelocity > 0f) 1 else -1
    watchLastY = view.scrollY
    watchLastTime = 0L
    watchStartTime = 0L
    watchSpeed = scrollVelocity
    watchStillFrames = 0
    choreographer.postFrameCallback(flingFrame)
  }

  private fun stopFlingWatch() {
    if (!watching) return
    watching = false
    choreographer.removeFrameCallback(flingFrame)
  }

  private fun onFlingFrame(now: Long) {
    if (!watching) return
    val view = target
    if (view == null || dragging) {
      stopFlingWatch()
      return
    }
    val y = view.scrollY
    if (watchLastTime == 0L) {
      watchStartTime = now
    } else {
      if (!view.canScrollVertically(watchDirection)) {
        stopFlingWatch()
        // The frame that reached the edge was cut short there: the speed is the frame's before.
        bounceOffEdge(-watchSpeed)
        return
      }
      val seconds = (now - watchLastTime) / 1_000_000_000f
      if (y == watchLastY) {
        watchStillFrames++
      } else {
        watchStillFrames = 0
        if (seconds > 0f) watchSpeed = (y - watchLastY) / seconds
      }
      if (watchStillFrames >= STILL_FRAMES || now - watchStartTime > MAX_WATCH_NS) {
        stopFlingWatch()
        return
      }
    }
    watchLastY = y
    watchLastTime = now
    choreographer.postFrameCallback(flingFrame)
  }

  private fun bounceOffEdge(velocity: Float) {
    if (dragging || abs(velocity) < minFlingVelocity) return
    // The edge was reached a frame ago: the bounce starts that far in.
    val frame = 1f / (display?.refreshRate?.takeIf { it > 0f } ?: 60f)
    springTo(0f, PullMath.bounceVelocity(velocity, bounceReach), headStart = frame)
  }

  /** How far past an edge a throw may carry the content. */
  private val bounceReach get() = min(MAX_BOUNCE_DP * density, extent * MAX_BOUNCE_SHARE)

  // endregion

  private fun maybeBeginRefresh() {
    if (pullEnabled && !refreshing && !triggered && offset >= triggerOffset) beginRefresh()
  }

  private fun beginRefresh() {
    refreshing = true
    triggered = true
    spinStart = SystemClock.uptimeMillis()
    val feedback = if (Build.VERSION.SDK_INT >= 34) {
      HapticFeedbackConstants.GESTURE_THRESHOLD_ACTIVATE
    } else {
      HapticFeedbackConstants.CONTEXT_CLICK
    }
    performHapticFeedback(feedback)
    onRefresh(emptyMap())
  }

  /** Called once JS has set its props: follow `refreshing`. */
  fun applyRefreshing() {
    if (refreshingProp == refreshing) return
    refreshing = refreshingProp
    if (refreshing) {
      spinStart = SystemClock.uptimeMillis()
      // Opened from code: show the spinner only when the list is at its top.
      val atTop = target?.canScrollVertically(-1) != true
      if (!dragging && atTop && offset >= 0f && offset < restOffset) animateTo(restOffset)
    } else if (!dragging && offset > 0f) {
      animateTo(0f)
    }
    invalidate()
  }

  private fun settle() {
    when {
      offset < 0f -> springTo(0f, releaseVelocity, capped = true)
      refreshing && offset > restOffset -> animateTo(restOffset)
      refreshing -> Unit // Left partly closed by the finger, as iOS leaves it.
      offset > 0f -> animateTo(0f)
    }
  }

  private fun animateTo(value: Float) {
    animator?.cancel()
    if (offset == value) return
    val closing = value == 0f
    animator = ValueAnimator.ofFloat(offset, value).apply {
      duration = if (closing) CLOSE_MS else REST_MS
      interpolator = DecelerateInterpolator(1.6f)
      addUpdateListener { moveTo(it.animatedValue as Float) }
      start()
    }
  }

  /**
   * Back to [rest] on UIScrollView's spring, starting at [throwVelocity] px/s
   * down the screen ([capped] as a finger's throw is). A throw back towards rest
   * hard enough to pass it goes on as the scroll view's own fling. [headStart]
   * seconds of it have already passed.
   */
  private fun springTo(rest: Float, throwVelocity: Float, capped: Boolean = false, headStart: Float = 0f) {
    animator?.cancel()
    val x0 = offset - rest
    if (x0 == 0f && throwVelocity == 0f) return
    // Content that can scroll that way scrolls on as the scroll view's fling.
    val scrollsOn = target?.canScrollVertically(if (throwVelocity > 0f) -1 else 1) == true
    val velocity = if (capped) PullMath.releaseVelocity(x0, throwVelocity, bounceReach, scrollsOn) else throwVelocity
    val crossing = if (scrollsOn) PullMath.springCrossing(x0, velocity) else null
    val seconds = crossing ?: PullMath.springDuration(x0, velocity, SETTLE_PX)
    if (seconds <= 0f) {
      moveTo(rest)
      return
    }
    animator = ValueAnimator.ofFloat(0f, 1f).apply {
      duration = (seconds * 1000f).toLong().coerceAtLeast(1L)
      // Time, not progress: the spring gives the position. The system's animation
      // scale still stretches it, as it does every animation.
      interpolator = LinearInterpolator()
      addUpdateListener {
        moveTo(rest + PullMath.springPosition(x0, velocity, it.animatedFraction * seconds))
      }
      addListener(object : AnimatorListenerAdapter() {
        private var cancelled = false

        override fun onAnimationCancel(animation: Animator) {
          cancelled = true
        }

        override fun onAnimationEnd(animation: Animator) {
          if (cancelled) return
          moveTo(rest)
          if (crossing != null) flingOn(PullMath.springVelocity(x0, velocity, crossing))
        }
      })
      if (headStart > 0f && headStart < seconds) currentPlayTime = (headStart * 1000f).toLong()
      start()
    }
  }

  /** The scroll view takes over a spring that passed rest, at its speed. */
  private fun flingOn(velocity: Float) {
    val view = target as? ScrollView ?: return
    if (abs(velocity) < minFlingVelocity) return
    val scrollVelocity = -velocity
    view.fling(scrollVelocity.toInt())
    watchFling(scrollVelocity)
  }

  private fun moveTo(value: Float) {
    offset = value
    target?.translationY = value
    if (!dragging) pull = PullMath.signedFingerTravel(value, extent)
    reportPastEnd()
    invalidate()
  }

  /**
   * A scroll event with the content's offset past its end, as UIScrollView
   * reports a bounce: JS (the end-of-page wave) reads the pull from it. Once
   * more on the way back, so JS sees it land.
   */
  private fun reportPastEnd() {
    if (offset >= 0f && !reportedPastEnd) return
    reportedPastEnd = offset < 0f
    val view = target as? ViewGroup ?: return
    val content = view.getChildAt(0) ?: return
    val reactContext = view.context as? ReactContext ?: return
    val dispatcher = UIManagerHelper.getEventDispatcher(reactContext) ?: return
    val pastEnd = (-offset).coerceAtLeast(0f)
    dispatcher.dispatchEvent(
      ScrollEvent.obtain(
        UIManagerHelper.getSurfaceId(view),
        view.id,
        ScrollEventType.SCROLL,
        view.scrollX.toFloat(),
        view.scrollY + pastEnd,
        0f,
        0f,
        content.width,
        content.height,
        view.width,
        view.height,
      ),
    )
  }

  override fun onDetachedFromWindow() {
    animator?.cancel()
    animator = null
    stopFlingWatch()
    velocityTracker?.recycle()
    velocityTracker = null
    // Leaving mid-bounce or mid-drag (a tab switch, a push): back at rest at
    // once, and JS hears it land, or the page comes back shifted.
    ownDrag = false
    dragging = false
    val rest = if (refreshing && offset > 0f) restOffset else 0f
    if (offset != rest) moveTo(rest)
    super.onDetachedFromWindow()
  }

  override fun dispatchDraw(canvas: Canvas) {
    // The spinner sits behind the content, which uncovers it as it moves down.
    if (pullEnabled && offset > progressOffset) drawSpinner(canvas)
    super.dispatchDraw(canvas)
  }

  private fun drawSpinner(canvas: Canvas) {
    val cx = width / 2f
    val cy = spinnerCentre
    val outer = SPINNER_RADIUS_DP * density
    val inner = outer * 0.48f
    // Fades in as the content clears it, and out as the content closes over it.
    val reveal = ((offset - progressOffset) / (SPINNER_AREA_DP * density * 0.6f)).coerceIn(0f, 1f)
    val shown: Int
    val head: Int
    if (refreshing) {
      shown = SPOKES
      head = (((SystemClock.uptimeMillis() - spinStart) / STEP_MS) % SPOKES).toInt()
    } else {
      val progress = PullMath.progress(offset, progressOffset + SPINNER_AREA_DP * density * 0.4f, triggerOffset)
      shown = PullMath.spokesShown(progress, SPOKES)
      head = -1
    }
    for (i in 0 until shown) {
      // Spoke 0 points up; they're added clockwise.
      val angle = Math.toRadians(i * 360.0 / SPOKES - 90.0)
      val alpha = if (head >= 0) PullMath.spokeAlpha(i, head, SPOKES, SPOKE_FLOOR) else PULL_ALPHA
      paint.alpha = (255 * alpha * reveal * Color.alpha(tint) / 255f).toInt()
      val c = cos(angle).toFloat()
      val s = sin(angle).toFloat()
      canvas.drawLine(cx + c * inner, cy + s * inner, cx + c * outer, cy + s * outer, paint)
    }
    if (refreshing) postInvalidateOnAnimation()
  }

  private companion object {
    const val SPOKES = 8
    const val SPOKE_WIDTH_DP = 2.6f
    const val SPINNER_RADIUS_DP = 10f
    const val SPOKE_FLOOR = 0.25f
    const val PULL_ALPHA = 0.75f
    /** One spoke a step: a turn in about 0.8 s. */
    const val STEP_MS = 100L
    /** The gap the content rests below while refreshing; the spinner is centred in it. */
    const val SPINNER_AREA_DP = 60f
    /** How far the content must come down for the refresh to start. */
    const val TRIGGER_DP = 96f
    const val REST_MS = 220L
    const val CLOSE_MS = 340L
    /** The spring is done within half a pixel, as UIScrollView's. */
    const val SETTLE_PX = 0.5f
    /** A fling's bounce goes at most this far past the edge, and at most this share of the page. */
    const val MAX_BOUNCE_DP = 100f
    const val MAX_BOUNCE_SHARE = 0.15f
    /** A fling that stands still this many frames has ended short of the edge. */
    const val STILL_FRAMES = 3
    const val MAX_WATCH_NS = 6_000_000_000L
  }
}
