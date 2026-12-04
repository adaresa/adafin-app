import SwiftUI
import UIKit

#if os(iOS)

/// Image loader with an in-memory cache. Every request carries the JS custom headers, for servers behind
/// an auth proxy (Cloudflare Access, Pangolin, ...).
final class HeroImageLoader {
  static let shared = HeroImageLoader()

  private let cache = NSCache<NSString, UIImage>()

  private init() {
    cache.totalCostLimit = 64 * 1024 * 1024
  }

  func cached(_ urlString: String) -> UIImage? {
    cache.object(forKey: urlString as NSString)
  }

  func load(_ urlString: String, headers: [String: String]) async -> UIImage? {
    if let hit = cached(urlString) {
      return hit
    }
    guard let url = URL(string: urlString) else {
      return nil
    }
    var request = URLRequest(url: url)
    for (key, value) in headers {
      request.setValue(value, forHTTPHeaderField: key)
    }
    guard
      let (data, response) = try? await URLSession.shared.data(for: request),
      let http = response as? HTTPURLResponse,
      (200..<300).contains(http.statusCode),
      let image = UIImage(data: data)
    else {
      return nil
    }
    // Cost is the decoded bitmap, not the much smaller JPEG download, or eviction would never trigger.
    let cost = image.cgImage.map { $0.bytesPerRow * $0.height } ?? data.count
    cache.setObject(image, forKey: urlString as NSString, cost: cost)
    return image
  }
}

struct RemoteHeroImage: View {
  let urlString: String?
  let headers: [String: String]

  @State private var image: UIImage?

  var body: some View {
    ZStack {
      LinearGradient(
        colors: [Color(white: 0.16), Color(white: 0.10)],
        startPoint: .topLeading,
        endPoint: .bottomTrailing
      )
      if let image {
        Image(uiImage: image)
          .resizable()
          .aspectRatio(contentMode: .fill)
          .transition(.opacity)
      }
    }
    .task(id: urlString) {
      guard let urlString else {
        image = nil
        return
      }
      if let hit = HeroImageLoader.shared.cached(urlString) {
        image = hit
        return
      }
      let loaded = await HeroImageLoader.shared.load(urlString, headers: headers)
      if !Task.isCancelled {
        withAnimation(.easeIn(duration: 0.25)) {
          image = loaded
        }
      }
    }
  }
}

/// The title at once, the logo artwork once loaded, so items without a logo still get a heading.
struct HeroLogoView: View {
  let urlString: String?
  let headers: [String: String]
  let title: String

  @State private var logo: UIImage?

  var body: some View {
    Group {
      if let logo {
        Image(uiImage: logo)
          .resizable()
          .aspectRatio(contentMode: .fit)
          // A fixed height: a flexible one gave its room up and the synopsis got one line instead of two.
          .frame(maxWidth: .infinity, minHeight: 32, maxHeight: 32, alignment: .leading)
      } else {
        Text(title)
          .font(.system(size: 17, weight: .bold))
          .foregroundStyle(.white)
          .lineLimit(1)
      }
    }
    .task(id: urlString) {
      guard let urlString else {
        logo = nil
        return
      }
      let loaded = await HeroImageLoader.shared.load(urlString, headers: headers)
      if !Task.isCancelled {
        logo = loaded
      }
    }
  }
}

#endif
