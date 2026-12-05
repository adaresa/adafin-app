import ExpoModulesCore

public class HeroCarouselModule: Module {
  public func definition() -> ModuleDefinition {
    Name("HeroCarousel")

    View(HeroCarouselExpoView.self) {
      Events("onItemPress", "onFilterToggle")

      // One JSON string prop: expo-modules-core applies view props with `try? prop.set(...)`, so a failed
      // Record conversion is swallowed and the view renders empty. A String can't fail that way.
      Prop("payload") { (view: HeroCarouselExpoView, payload: String) in
        view.setPayload(payload)
      }
    }
  }
}
