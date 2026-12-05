package expo.modules.pullrefresh

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.os.Build
import android.os.SystemClock
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.animation.DecelerateInterpolator
import com.facebook.react.uimanager.events.NativeGestureUtil
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

/**
 * Pull to refresh as iOS does it: the scroll view follows the finger down with
 * UIScrollView's rubber band, a spinner draws itself spoke by spoke in the gap
 * above it, the refresh starts once the pull passes the trigger (with a tick of
 * haptics), the content rests below the spinner while it runs, and it springs
 * back when JS sets `refreshing` false.
 *
 * React Native's ScrollView makes its `refreshControl` the parent of the native
 * scroll view on Android, so this view wraps it and listens to it as its nested
 * scrolling parent. The scroll view keeps every touch: horizontal rows inside
 * it, flings and its own stretch at the bottom are untouched. A pull only
 * starts from a gesture that begins at the top, as with SwipeRefreshLayout.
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
  var pullEnabled = true

  /** What JS last said. */
  var refreshingProp = false

  /** The refresh is running, from the trigger (or JS) until JS ends it. */
  private var refreshing = false

  /** The finger's travel past the top; the content sits at its rubber band. */
  private var pull = 0f
  private var offset = 0f
  private var dragging = false
  /** This gesture has started a refresh: one per pull, even if JS ends it with the finger still down. */
  private var triggered = false
  private var animator: ValueAnimator? = null
  private var spinStart = 0L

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
    child.translationY = offset
  }

  // region Own drag, for content shorter than the screen. ScrollView won't take a
  // gesture it can't scroll (and React Native's views take the touch first), so
  // nothing reaches the nested-scroll path below: this view takes it instead,
  // as SwipeRefreshLayout does.

  private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop
  private var downX = 0f
  private var downY = 0f
  private var lastY = 0f
  private var ownDrag = false

  private fun cannotScroll(): Boolean {
    val view = target ?: return false
    return !view.canScrollVertically(-1) && !view.canScrollVertically(1)
  }

  override fun onInterceptTouchEvent(ev: MotionEvent): Boolean {
    when (ev.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        target?.isNestedScrollingEnabled = true
        downX = ev.x
        downY = ev.y
        ownDrag = false
      }
      MotionEvent.ACTION_MOVE -> {
        if (!ownDrag && pullEnabled && isEnabled && !dragging && cannotScroll()) {
          val dy = ev.y - downY
          // Mostly vertical: a sideways swipe over a horizontal row stays the row's.
          val vertical = abs(dy) > abs(ev.x - downX)
          if (vertical && (dy > touchSlop || (offset > 0f && -dy > touchSlop))) startOwnDrag(ev)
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
    pull = PullMath.fingerTravel(offset, extent)
    parent?.requestDisallowInterceptTouchEvent(true)
    // React Native cancels the press its views had started.
    NativeGestureUtil.notifyNativeGestureStarted(this, ev)
  }

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(ev: MotionEvent): Boolean {
    if (!ownDrag) return false
    when (ev.actionMasked) {
      MotionEvent.ACTION_MOVE -> {
        pull = (pull + ev.y - lastY).coerceAtLeast(0f)
        lastY = ev.y
        moveTo(PullMath.rubberBand(pull, extent))
        if (!refreshing && !triggered && offset >= triggerOffset) beginRefresh()
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
        ownDrag = false
        dragging = false
        triggered = false
        NativeGestureUtil.notifyNativeGestureEnded(this, ev)
        settle()
      }
    }
    return true
  }

  // endregion

  // region Nested scrolling (the framework ScrollView speaks the ViewParent API)

  override fun onStartNestedScroll(child: View, target: View, axes: Int): Boolean {
    if (!pullEnabled || !isEnabled || axes and SCROLL_AXIS_VERTICAL == 0) return false
    return offset > 0f || !target.canScrollVertically(-1)
  }

  override fun onNestedScrollAccepted(child: View, target: View, axes: Int) {
    super.onNestedScrollAccepted(child, target, axes)
    animator?.cancel()
    dragging = true
    triggered = false
    pull = PullMath.fingerTravel(offset, extent)
  }

  override fun onNestedPreScroll(target: View, dx: Int, dy: Int, consumed: IntArray) {
    // The finger going back up closes the gap before the list scrolls.
    if (dy > 0 && pull > 0f) {
      val used = min(dy, ceil(pull).toInt())
      pull = (pull - used).coerceAtLeast(0f)
      consumed[1] = used
      moveTo(PullMath.rubberBand(pull, extent))
    }
  }

  override fun onNestedScroll(target: View, dxConsumed: Int, dyConsumed: Int, dxUnconsumed: Int, dyUnconsumed: Int) {
    if (dyUnconsumed < 0) {
      pull -= dyUnconsumed
      moveTo(PullMath.rubberBand(pull, extent))
      if (!refreshing && !triggered && offset >= triggerOffset) beginRefresh()
    }
  }

  override fun onNestedPreFling(target: View, velocityX: Float, velocityY: Float): Boolean = offset > 0f

  override fun onStopNestedScroll(child: View) {
    super.onStopNestedScroll(child)
    dragging = false
    triggered = false
    settle()
  }

  // endregion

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
      if (!dragging && atTop && offset < restOffset) animateTo(restOffset)
    } else if (!dragging) {
      animateTo(0f)
    }
    invalidate()
  }

  private fun settle() {
    when {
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

  private fun moveTo(value: Float) {
    offset = value
    target?.translationY = value
    if (!dragging) pull = PullMath.fingerTravel(value, extent)
    invalidate()
  }

  override fun onDetachedFromWindow() {
    animator?.cancel()
    animator = null
    super.onDetachedFromWindow()
  }

  override fun dispatchDraw(canvas: Canvas) {
    // The spinner sits behind the content, which uncovers it as it moves down.
    if (offset > progressOffset) drawSpinner(canvas)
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
  }
}
