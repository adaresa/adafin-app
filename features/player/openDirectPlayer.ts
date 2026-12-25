import { router } from "expo-router";
import { playInOpenPlayer } from "./openPlayer";
import { type PlayRequest, toDirectPlayerQuery } from "./playRequest";

export const openDirectPlayer = (req: PlayRequest) => {
  // One that is open takes it: two would hold two decoders.
  if (playInOpenPlayer(req)) return;
  router.push(
    `/(auth)/player/direct-player?${toDirectPlayerQuery(req)}` as any,
  );
};
