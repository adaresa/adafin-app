import { HomeRow, type HomeRowProps } from "@/features/home/HomeRow";

export type RequestShelfProps = Omit<HomeRowProps, "shape">;

/** A row of titles to request: where each stands is under its name. */
export function RequestShelf(props: RequestShelfProps) {
  return <HomeRow {...props} shape='poster' />;
}
