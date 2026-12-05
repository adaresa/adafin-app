package expo.modules.pullrefresh

import android.graphics.Color
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PullRefreshModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PullRefresh")

    View(PullRefreshView::class) {
      Events("onRefresh")

      Prop("refreshing") { view: PullRefreshView, refreshing: Boolean ->
        view.refreshingProp = refreshing
      }

      // Changes after every onRefresh, so a refresh that ended before JS rendered
      // (refreshing stayed false) still reaches applyRefreshing below.
      Prop("ack") { _: PullRefreshView, _: Int -> }

      Prop("enabled") { view: PullRefreshView, enabled: Boolean? ->
        view.pullEnabled = enabled ?: true
      }

      Prop("progressViewOffset") { view: PullRefreshView, dp: Float? ->
        view.progressOffset = (dp ?: 0f) * view.resources.displayMetrics.density
      }

      Prop("tint") { view: PullRefreshView, tint: Int? ->
        view.tint = tint ?: Color.WHITE
      }

      OnViewDidUpdateProps { view: PullRefreshView ->
        view.applyRefreshing()
      }
    }
  }
}
