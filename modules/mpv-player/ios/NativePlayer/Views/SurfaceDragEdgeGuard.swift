import CoreGraphics

/// Strips at the top and bottom left to the system: iOS delivers the start of a system
/// edge swipe to the app first. One minimum touch target.
let surfaceDragEdgeInset: CGFloat = 44

/// Such a drag does nothing until the finger lifts, whichever way it moves.
func surfaceDragStartsAtScreenEdge(startY: CGFloat, surfaceHeight: CGFloat) -> Bool {
	startY < surfaceDragEdgeInset || startY >= surfaceHeight - surfaceDragEdgeInset
}

/// Shorter sideways drags do nothing.
let surfaceSwipeMinTravel: CGFloat = 60

/// Whether a sideways swipe skips forward or back, or nil for none. One from a side edge
/// is the "go back" gesture: it once scrubbed a film to its end.
func surfaceSwipeSkipsForward(startX: CGFloat, surfaceWidth: CGFloat, travel: CGFloat) -> Bool? {
	guard startX >= surfaceDragEdgeInset, startX < surfaceWidth - surfaceDragEdgeInset,
		abs(travel) >= surfaceSwipeMinTravel
	else { return nil }
	return travel > 0
}
