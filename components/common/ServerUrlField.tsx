import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { View } from "react-native";
import { useServerUrlResolver } from "@/hooks/useServerUrlResolver";
import type { ResolveOptions } from "@/utils/serverUrl/resolve";
import type { ServerProbe } from "@/utils/serverUrl/types";
import { Input } from "./Input";
import { ServerUrlStatusText } from "./ServerUrlStatusText";
import { Text } from "./Text";

interface ServerUrlFieldProps {
  value: string;
  onChangeText: (text: string) => void;
  /** Service-specific validator. Pass a stable (module-level) reference. */
  probe: ServerProbe;
  onResolved?: (url: string, meta?: Record<string, unknown>) => void;
  /** The canonical URL, or the raw trimmed input when the server didn't answer (so it can still be saved). */
  /** Raw input may lack a scheme: check it with `getExplicitServerUrl` before storing. */
  onCommit?: (url: string, resolved: boolean) => void;
  label?: string;
  hint?: string;
  placeholder?: string;
  editable?: boolean;
  resolveOptions?: ResolveOptions;
}

// On blur, resolves a loose address through the probe, adopts the canonical URL and persists it.
export function ServerUrlField({
  value,
  onChangeText,
  probe,
  onResolved,
  onCommit,
  label,
  hint,
  placeholder,
  editable = true,
  resolveOptions,
}: ServerUrlFieldProps) {
  const resolver = useServerUrlResolver(probe, resolveOptions);
  const lastResolvedInput = useRef<string | null>(null);
  // Unlike lastResolvedInput, survives a failure, so the effect below can tell an external
  // value replacement from a same-input retry (whose error must keep showing).
  const lastAttemptInput = useRef<string | null>(null);
  // Input a Return press already resolved, until the blur it causes has passed: Return submits
  // then dismisses the keyboard, and without this that blur retried and one press committed twice.
  const submittedInput = useRef<string | null>(null);
  const latestValue = useRef(value);
  // Synced after commit: a discarded concurrent render must not leak into the stale-resolution guard.
  useLayoutEffect(() => {
    latestValue.current = value;
  }, [value]);

  // The owner can replace `value` without handleChange (another server's config loading): drop
  // the status and abort so nothing stale is adopted or committed.
  useEffect(() => {
    if (
      resolver.status !== "idle" &&
      value.trim() !== lastAttemptInput.current
    ) {
      resolver.reset();
      lastResolvedInput.current = null;
      lastAttemptInput.current = null;
    }
  }, [value, resolver]);

  const runResolve = useCallback(async () => {
    const input = value.trim();
    if (!input) {
      resolver.reset();
      lastResolvedInput.current = null;
      lastAttemptInput.current = null;
      if (value !== "") onChangeText("");
      onCommit?.("", false); // clearing the field is a commit too
      return;
    }
    lastResolvedInput.current = input;
    lastAttemptInput.current = input;
    const result = await resolver.resolve(input);
    // Superseded by an external replacement: a candidate validated before the abort must not be adopted.
    if (latestValue.current.trim() !== input) return;
    if (result.ok) {
      // So the blur after the adoption doesn't re-resolve, and the replacement effect doesn't take
      // the adoption for an external change.
      lastResolvedInput.current = result.url;
      lastAttemptInput.current = result.url;
      onChangeText(result.url); // adopt the canonical URL into the field
      onResolved?.(result.url, result.meta);
      onCommit?.(result.url, true);
      return;
    }
    if (result.reason === "cancelled") return; // superseded by newer input
    // Let the next blur retry (transient failures), unless a newer attempt claimed the ref.
    if (lastResolvedInput.current === input) lastResolvedInput.current = null;
    // The server may only be unreachable from here; unparseable input is not worth persisting.
    if (result.reason !== "invalid") onCommit?.(input, false);
  }, [value, resolver, onChangeText, onResolved, onCommit]);

  const handleSubmit = useCallback(() => {
    submittedInput.current = value.trim();
    runResolve();
  }, [value, runResolve]);

  const handleBlur = useCallback(() => {
    const input = value.trim();
    const submitted = submittedInput.current;
    // Consumed by the first blur after the submit; the next one is the user leaving again.
    submittedInput.current = null;
    // Skipped whatever the field holds: typing clears the mark, so a different value came from the
    // owner or the resolver answering that same submit, and resolving it again is the second commit.
    if (submitted !== null) return;
    if (!input || input !== lastResolvedInput.current) runResolve();
  }, [value, runResolve]);

  const handleChange = useCallback(
    (text: string) => {
      onChangeText(text);
      if (resolver.status !== "idle") resolver.reset();
      lastResolvedInput.current = null;
      lastAttemptInput.current = null;
      submittedInput.current = null;
    },
    [onChangeText, resolver],
  );

  return (
    <View>
      {label ? <Text className='font-bold mb-1'>{label}</Text> : null}
      {hint ? <Text className='text-xs text-gray-500 mb-2'>{hint}</Text> : null}

      <Input
        value={value}
        onChangeText={handleChange}
        onBlur={handleBlur}
        onSubmitEditing={handleSubmit}
        placeholder={placeholder}
        editable={editable}
        extraClassName='border border-neutral-800'
        keyboardType='url'
        autoCapitalize='none'
        autoCorrect={false}
        returnKeyType='go'
        textContentType='URL'
        clearButtonMode='never'
      />

      {/* px-4 matches the input's padding, so the status lines up with the typed text. */}
      <ServerUrlStatusText state={resolver} className='mt-2 px-4' />
    </View>
  );
}
