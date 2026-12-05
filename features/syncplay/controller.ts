import { SyncPlayGroupSync } from "./groupSync";
import { REPEAT_MODES, SHUFFLE_MODES, ticks } from "./protocol";
import type {
  SyncPlayQueueMode,
  SyncPlayRepeatMode,
  SyncPlayShuffleMode,
} from "./types";

// The server owns the queue and playback state: only explicit user requests write it, player events
// report readiness and drift. Reference: jellyfin-web v10.11.7 plugins/syncPlay/core.
export class SyncPlayController extends SyncPlayGroupSync {
  private requirePlaylistItems(ids: string[]) {
    if (
      !ids.length ||
      ids.some(
        (id) =>
          !this.queue?.Playlist.some((item) => item.PlaylistItemId === id),
      )
    )
      throw new Error("Invalid SyncPlay playlist item");
  }

  playItems = (ids: string[], index = 0, startPositionTicks = 0) => {
    if (
      !ids.length ||
      ids.some((id) => !id) ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= ids.length
    )
      return Promise.reject(new Error("Invalid SyncPlay queue"));
    const items = [...ids];
    return this.returning(() =>
      this.playbackRequest(() =>
        this.transport.playItems(items, index, ticks(startPositionTicks)),
      ),
    );
  };
  queueItems = (ids: string[], mode: SyncPlayQueueMode = "Queue") => {
    if (
      !ids.length ||
      ids.some((id) => !id) ||
      !["Queue", "QueueNext"].includes(mode)
    )
      return Promise.reject(new Error("Invalid SyncPlay queue request"));
    const items = [...ids];
    return this.playbackRequest(() => this.transport.queueItems(items, mode));
  };
  removePlaylistItems = (playlistItemIds: string[]) => {
    const ids = [...playlistItemIds];
    return this.playbackRequest(() => {
      this.requirePlaylistItems(ids);
      return this.transport.removePlaylistItems(ids, false, false);
    });
  };
  clearPlaylist = (clearPlayingItem = false) =>
    this.playbackRequest(() =>
      this.transport.removePlaylistItems([], true, clearPlayingItem),
    );
  movePlaylistItem = (playlistItemId: string, newIndex: number) =>
    this.playbackRequest(() => {
      this.requirePlaylistItems([playlistItemId]);
      if (
        !Number.isInteger(newIndex) ||
        newIndex < 0 ||
        newIndex >= (this.queue?.Playlist.length ?? 0)
      )
        throw new Error("Invalid SyncPlay playlist index");
      return this.transport.movePlaylistItem(playlistItemId, newIndex);
    });
  requestPlaylistItem = (playlistItemId: string) => {
    const request = () =>
      this.playbackRequest(() => {
        this.requirePlaylistItems([playlistItemId]);
        return this.transport.setPlaylistItem(playlistItemId);
      });
    // Picking what the group plays is asking to watch it.
    return this.queue?.Playlist.some((i) => i.PlaylistItemId === playlistItemId)
      ? this.returning(request)
      : request();
  };
  setRepeatMode = (mode: SyncPlayRepeatMode) => {
    if (!REPEAT_MODES.includes(mode))
      return Promise.reject(new Error("Invalid SyncPlay repeat mode"));
    return this.playbackRequest(() => this.transport.setRepeatMode(mode));
  };
  setShuffleMode = (mode: SyncPlayShuffleMode) => {
    if (!SHUFFLE_MODES.includes(mode))
      return Promise.reject(new Error("Invalid SyncPlay shuffle mode"));
    return this.playbackRequest(() => this.transport.setShuffleMode(mode));
  };
  setIgnoreWait = (ignoreWait: boolean) => {
    const generation = this.generation;
    return this.playbackRequest(async () => {
      // Not watching: the server keeps not waiting, and the choice applies on the way back.
      if (!this.away) await this.transport.setIgnoreWait(ignoreWait);
      if (generation === this.generation) this.update({ ignoreWait });
    });
  };
  requestPause = () => this.playbackRequest(() => this.transport.pause());
  requestUnpause = () => {
    const request = () =>
      this.playbackRequest(() => {
        // A queue filled while nothing played has no current entry and the server waits forever on an
        // Unpause for it: start at the top. A new group's Stop is dropped if the queue beats the clock.
        const current = this.currentItem();
        const id =
          current?.PlaylistItemId ?? this.queue?.Playlist[0]?.PlaylistItemId;
        // Stop keeps the queue; Unpause alone does not broadcast PlayQueue, so peers could not reopen a source.
        return (this.stopped || !current) && id
          ? this.transport.setPlaylistItem(id)
          : this.transport.unpause();
      });
    // Starting a group that plays nothing is asking to watch it.
    return this.stopped || !this.currentItem()
      ? this.returning(request)
      : request();
  };
  requestSeek = (positionTicks: number) =>
    this.playbackRequest(() => this.transport.seek(ticks(positionTicks)));
  requestStop = () => this.playbackRequest(() => this.transport.stop());
  requestNext = () =>
    this.playbackRequest(() => {
      const id = this.currentItem()?.PlaylistItemId;
      return id ? this.transport.next(id) : Promise.resolve();
    });
  requestPrevious = () =>
    this.playbackRequest(() => {
      const id = this.currentItem()?.PlaylistItemId;
      return id ? this.transport.previous(id) : Promise.resolve();
    });

  dispose() {
    if (this.disposed) return;
    const wasJoined = !!this.snapshot.group || !!this.expectedGroupId;
    this.resetGroup(wasJoined);
    if (wasJoined) void this.transport.leaveGroup().catch(() => {});
    this.disposed = true;
    this.player = null;
    this.launcher = null;
  }
}
