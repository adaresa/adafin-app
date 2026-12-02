import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, Platform, ScrollView, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { toast } from "sonner-native";
import { Text } from "@/components/common/Text";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { PERF_FRAME_COUNT_SECONDS } from "@/constants/PerfTrace";
import { countFrames } from "@/utils/perf/frames";
import { perfMemorySample } from "@/utils/perf/startup";
import type { Summary } from "@/utils/perf/stats";
import { perfTrace } from "@/utils/perf/trace";
import { getVersionInfo } from "@/utils/version";

const SCROLL_LABELS = [
  { label: "home-scroll", title: "Home" },
  { label: "library-scroll", title: "a large library" },
] as const;

const range = (summary: Summary | undefined, unit: string) =>
  summary
    ? `${summary.median} ${unit} (${summary.min}–${summary.max}, n=${summary.runs})`
    : "–";

/**
 * Settings → About → Performance trace, in builds made with the trace on
 * (constants/PerfTrace.ts): the medians of what was measured, and the raw
 * results to copy or share as JSON. Not translated: only a measuring build
 * shows it. How to measure with it: the knowledge base's on-device
 * performance note.
 */
export function PerfTraceScreen() {
  const insets = useSafeAreaInsets();
  const [version, setVersion] = useState(0);
  const [counting, setCounting] = useState<string | null>(null);
  const refresh = useCallback(() => setVersion((value) => value + 1), []);
  useFocusEffect(refresh);

  // Read afresh on each render: `version` changes whenever results may have.
  void version;
  const summary = perfTrace?.summary();
  const results = perfTrace?.results();

  if (!perfTrace || !summary || !results) return null;

  const report = () =>
    JSON.stringify(
      {
        platform: Platform.OS,
        osVersion: String(Platform.Version),
        app: getVersionInfo().display,
        summary,
        ...results,
      },
      null,
      2,
    );

  const copy = async () => {
    const Clipboard: typeof import("expo-clipboard") = require("expo-clipboard");
    await Clipboard.setStringAsync(report());
    toast.success("Copied the results as JSON");
  };

  const share = () => {
    void Share.share({ message: report() });
  };

  const countFor = async (label: string, title: string) => {
    setCounting(label);
    toast(
      `Counting frames for ${PERF_FRAME_COUNT_SECONDS} s: go to ${title} and scroll`,
    );
    try {
      const sample = await countFrames(label, PERF_FRAME_COUNT_SECONDS);
      if (sample) {
        toast.success(
          `${title}: ${sample.dropped} of ${sample.frames + sample.dropped} frames dropped`,
        );
      }
    } finally {
      setCounting(null);
      refresh();
    }
  };

  const clear = () =>
    Alert.alert("Clear the results?", "Every measurement so far goes.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear",
        style: "destructive",
        onPress: () => {
          perfTrace?.clear();
          refresh();
        },
      },
    ]);

  const recent = results.spans.slice(-8).reverse();

  return (
    <ScrollView
      contentInsetAdjustmentBehavior='automatic'
      contentContainerStyle={{
        paddingLeft: insets.left,
        paddingRight: insets.right,
        paddingBottom: insets.bottom + 24,
      }}
    >
      <View className='p-4 flex flex-col gap-4'>
        <ListGroup title='Waits (median, range, runs)'>
          {Object.entries(summary.spans).map(([name, span]) => (
            <ListItem
              key={name}
              title={name}
              subtitle={[
                `total ${range(span.total, "ms")}`,
                `network ${range(span.network, "ms")}`,
                `app ${range(span.app, "ms")}`,
                span.pre ? `before JS ${range(span.pre, "ms")}` : null,
              ]
                .filter(Boolean)
                .join("\n")}
            />
          ))}
          {Object.keys(summary.spans).length === 0 ? (
            <ListItem title='Nothing measured yet' />
          ) : null}
        </ListGroup>

        <ListGroup title='Memory (MB)'>
          {Object.entries(summary.memoryMb).map(([label, memory]) => (
            <ListItem key={label} title={label} value={range(memory, "MB")} />
          ))}
          <ListItem
            title='Record memory now'
            textColor='blue'
            onPress={() => {
              perfMemorySample("after-use");
              refresh();
            }}
          />
        </ListGroup>

        <ListGroup title='Scrolling (dropped frames %)'>
          {Object.entries(summary.droppedFramePct).map(([label, frames]) => (
            <ListItem key={label} title={label} value={range(frames, "%")} />
          ))}
          {SCROLL_LABELS.map(({ label, title }) => (
            <ListItem
              key={label}
              title={`Count frames while scrolling ${title}`}
              textColor='blue'
              disabled={counting !== null}
              onPress={() => void countFor(label, title)}
            />
          ))}
        </ListGroup>

        <ListGroup title='Results'>
          <ListItem title='Copy as JSON' textColor='blue' onPress={copy} />
          <ListItem title='Share as JSON' textColor='blue' onPress={share} />
          <ListItem title='Clear' textColor='red' onPress={clear} />
        </ListGroup>

        <ListGroup title='Latest waits'>
          {recent.map((span) => (
            <ListItem
              key={`${span.at}-${span.name}`}
              title={`${span.name}: ${span.totalMs} ms`}
              subtitle={`network ${span.networkMs} ms, app ${span.appMs} ms, ${span.requestCount} requests\n${Object.entries(
                span.steps,
              )
                .map(([step, ms]) => `${step} ${ms}`)
                .join(", ")}`}
            />
          ))}
        </ListGroup>
        <Text className='text-neutral-500 text-xs'>
          Results stay on this phone until cleared. Each one is also logged with
          the tag AdafinPerf.
        </Text>
      </View>
    </ScrollView>
  );
}
