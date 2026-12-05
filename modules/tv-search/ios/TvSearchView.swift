import ExpoModulesCore
import SwiftUI

// RN tvOS notification names (RCTTVRemoteHandler.h): without them keystrokes never reach the native field.
private let RCTTVDisableGestureHandlersCancelTouchesNotification = Notification.Name(
  "RCTTVDisableGestureHandlersCancelTouchesNotification")
private let RCTTVEnableGestureHandlersCancelTouchesNotification = Notification.Name(
  "RCTTVEnableGestureHandlersCancelTouchesNotification")

#if os(tvOS)

  /// Search state, observable so placeholder and text update without rebuilding the SwiftUI tree.
  class TvSearchViewModel: ObservableObject {
    @Published var searchText: String = ""
    @Published var placeholder: String = "Search..."
    @Published var accentColor: Color = .white
    var onSearch: ((String) -> Void)?
  }

  /// Hosts `.searchable`, which renders a search bar only inside a NavigationView. No results grid: the body
  /// is transparent filler for the field and keyboard, and React Native draws the results below.
  struct TvSearchContentView: View {
    @ObservedObject var viewModel: TvSearchViewModel

    var body: some View {
      NavigationView {
        // Filler for `.searchable` to attach to, leaving the space to the native bar and keyboard.
        Color.clear
          .frame(maxWidth: .infinity, maxHeight: .infinity)
          .searchable(text: $viewModel.searchText, prompt: viewModel.placeholder)
          .onChange(of: viewModel.searchText) { newValue in
            viewModel.onSearch?(newValue)
          }
      }
      .tint(viewModel.accentColor)
    }
  }

  class TvSearchView: ExpoView {
    private var hostingController: UIHostingController<TvSearchContentView>?
    private let viewModel = TvSearchViewModel()
    private var gestureHandlersDisabled = false
    private var disabledGestureRecognizers: [UIGestureRecognizer] = []

    let onChangeText = EventDispatcher()

    required init(appContext: AppContext? = nil) {
      super.init(appContext: appContext)
      setupView()
    }

    deinit {
      NotificationCenter.default.removeObserver(self)
      hostingController?.willMove(toParent: nil)
      hostingController?.removeFromParent()
      #if !targetEnvironment(simulator)
        enableParentGestureRecognizers()
      #endif
      if gestureHandlersDisabled {
        NotificationCenter.default.post(
          name: RCTTVEnableGestureHandlersCancelTouchesNotification, object: nil)
      }
    }

    func setPlaceholder(_ value: String) {
      viewModel.placeholder = value
    }

    private func setupView() {
      viewModel.onSearch = { [weak self] query in
        self?.onChangeText(["text": query])
      }

      let controller = UIHostingController(rootView: TvSearchContentView(viewModel: viewModel))
      controller.view.backgroundColor = .clear
      hostingController = controller

      addSubview(controller.view)
      controller.view.translatesAutoresizingMaskIntoConstraints = false
      NSLayoutConstraint.activate([
        controller.view.topAnchor.constraint(equalTo: topAnchor),
        controller.view.bottomAnchor.constraint(equalTo: bottomAnchor),
        controller.view.leadingAnchor.constraint(equalTo: leadingAnchor),
        controller.view.trailingAnchor.constraint(equalTo: trailingAnchor),
      ])

      if let parentVC = parentViewController() {
        parentVC.addChild(controller)
        controller.didMove(toParent: parentVC)
      }

      // Release RN's remote gesture handling once the search keyboard is active, or keystrokes never arrive.
      NotificationCenter.default.addObserver(
        self, selector: #selector(handleTextFieldDidBeginEditing),
        name: UITextField.textDidBeginEditingNotification, object: nil)
      NotificationCenter.default.addObserver(
        self, selector: #selector(handleTextFieldDidEndEditing),
        name: UITextField.textDidEndEditingNotification, object: nil)
    }

    /// `.searchable` registers with tvOS focus only with real appearance events: contain the child VC as
    /// the view enters and leaves the window.
    override func didMoveToWindow() {
      super.didMoveToWindow()
      guard let controller = hostingController else { return }
      if window != nil {
        if controller.parent == nil, let parentVC = parentViewController() {
          parentVC.addChild(controller)
          controller.didMove(toParent: parentVC)
        }
      } else {
        controller.willMove(toParent: nil)
        controller.removeFromParent()
      }
    }

    private func parentViewController() -> UIViewController? {
      var responder: UIResponder? = self
      while let next = responder?.next {
        if let vc = next as? UIViewController { return vc }
        responder = next
      }
      return nil
    }

    @objc private func handleTextFieldDidBeginEditing(_ notification: Notification) {
      guard let textField = notification.object as? UITextField,
        let hostingView = hostingController?.view,
        textField.isDescendant(of: hostingView)
      else { return }

      guard !gestureHandlersDisabled else { return }
      gestureHandlersDisabled = true

      NotificationCenter.default.post(
        name: RCTTVDisableGestureHandlersCancelTouchesNotification, object: nil)

      #if !targetEnvironment(simulator)
        disableParentGestureRecognizers()
      #endif
    }

    @objc private func handleTextFieldDidEndEditing(_ notification: Notification) {
      guard let textField = notification.object as? UITextField,
        let hostingView = hostingController?.view,
        textField.isDescendant(of: hostingView)
      else { return }

      guard gestureHandlersDisabled else { return }
      gestureHandlersDisabled = false

      #if !targetEnvironment(simulator)
        enableParentGestureRecognizers()
      #endif

      NotificationCenter.default.post(
        name: RCTTVEnableGestureHandlersCancelTouchesNotification, object: nil)
    }

    private func disableParentGestureRecognizers() {
      disabledGestureRecognizers.removeAll()
      var currentView: UIView? = superview
      while let view = currentView {
        for recognizer in view.gestureRecognizers ?? [] {
          let isTapOrPress =
            recognizer is UITapGestureRecognizer || recognizer is UILongPressGestureRecognizer
          if isTapOrPress && recognizer.isEnabled {
            recognizer.isEnabled = false
            disabledGestureRecognizers.append(recognizer)
          }
        }
        currentView = view.superview
      }
    }

    private func enableParentGestureRecognizers() {
      for recognizer in disabledGestureRecognizers {
        recognizer.isEnabled = true
      }
      disabledGestureRecognizers.removeAll()
    }
  }

#else

  // Fallback for non-tvOS platforms (iOS).
  class TvSearchView: ExpoView {
    let onChangeText = EventDispatcher()
    func setPlaceholder(_ value: String) {}
  }

#endif
