import type { ReaderChrome as PhoneChrome } from "./ReaderChrome";
import { ReaderBars } from "./web/ReaderBars";

/** The bars around a chapter that is loading or can't be shown. The strip draws its own. */
export const ReaderChrome: typeof PhoneChrome = ({
  download: _download,
  onChapters: _onChapters,
  ...bars
}) => <ReaderBars {...bars} />;
