import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client/models";
import { Bitrate } from "@/components/BitrateSelector";
import type { DownloadFailureReason } from "./downloadErrors";

export interface TrickPlayData {
  path: string;
  size: number;
}

interface UserData {
  subtitleStreamIndex: number;
  audioStreamIndex: number;
  /** Whether the downloaded file was transcoded (has only one audio track). */
  isTranscoded: boolean;
}

export interface MediaTimeSegment {
  startTime: number;
  endTime: number;
  text: string;
}

export interface DownloadedItem {
  item: BaseItemDto;
  mediaSource: MediaSourceInfo;
  videoFilePath: string;
  videoFileSize: number;
  /** Missing on downloads saved before it existed. */
  videoFileName?: string;
  trickPlayData?: TrickPlayData;
  introSegments?: MediaTimeSegment[];
  creditSegments?: MediaTimeSegment[];
  recapSegments?: MediaTimeSegment[];
  commercialSegments?: MediaTimeSegment[];
  previewSegments?: MediaTimeSegment[];
  userData: UserData;
}

export interface DownloadedSeries {
  seriesInfo: BaseItemDto;
  seasons: Record<
    number,
    {
      episodes: Record<number, DownloadedItem>;
    }
  >;
}

export interface DownloadsDatabase {
  movies: Record<string, DownloadedItem>;
  series: Record<string, DownloadedSeries>;
  /** Items that are neither movies nor episodes. */
  other: Record<string, DownloadedItem>;
}

export type JobStatus = {
  /** Same as itemId. */
  id: string;
  inputUrl: string;
  item: BaseItemDto;
  itemId: string;
  deviceId: string;
  progress: number;
  status:
    | "downloading" // The job is actively downloading
    | "error" // The job encountered an error
    | "pending" // The job is waiting to start
    | "completed" // The job has finished downloading
    | "queued"; // The job is queued to start
  /** Why, on an "error" the downloader named a cause for. */
  failure?: DownloadFailureReason["kind"];
  timestamp: Date;
  mediaSource: MediaSourceInfo;
  maxBitrate: Bitrate;
  bytesDownloaded?: number;
  lastProgressUpdateTime?: Date;
  speed?: number;
  /** For a transcoded download, whose size is unknown until it finishes. */
  estimatedTotalSizeBytes?: number;
  startTime?: Date;
  isTranscoding?: boolean;
  /** Downloaded before the video starts, as are the segments below. */
  trickPlayData?: TrickPlayData;
  introSegments?: MediaTimeSegment[];
  creditSegments?: MediaTimeSegment[];
  recapSegments?: MediaTimeSegment[];
  commercialSegments?: MediaTimeSegment[];
  previewSegments?: MediaTimeSegment[];
  audioStreamIndex?: number;
  subtitleStreamIndex?: number;
};
