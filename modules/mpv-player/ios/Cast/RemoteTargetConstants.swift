import Foundation

/// The fake receivers' pace (FakeCastDevices) and the SDK port's bounded waits.
enum RemoteTargetConstants {
  /// How long after a suspension the SDK may end or resume a lost session itself: it took 15 to 30 s, and
  /// asked to end it earlier it kept it suspended for good.
  static let suspendedOwnEndMs = 45_000.0
  /// How long an end the port asked for, a switch's or a lost session's, may take before the start waiting on it fails.
  static let sessionEndWaitMs = 10_000.0
  /// How long a start that waited on an end waits for its receiver to list again: after the SDK ended a lost
  /// session, the list could miss it for a few seconds.
  static let receiverBackWaitMs = 20_000.0

  // Long enough for a tier 1 flow to see each state.
  static let fakeConnectDelayMs = 600.0
  static let fakeEndDelayMs = 300.0
  /// How long a fake receiver takes to report back the volume it was set to, as a real one does.
  static let fakeVolumeEchoMs = 100.0
}
