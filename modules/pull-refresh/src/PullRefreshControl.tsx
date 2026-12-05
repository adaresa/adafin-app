import { requireNativeView, requireOptionalNativeModule } from "expo";
import type * as React from "react";
import { useCallback, useState } from "react";
import {
  Platform,
  processColor,
  type RefreshControlProps,
  RefreshControl as SystemRefreshControl,
  type ViewProps,
} from "react-native";

type NativeProps = ViewProps & {
  refreshing: boolean;
  ack: number;
  enabled?: boolean;
  progressViewOffset?: number;
  tint?: number | null;
  onRefresh?: () => void;
};

// Android phones only: TV has no pull, iOS has UIRefreshControl.
let NativePullRefresh: React.ComponentType<NativeProps> | null = null;
if (
  Platform.OS === "android" &&
  !Platform.isTV &&
  requireOptionalNativeModule("PullRefresh")
) {
  try {
    NativePullRefresh = requireNativeView<NativeProps>("PullRefresh");
  } catch {
    // View manager missing despite the module being registered.
  }
}

/**
 * A scroll view's `refreshControl`. iOS keeps UIRefreshControl; Android draws
 * the same behaviour natively (`PullRefreshView.kt`): the content follows the
 * finger down and rests below a spinner, instead of SwipeRefreshLayout's disc
 * over the content. Takes RefreshControl's props; `tintColor` is the spinner's.
 */
export function PullRefreshControl(props: RefreshControlProps) {
  const [ack, setAck] = useState(0);
  const { onRefresh } = props;
  const handleRefresh = useCallback(() => {
    setAck((n) => n + 1);
    onRefresh?.();
  }, [onRefresh]);

  if (!NativePullRefresh) return <SystemRefreshControl {...props} />;

  const {
    refreshing,
    enabled,
    progressViewOffset,
    tintColor,
    colors: _colors,
    progressBackgroundColor: _background,
    size: _size,
    title: _title,
    titleColor: _titleColor,
    onRefresh: _onRefresh,
    ...rest
  } = props;
  return (
    <NativePullRefresh
      {...rest}
      refreshing={refreshing}
      ack={ack}
      enabled={enabled}
      progressViewOffset={progressViewOffset}
      tint={tintColor == null ? null : (processColor(tintColor) as number)}
      onRefresh={handleRefresh}
    />
  );
}
