import ExpoModulesCore
import Foundation

// Mirrored by modules/mpv-player/src/NativePlayerPresentation.types.ts. JS converts
// every Jellyfin tick to seconds or ms first.

struct CacheConfigRecord: Record {
	@Field var enabled: String?        // "auto", "yes", or "no"
	@Field var cacheSeconds: Int?
	@Field var maxBytes: Int?
	@Field var maxBackBytes: Int?
}

struct StreamConfigRecord: Record {
	@Field var url: String = ""
	@Field var headers: [String: String]?
	@Field var externalSubtitles: [String]?
	@Field var startPositionSec: Double?
	@Field var autoplay: Bool = true
	/// MPV track ids pre-resolved by JS (1-based; -1 disables subtitles).
	@Field var initialSubtitleMpvId: Int?
	@Field var initialAudioMpvId: Int?
	@Field var playMethod: String?     // "DirectPlay" | "DirectStream" | "Transcode"
	@Field var transcodeReasons: [String] = []
	@Field var cacheConfig: CacheConfigRecord?
	@Field var videoWidth: Int?
	@Field var videoHeight: Int?
}

struct MetadataRecord: Record {
	/// Tells whether a load() swap changed the item.
	@Field var itemId: String?
	@Field var title: String?
	@Field var subtitle: String?
	@Field var artworkUri: String?
	@Field var artworkHeaders: [String: String]?
	@Field var isEpisode: Bool = false
}

struct ChapterRecord: Record {
	@Field var name: String?
	@Field var startSec: Double = 0
}

struct MediaSegmentRecord: Record {
	/// "Intro" | "Outro" | "Recap" | "Commercial" | "Preview"
	@Field var type: String = ""
	@Field var startSec: Double = 0
	@Field var endSec: Double = 0
	/// "ask" | "auto", resolved by JS from the settings; "none" segments are not sent.
	@Field var skipMode: String = "ask"
}

struct TrickplayRecord: Record {
	@Field var intervalMs: Double = 0  // Jellyfin Interval
	@Field var tileCols: Int = 0       // Jellyfin TileWidth (tiles per row)
	@Field var tileRows: Int = 0       // Jellyfin TileHeight (tiles per column)
	@Field var thumbWidth: Double = 0  // px per thumbnail
	@Field var thumbHeight: Double = 0
	/// Per-sheet URLs built by JS: ApiKey URLs online, file:// paths offline.
	@Field var sheetUrls: [String] = []
	@Field var headers: [String: String]?
}

struct NextEpisodeRecord: Record {
	@Field var itemId: String = ""
	@Field var title: String = ""
	@Field var subtitle: String?
	@Field var imageUrl: String?
	/// 0 = no countdown, only the button.
	@Field var countdownSeconds: Double = 0
	/// The autoplay cap is reached: EOF asks "Still watching?" (countdownSeconds is 0).
	@Field var stillWatchingRequired: Bool = false
}

struct TrackMenuItemRecord: Record {
	@Field var label: String = ""
	@Field var jellyfinIndex: Int = -1
	@Field var selected: Bool = false
	/// Selecting it renegotiates the stream in JS, so no optimistic checkmark.
	@Field var requiresReload: Bool = false
}

struct TrackMenusRecord: Record {
	/// Includes the "Off" item (jellyfinIndex = -1), labeled by JS i18n.
	@Field var subtitles: [TrackMenuItemRecord] = []
	@Field var audio: [TrackMenuItemRecord] = []
	/// jellyfinIndex is the bitrate in bps, -1 = "Max", -2 = "Auto". Empty offline.
	@Field var quality: [TrackMenuItemRecord] = []
}

struct EpisodeListItemRecord: Record {
	@Field var itemId: String = ""
	@Field var title: String = ""
	@Field var indexNumber: Int?
	@Field var imageUrl: String?
	/// 0-100.
	@Field var progressPercent: Double = 0
	@Field var isCurrent: Bool = false
}

struct SubtitleSearchLanguageRecord: Record {
	@Field var code: String = ""   // ISO 639-2 three-letter code, e.g. "eng"
	@Field var name: String = ""   // Display name from JS i18n
}

struct SubtitleSearchResultRecord: Record {
	@Field var id: String = ""
	@Field var name: String = ""
	@Field var providerName: String = ""
	@Field var format: String?
	@Field var language: String?
	@Field var communityRating: Double?
	@Field var downloadCount: Int?
	@Field var isHashMatch: Bool = false
	@Field var hearingImpaired: Bool = false
	@Field var aiTranslated: Bool = false
}

struct SubtitleSearchStateRecord: Record {
	/// "idle" | "searching" | "results" | "error" | "downloading" | "applied"
	@Field var status: String = "idle"
	@Field var results: [SubtitleSearchResultRecord] = []
	@Field var errorMessage: String?
}

