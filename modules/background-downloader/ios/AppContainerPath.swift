import Foundation

/// Where a destination stored before an app update is now: an update can move the app's container (its
/// path holds a UUID), while a queued download's destination, kept in the App Group, names the old one.
enum AppContainerPath {
  /// `path` in the current container when it lies at the same place in a sibling one (the
  /// same directory of containers, any UUID), and unchanged otherwise. `documents` is the
  /// current Documents directory, which sits at the top of the container.
  static func current(_ path: String, documents: URL) -> String {
    let container = withoutPrivate(documents.standardizedFileURL.deletingLastPathComponent().path)
    let stored = withoutPrivate(path)
    if stored.hasPrefix(container + "/") { return path }

    let containerComponents = container.split(separator: "/", omittingEmptySubsequences: false)
    // Root, containers directory, container: a shorter path has no sibling to have moved from.
    guard containerComponents.count >= minimumContainerComponents else { return path }
    let containers = containerComponents.dropLast().joined(separator: "/")
    guard stored.hasPrefix(containers + "/") else { return path }

    // What follows the directory of containers is the old container's UUID, then the place in it.
    let inContainers = stored.dropFirst(containers.count + 1)
    guard let slash = inContainers.firstIndex(of: "/") else { return path }
    let place = inContainers[inContainers.index(after: slash)...]
    guard slash != inContainers.startIndex, !place.isEmpty else { return path }
    // ".." could lead out of the container: only a destination that stays in it moves.
    let moved = URL(fileURLWithPath: container + "/" + place).standardizedFileURL.path
    guard moved.hasPrefix(container + "/") else { return path }
    return moved
  }

  private static let minimumContainerComponents = 3

  /// "/private/var" is the same directory as "/var" on iOS, and a path can name either.
  private static func withoutPrivate(_ path: String) -> String {
    path.hasPrefix("/private/") ? String(path.dropFirst("/private".count)) : path
  }
}
