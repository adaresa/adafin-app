package expo.modules.herocarousel

import android.annotation.SuppressLint
import android.content.Context
import android.view.MotionEvent
import android.view.ViewConfiguration
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.ViewCompositionStrategy
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.setViewTreeLifecycleOwner
import androidx.savedstate.SavedStateRegistryOwner
import androidx.savedstate.setViewTreeSavedStateRegistryOwner
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import kotlin.math.abs

/**
 * Hosts the Compose carousel in the React Native view tree. A plain [ExpoView] with its own
 * [ComposeView], not `ExpoComposeView`: registering that calls Pika compiler-plugin intrinsics the
 * plugin never compiles in a module built inside the app, and the app throws at startup.
 */
@SuppressLint("ViewConstructor")
class HeroCarouselExpoView(context: Context, appContext: AppContext) :
  ExpoView(context, appContext) {

  private val payload = mutableStateOf(HeroPayload.EMPTY)

  private val onItemPress by EventDispatcher()
  private val onFilterToggle by EventDispatcher()

  private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop
  private var downX = 0f
  private var downY = 0f

  private val composeView = ComposeView(context).also { view ->
    view.id = generateViewId()
    view.layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT)
    // Owned by the Activity: react-native-screens destroys the fragment's lifecycle on every tab
    // switch, and the composition would dispose for good (a blank hero after leaving Home).
    val activity = appContext.currentActivity
    if (activity is LifecycleOwner && activity is SavedStateRegistryOwner) {
      view.setViewTreeLifecycleOwner(activity)
      view.setViewTreeSavedStateRegistryOwner(activity)
      view.setViewCompositionStrategy(
        ViewCompositionStrategy.DisposeOnLifecycleDestroyed(activity.lifecycle)
      )
    } else {
      view.setViewCompositionStrategy(
        ViewCompositionStrategy.DisposeOnViewTreeLifecycleDestroyed
      )
    }
    view.setContent {
      HeroCarouselRoot(
        payload = payload.value,
        onItemPress = { id -> onItemPress(mapOf("id" to id)) },
        onFilterToggle = { key -> onFilterToggle(mapOf("key" to key)) }
      )
    }
  }

  // React Native ignores a native view's own requestLayout, which Compose sends on every resize, so
  // the relayout is posted here: once per frame and never for a dropped view, where expo's
  // `shouldUseAndroidLayout` posts one per call.
  override val shouldUseAndroidLayout = false

  private var disposed = false
  private var relayoutPending = false

  override fun requestLayout() {
    super.requestLayout()
    if (relayoutPending) {
      return
    }
    relayoutPending = true
    post {
      // Cleared first, so a requestLayout the pass provokes schedules the next one.
      relayoutPending = false
      if (!disposed && isAttachedToWindow) {
        measureAndLayout()
      }
    }
  }

  /**
   * Without a window, measures to React Native's size and keeps the ComposeView out of it: React
   * Native measures detached views too, and a ComposeView's first measure creates its composition,
   * which throws "Cannot locate windowRecomposer". It composes on attach instead.
   */
  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    if (!isAttachedToWindow) {
      setMeasuredDimension(
        getDefaultSize(suggestedMinimumWidth, widthMeasureSpec),
        getDefaultSize(suggestedMinimumHeight, heightMeasureSpec)
      )
      return
    }
    super.onMeasure(widthMeasureSpec, heightMeasureSpec)
  }

  init {
    // Card shadows and the scaled neighbour cards draw outside our bounds.
    clipChildren = false
    clipToPadding = false
    addView(composeView)
  }

  /** A failed parse keeps the previous payload, as on iOS. */
  fun setPayload(json: String) {
    val parsed = HeroPayload.parse(json) ?: return
    if (parsed != payload.value) {
      payload.value = parsed
    }
  }

  /** The composition outlives detachment, so it goes here, or the Activity's lifecycle keeps the view alive. */
  fun dispose() {
    disposed = true
    composeView.setViewCompositionStrategy(
      ViewCompositionStrategy.DisposeOnDetachedFromWindow
    )
    composeView.disposeComposition()
  }

  /**
   * Claims a gesture once it reads as horizontal, or the vertical ScrollView around the hero steals
   * diagonal swipes mid-page. The framework clears the flag on the next ACTION_DOWN.
   */
  override fun onInterceptTouchEvent(ev: MotionEvent): Boolean {
    when (ev.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downX = ev.x
        downY = ev.y
      }

      MotionEvent.ACTION_MOVE -> {
        val dx = abs(ev.x - downX)
        val dy = abs(ev.y - downY)
        if (dx > touchSlop && dx > dy) {
          parent?.requestDisallowInterceptTouchEvent(true)
        }
      }
    }
    return super.onInterceptTouchEvent(ev)
  }
}
