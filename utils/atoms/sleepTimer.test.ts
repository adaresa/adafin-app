import {
  isSleepTimerDue,
  sleepTimerMinutesLeft,
  startSleepTimer,
} from "./sleepTimer";

const NOW = 1_000_000;

test("runs out after its minutes, not before", () => {
  const timer = startSleepTimer(15, NOW);
  expect(isSleepTimerDue(timer, NOW + 15 * 60_000 - 1)).toBe(false);
  expect(isSleepTimerDue(timer, NOW + 15 * 60_000)).toBe(true);
  expect(isSleepTimerDue(null, NOW)).toBe(false);
});

test("counts whole minutes up, and never shows 0 while it runs", () => {
  const timer = startSleepTimer(15, NOW);
  expect(sleepTimerMinutesLeft(timer, NOW)).toBe(15);
  expect(sleepTimerMinutesLeft(timer, NOW + 60_001)).toBe(14);
  expect(sleepTimerMinutesLeft(timer, timer.endsAt - 1)).toBe(1);
  expect(sleepTimerMinutesLeft(timer, timer.endsAt + 5_000)).toBe(1);
});
