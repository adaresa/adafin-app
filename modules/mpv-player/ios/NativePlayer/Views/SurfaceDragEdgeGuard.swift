import CoreGraphics

/// Strips at the top and bottom left to the system: iOS delivers the start of a system
/// edge swipe to the app first. One minimum touch target.
let surfaceDragEdgeInset: CGFloat = 44

/// Such a drag does nothing until the finger lifts, whichever way it moves.
func surfaceDragStartsAtScreenEdge(startY: CGFloat, surfaceHeight: CGFloat) -> Bool {
	startY < surfaceDragEdgeInset || startY >= surfaceHeight - surfaceDragEdgeInset
}
