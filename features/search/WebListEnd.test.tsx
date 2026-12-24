import { act } from "react";
import { WebListEnd } from "./WebListEnd";

const { createRoot } = jest.requireActual("react-dom/client");
const { JSDOM } = jest.requireActual("jsdom");

jest.mock("./WebListEnd.module.css", () => ({}));

/** A window in which the end of the list is always in view. */
beforeEach(() => {
  global.IntersectionObserver = class {
    constructor(private seen: IntersectionObserverCallback) {}
    observe() {
      this.seen(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        this as never,
      );
    }
    disconnect() {}
  } as never;
});

const draw = async () => {
  const onEnd = jest.fn();
  const { window } = new JSDOM("<main></main>");
  Object.assign(global, { document: window.document });
  const page: HTMLElement = window.document.querySelector("main");
  const root = createRoot(page);
  const show = (props: { loading?: boolean; failed?: boolean }) =>
    act(async () => root.render(<WebListEnd onEnd={onEnd} {...props} />));
  await show({});
  return { onEnd, show, retry: () => page.querySelector("button") };
};

test("asks for the next page after each one, while the end is in view", async () => {
  const { onEnd, show } = await draw();
  expect(onEnd).toHaveBeenCalledTimes(1);
  await show({ loading: true });
  await show({});
  expect(onEnd).toHaveBeenCalledTimes(2);
});

test("a page that couldn't load is asked for again only by the user", async () => {
  const { onEnd, show, retry } = await draw();
  await show({ loading: true });
  await show({ failed: true });
  await show({ failed: true });
  expect(onEnd).toHaveBeenCalledTimes(1);
  await act(async () => retry()?.click());
  expect(onEnd).toHaveBeenCalledTimes(2);
  // Still marked as failed while it is asked for again.
  await show({ loading: true, failed: true });
  expect(retry()).toBeNull();
  await show({});
  expect(onEnd).toHaveBeenCalledTimes(3);
});
