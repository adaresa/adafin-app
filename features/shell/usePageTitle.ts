import { useIsFocused } from "expo-router";
import { useEffect } from "react";

const APP = "Adafin";

/** Names the browser's tab after the page in front: "Sintel · Adafin". */
export const usePageTitle = (title: string | null | undefined) => {
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused || !title) return;
    document.title = `${title} · ${APP}`;
    return () => {
      document.title = APP;
    };
  }, [focused, title]);
};
