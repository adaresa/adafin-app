import { useEffect, useMemo, useState } from "react";
import type {
  CastClient,
  CastDevice,
  CastMediaStatus,
  CastSessionInfo,
  CastStateValue,
  RemoteTargetState,
} from "./Cast.types";
import {
  castClientFor,
  castDevices,
  castState,
  currentCastSession,
  onCastDevicesChanged,
  onCastSessionEvent,
  onCastStateChanged,
  onRemoteTargetChanged,
  remoteTarget,
} from "./cast";

export const useCastState = (): CastStateValue | null => {
  const [state, setState] = useState<CastStateValue | null>(() => castState());

  useEffect(() => {
    setState(castState());
    const subscription = onCastStateChanged(setState);
    return () => subscription.remove();
  }, []);

  return state;
};

/** Null while suspended: the session is unusable until the SDK resumes it. */
export const useCastSession = (): CastSessionInfo | null => {
  const [session, setSession] = useState<CastSessionInfo | null>(() =>
    currentCastSession(),
  );

  useEffect(() => {
    // Native builds a new object per read: keep the held one for the same id,
    // so a client is made once per session.
    const read = () =>
      setSession((previous) => {
        const next = currentCastSession();
        return previous && next && previous.id === next.id ? previous : next;
      });
    const sessionEvents = onCastSessionEvent(({ event }) => {
      if (event === "started" || event === "resumed") {
        read();
      } else if (event === "suspended" || event === "ended") {
        setSession(null);
      }
    });
    // A session the SDK resumed before JS listened only shows in the state.
    const stateEvents = onCastStateChanged((state) => {
      if (state === "connected") read();
    });
    // Listeners first, or a bootstrap finishing in between is missed.
    read();
    return () => {
      sessionEvents.remove();
      stateEvents.remove();
    };
  }, []);

  return session;
};

export const useCastDevice = (): CastDevice | null =>
  useCastSession()?.device ?? null;

export const useCastDevices = (): CastDevice[] => {
  const [devices, setDevices] = useState<CastDevice[]>(() => castDevices());

  useEffect(() => {
    setDevices(castDevices());
    const subscription = onCastDevicesChanged(setDevices);
    return () => subscription.remove();
  }, []);

  return devices;
};

export const useRemoteTarget = (): RemoteTargetState => {
  const [state, setState] = useState<RemoteTargetState>(() => remoteTarget());

  useEffect(() => {
    // Listener first, or a change in between is missed.
    const subscription = onRemoteTargetChanged(setState);
    setState(remoteTarget());
    return () => subscription.remove();
  }, []);

  return state;
};

/** One client per session object, so effects keyed on it run once per session. */
export const useCastClient = (): CastClient | null => {
  const session = useCastSession();

  return useMemo(() => (session ? castClientFor(session) : null), [session]);
};

export const useCastMediaStatus = (): CastMediaStatus | null => {
  const client = useCastClient();
  const [status, setStatus] = useState<CastMediaStatus | null>(null);

  useEffect(() => {
    if (!client) {
      setStatus(null);
      return;
    }
    let active = true;
    client.getMediaStatus().then((value) => {
      if (active) setStatus(value);
    });
    const subscription = client.onMediaStatusUpdated(setStatus);
    return () => {
      active = false;
      subscription.remove();
    };
  }, [client]);

  return status;
};