struct SubtitleStyleRecord: Record {
	@Field var scale: Double?
	@Field var scaleLocked: Bool = false
	@Field var marginY: Int?
	@Field var alignX: String?
	@Field var alignY: String?
	@Field var color: String?
	@Field var font: String?
	@Field var background: String?
	@Field var backgroundPadding: Int?
	@Field var assOverride: String?
}

/// "#RRGGBB" each, from the app's own theme.
struct PlayerColorsRecord: Record {
	@Field var accent: String?
	@Field var onAccent: String?
	@Field var accentText: String?
}

struct UIOptionsRecord: Record {
	@Field var colors: PlayerColorsRecord?
	@Field var orientationLock: String = "landscape"  // "landscape" | "none"
	@Field var allowPip: Bool = true
	@Field var seekForwardSec: Double = 10
	@Field var seekBackwardSec: Double = 10
	@Field var initialPlaybackSpeed: Double = 1.0
	@Field var hapticsEnabled: Bool = true
	@Field var showVolumeSlider: Bool = true
	@Field var showBrightnessSlider: Bool = true
	@Field var horizontalSwipeSeekEnabled: Bool = true
	@Field var brightnessSwipeEnabled: Bool = true
	@Field var volumeSwipeEnabled: Bool = true
	@Field var holdToSpeedEnabled: Bool = true
	@Field var holdToSpeedRate: Double = 2.0
	@Field var pinchToZoomEnabled: Bool = true
	@Field var doubleTapToSeekEnabled: Bool = false
	@Field var confirmExitEnabled: Bool = true
	/// The phone's More panel offers the technical info.
	@Field var technicalInfoEnabled: Bool = false
	@Field var subtitleSearchEnabled: Bool = false
	@Field var subtitleSearchLanguages: [SubtitleSearchLanguageRecord] = []
	@Field var subtitleSearchDefaultLanguage: String = "eng"
	/// Labels from JS i18n; a missing key falls back to English.
	@Field var strings: [String: String] = [:]
}

struct SyncPlayPlaylistItemRecord: Record {
	@Field var itemId: String = ""
	@Field var playlistItemId: String = ""
	@Field var title: String = ""
	@Field var subtitle: String?
	@Field var imageUrl: String?
}

struct SyncPlayStateRecord: Record {
	@Field var groupId: String = ""
	@Field var groupName: String = ""
	@Field var status: String = ""
	@Field var connected: Bool = false
	@Field var busy: Bool = false
	@Field var error: String?
	@Field var playlist: [SyncPlayPlaylistItemRecord] = []
	@Field var currentPlaylistItemId: String?
	@Field var repeatMode: String = "RepeatNone"
	@Field var shuffleMode: String = "Sorted"
	@Field var ignoreWait: Bool = false
	@Field var hasNext: Bool = false
	@Field var hasPrevious: Bool = false
	@Field var strings: [String: String] = [:]
}

struct SyncPlayCommandRecord: Record {
	@Field var commandId: String = ""
	@Field var groupId: String = ""
	@Field var playlistItemId: String = ""
	@Field var command: String = ""
	@Field var executeAtMs: Double = 0
	@Field var positionSec: Double = 0
}

struct PlayerPresentConfigRecord: Record {
	@Field var syncPlay: SyncPlayStateRecord?
	@Field var stream: StreamConfigRecord = StreamConfigRecord()
	@Field var metadata: MetadataRecord?
	/// Proxy auth headers for the thumbnails the player loads itself.
	@Field var imageHeaders: [String: String]?
	@Field var chapters: [ChapterRecord] = []
	@Field var segments: [MediaSegmentRecord] = []
	@Field var trickplay: TrickplayRecord?
	@Field var nextEpisode: NextEpisodeRecord?
	@Field var episodeList: [EpisodeListItemRecord] = []
	@Field var tracks: TrackMenusRecord?
	@Field var subtitleStyle: SubtitleStyleRecord?
	@Field var ui: UIOptionsRecord = UIOptionsRecord()
	/// iOS builds mpv only and refuses any other name (NativeEngineKind).
	@Field var engine: String?
}

extension StreamConfigRecord {
	/// nil for an unparseable URL.
	func toVideoLoadConfig() -> VideoLoadConfig? {
		guard let videoURL = URL(string: url) else { return nil }
		var config = VideoLoadConfig(
			url: videoURL,
			headers: headers,
			externalSubtitles: externalSubtitles,
			startPosition: startPositionSec,
			autoplay: autoplay,
			initialSubtitleId: initialSubtitleMpvId,
			initialAudioId: initialAudioMpvId,
			cacheEnabled: cacheConfig?.enabled,
			cacheSeconds: cacheConfig?.cacheSeconds,
			demuxerMaxBytes: cacheConfig?.maxBytes,
			demuxerMaxBackBytes: cacheConfig?.maxBackBytes
		)
		config.requestedURL = url
		return config
	}
}
