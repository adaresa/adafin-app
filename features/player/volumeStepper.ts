import { REMOTE_VOLUME_STEP_SETTLE_MS } from "@/constants/Playback";

const clamp = (volume: number) => Math.min(Math.max(volume, 0), 1);

// A step before the previous command landed starts from its target, not from a
// reading the write has not changed yet.
export const createVolumeStepper = (
  read: () => Promise<number>,
  write: (volume: number) => void,
) => {
  let pending: Promise<number> | null = null;
  // Bumped by an absolute set, so a step started before it does not write.
  let generation = 0;
  const settle = (target: Promise<number>) =>
    setTimeout(() => {
      if (pending === target) pending = null;
    }, REMOTE_VOLUME_STEP_SETTLE_MS);

  return {
    step: async (step: number): Promise<void> => {
      const started = generation;
      const target = (pending ?? read()).then((volume) => clamp(volume + step));
      pending = target;
      const volume = await target;
      if (started !== generation) return;
      write(volume);
      settle(target);
    },
    set: (volume: number) => {
      generation += 1;
      const target = Promise.resolve(clamp(volume));
      pending = target;
      write(clamp(volume));
      settle(target);
    },
  };
};
