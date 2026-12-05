package expo.modules.herocarousel

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class HeroCarouselModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("HeroCarousel")

    View(HeroCarouselExpoView::class) {
      Events("onItemPress", "onFilterToggle")

      // One JSON string, for iOS, where `try? prop.set` swallows a failed typed conversion.
      Prop("payload") { view: HeroCarouselExpoView, payload: String ->
        view.setPayload(payload)
      }

      // The composition is pinned to the Activity: nothing else tears it down.
      OnViewDestroys { view: HeroCarouselExpoView ->
        view.dispose()
      }
    }
  }
}
