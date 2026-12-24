import { openAdafinOnTv, pairWithTv } from "./connect";

const mockConnect = jest.fn();
const mockClose = jest.fn();
const mockRemove = jest.fn();
jest.mock("@/modules/tv-link", () => ({
  TV_REFUSED: "ERR_TV_LINK_REFUSED",
  TvLinkNative: {
    addListener: () => ({ remove: mockRemove }),
    // An RSA key as iOS gives it, with small numbers: 143 and 3.
    getPhoneKey: async () => btoa("\x30\x07\x02\x02\x00\x8f\x02\x01\x03"),
    connect: (...args: unknown[]) => mockConnect(...args),
    close: (id: number) => mockClose(id),
    send: jest.fn(),
  },
}));
jest.mock("expo-crypto", () => ({}));

const tv = { id: "a", name: "SHIELD" };
beforeEach(() => jest.clearAllMocks());

test("a TV that ends the handshake doesn't know the phone yet", async () => {
  mockConnect.mockRejectedValue({ code: "ERR_TV_LINK_REFUSED" });
  await expect(openAdafinOnTv(tv)).rejects.toMatchObject({
    problem: "unpaired",
  });
  // Asking it to pair can't fail over that.
  await expect(pairWithTv(tv, "iPhone")).rejects.toMatchObject({
    problem: "unreachable",
  });
});

test("one that isn't there is unreachable", async () => {
  mockConnect.mockRejectedValue({ code: "ERR_TV_LINK" });
  await expect(openAdafinOnTv(tv)).rejects.toMatchObject({
    problem: "unreachable",
  });
});

test("one with a key that isn't RSA leaves no connection behind", async () => {
  mockConnect.mockResolvedValue(btoa("\x04\x01"));
  await expect(openAdafinOnTv(tv)).rejects.toMatchObject({
    problem: "unreachable",
  });
  expect(mockClose).toHaveBeenCalledTimes(1);
  expect(mockRemove).toHaveBeenCalledTimes(2);
});
