import { act, renderHook } from "@testing-library/react-native";
import type { GestureResponderEvent } from "react-native";
import { useGestureDetection } from "./useGestureDetection";

const WIDTH = 800;
const HEIGHT = 400;

const at = (pageX: number, pageY: number) =>
  ({ nativeEvent: { pageX, pageY } }) as GestureResponderEvent;

const touch = async (...points: [number, number][]) => {
  const on = {
    onTap: jest.fn(),
    onSwipeLeft: jest.fn(),
    onSwipeRight: jest.fn(),
    onVerticalDragStart: jest.fn(),
    onVerticalDragEnd: jest.fn(),
  };
  const { result } = await renderHook(() =>
    useGestureDetection({ ...on, windowWidth: WIDTH, windowHeight: HEIGHT }),
  );
  const last = points[points.length - 1];
  await act(async () => {
    result.current.handleTouchStart(at(...points[0]));
    for (const point of points.slice(1)) {
      result.current.handleTouchMove(at(...point));
    }
    result.current.handleTouchEnd(at(...last));
  });
  return on;
};

// The controls' own title and buttons are there: a tap beside them was lost.
test.each([
  ["top", 20],
  ["middle", 200],
  ["bottom", 385],
])("a tap at the %s counts", async (_where, y) => {
  const { onTap } = await touch([400, y]);
  expect(onTap).toHaveBeenCalledTimes(1);
});

test("a drag from the edge is the system's, and no tap", async () => {
  const on = await touch([700, 10], [700, 120], [700, 200]);
  for (const handler of Object.values(on)) {
    expect(handler).not.toHaveBeenCalled();
  }
});

test("a drag up on the right is for the volume", async () => {
  const on = await touch([700, 200], [700, 150], [700, 100]);
  expect(on.onVerticalDragStart).toHaveBeenCalledWith("right", 200);
  expect(on.onVerticalDragEnd).toHaveBeenCalledWith("right");
  expect(on.onTap).not.toHaveBeenCalled();
});

test("a swipe skips the way it goes", async () => {
  expect((await touch([300, 200], [420, 205])).onSwipeRight).toHaveBeenCalled();
  expect((await touch([420, 200], [300, 205])).onSwipeLeft).toHaveBeenCalled();
});
