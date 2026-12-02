import { useCallback } from "react";
import type { MediaRequestBody, MediaType } from "@/features/seerr/types";
import useRouter from "@/hooks/useAppRouter";
import { tvRequestModalAtom } from "@/utils/atoms/tvRequestModal";
import { store } from "@/utils/store";

interface ShowRequestModalParams {
  requestBody: MediaRequestBody;
  title: string;
  id: number;
  mediaType: MediaType;
  onRequested: () => void;
}

export const useTVRequestModal = () => {
  const router = useRouter();

  const showRequestModal = useCallback(
    (params: ShowRequestModalParams) => {
      store.set(tvRequestModalAtom, {
        requestBody: params.requestBody,
        title: params.title,
        id: params.id,
        mediaType: params.mediaType,
        onRequested: params.onRequested,
      });
      router.push("/(auth)/tv-request-modal");
    },
    [router],
  );

  return { showRequestModal };
};
