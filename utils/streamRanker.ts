import type {
  MediaSourceInfo,
  MediaStream,
} from "@jellyfin/sdk/lib/generated-client";

abstract class StreamRankerStrategy {
  abstract streamType: string;

  /** Codec, relative position and title: the signals audio and subtitles share. */
  protected baseScore(
    prevStream: MediaStream,
    stream: MediaStream,
    prevRelIndex: number,
    newRelIndex: number,
  ): number {
    let score = 0;

    if (prevStream.Codec === stream.Codec) {
      score += 1;
    }
    if (prevRelIndex === newRelIndex) {
      score += 1;
    }
    if (
      prevStream.DisplayTitle &&
      prevStream.DisplayTitle === stream.DisplayTitle
    ) {
      score += 2;
    }
    return score;
  }

  protected computeScore(
    prevStream: MediaStream,
    stream: MediaStream,
    prevRelIndex: number,
    newRelIndex: number,
  ): number {
    let score = this.baseScore(prevStream, stream, prevRelIndex, newRelIndex);
    // The language alone clears the threshold: another release of the same film
    // often encodes, titles and orders the track differently.
    if (
      prevStream.Language &&
      prevStream.Language !== "und" &&
      prevStream.Language === stream.Language
    ) {
      score += 3;
    }

    return score;
  }

  rankStream(
    prevIndex: number,
    prevSource: MediaSourceInfo,
    mediaStreams: MediaStream[],
    trackOptions: any,
  ): void {
    if (prevIndex === -1) {
      console.debug("AutoSet Subtitle - No Stream Set");
      trackOptions[`Default${this.streamType}StreamIndex`] = -1;
      // A deliberate "off" is a match too, so callers skip the language fallback.
      trackOptions.matched = true;
      return;
    }

    if (!prevSource.MediaStreams || !mediaStreams) {
      console.debug(`AutoSet ${this.streamType} - No MediaStreams`);
      return;
    }

    let bestStreamIndex = null;
    let bestStreamScore = 0;

    // By Index, not position: a library that drops embedded subtitles leaves
    // their Index unused, so the list has gaps.
    const prevStream = prevSource.MediaStreams.find(
      (stream) => stream.Index === prevIndex,
    );

    if (!prevStream) {
      console.debug(`AutoSet ${this.streamType} - No prevStream`);
      return;
    }

    console.debug(
      `AutoSet ${this.streamType} - Previous was ${prevStream.Index} - ${prevStream.DisplayTitle}`,
    );

    let prevRelIndex = 0;
    for (const stream of prevSource.MediaStreams) {
      if (stream.Type !== this.streamType) {
        continue;
      }

      if (stream.Index === prevIndex) {
        break;
      }

      prevRelIndex += 1;
    }

    let newRelIndex = 0;
    for (const stream of mediaStreams) {
      if (stream.Type !== this.streamType) {
        continue;
      }

      const score = this.computeScore(
        prevStream,
        stream,
        prevRelIndex,
        newRelIndex,
      );

      console.debug(
        `AutoSet ${this.streamType} - Score ${score} for ${stream.Index} - ${stream.DisplayTitle}`,
      );
      if (score > bestStreamScore && score >= 3) {
        bestStreamScore = score;
        bestStreamIndex = stream.Index;
      }

      newRelIndex += 1;
    }

    if (bestStreamIndex != null) {
      console.debug(
        `AutoSet ${this.streamType} - Using ${bestStreamIndex} score ${bestStreamScore}.`,
      );
      trackOptions[`Default${this.streamType}StreamIndex`] = bestStreamIndex;
      trackOptions.matched = true;
    } else {
      console.debug(
        `AutoSet ${this.streamType} - Threshold not met. Using default.`,
      );
    }
  }
}

class SubtitleStreamRanker extends StreamRankerStrategy {
  streamType = "Subtitle";

  /**
   * A language match (+3) clears the threshold on its own, and mode (forced /
   * hearing-impaired) breaks ties within it; another language never matches on
   * mode alone. With no usable language (common for SRT), mode, codec and
   * position are the identity, or an unlabeled pick would score at most 2.
   */
  protected computeScore(
    prevStream: MediaStream,
    stream: MediaStream,
    prevRelIndex: number,
    newRelIndex: number,
  ): number {
    let score = this.baseScore(prevStream, stream, prevRelIndex, newRelIndex);

    const prevHasLanguage =
      !!prevStream.Language && prevStream.Language !== "und";
    const languageMatches =
      prevHasLanguage && prevStream.Language === stream.Language;

    if (languageMatches) {
      score += 3;
    } else if (prevHasLanguage) {
      return score;
    }

    // IsForced / IsHearingImpaired may be undefined.
    if (!!prevStream.IsForced === !!stream.IsForced) {
      score += 2;
    }
    if (!!prevStream.IsHearingImpaired === !!stream.IsHearingImpaired) {
      score += 1;
    }

    return score;
  }
}

class AudioStreamRanker extends StreamRankerStrategy {
  streamType = "Audio";
}

class StreamRanker {
  private strategy: StreamRankerStrategy;

  constructor(strategy: StreamRankerStrategy) {
    this.strategy = strategy;
  }

  rankStream(
    prevIndex: number,
    prevSource: MediaSourceInfo,
    mediaStreams: MediaStream[],
    trackOptions: any,
  ) {
    this.strategy.rankStream(prevIndex, prevSource, mediaStreams, trackOptions);
  }
}

export { AudioStreamRanker, StreamRanker, SubtitleStreamRanker };
