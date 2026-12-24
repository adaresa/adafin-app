import { AxiosError, type AxiosResponse } from "axios";
import type { TFunction } from "i18next";
import { loginErrorFor } from "./signInErrors";

const t = ((key: string) => key) as unknown as TFunction;

const answered = (status: number) =>
  new AxiosError("failed", undefined, undefined, undefined, {
    status,
  } as AxiosResponse);

test("a server that never answered is out of reach, not an unexpected error", () => {
  expect(loginErrorFor(new AxiosError("Network Error"), t)?.message).toBe(
    "login.could_not_connect_to_server",
  );
});

test("an answer keeps its own message", () => {
  expect(loginErrorFor(answered(401), t)?.message).toBe(
    "login.invalid_username_or_password",
  );
  expect(loginErrorFor(answered(404), t)?.message).toBe(
    "login.an_unexpected_error_occurred_did_you_enter_the_correct_url",
  );
});
