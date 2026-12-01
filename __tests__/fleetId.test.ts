import Constants from "expo-constants";
import * as WebBrowser from "expo-web-browser";
import { isFleetIdEnabled } from "@/libs/fleetIdConfig";
import { FLEET_ID_CALLBACK_PATH, parseFleetIdCallback, signInWithFleetId } from "@/libs/fleetIdSession";
import { codeChallengeS256 } from "@/libs/pkce";
import { getToken } from "@/libs/secureStorage";
import { SSO_REDIRECT_TIMEOUT_MS } from "@/libs/ssoSession";
import { FleetIdClientService } from "@/modules/auth/fleetId.service.client";
import { useAuthStore } from "@/stores/authStore";
import { useFleetIdStore } from "@/stores/fleetIdStore";
import { useTenantStore } from "@/stores/tenantStore";
import { OTHER_TENANT_ID, TENANT_ID, makeJwt, sessionJson } from "./fixtures";
import { fail, mockRoute, signIn } from "./_helpers";

jest.mock("expo-linking", () => ({
  createURL: (path: string) => `expoboilerplate:/${path}`,
  parse: (url: string) => ({ queryParams: Object.fromEntries(new URL(url).searchParams) }),
}));
jest.mock("expo-web-browser", () => ({ openAuthSessionAsync: jest.fn(), dismissAuthSession: jest.fn() }));
jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: { extra: {} } } }));
jest.mock("@/libs/logger", () => ({ __esModule: true, default: { warn: jest.fn(), error: jest.fn(), info: jest.fn(), debug: jest.fn() } }));
jest.mock("sonner-native", () => ({ toast: { error: jest.fn(), success: jest.fn(), info: jest.fn() } }));

const open = WebBrowser.openAuthSessionAsync as jest.Mock;
const REDIRECT = "expoboilerplate://auth/fleet-id/callback";
const STATE = "fid-state-1";
const callback = (params: Record<string, string>) => ({ type: "success", url: `${REDIRECT}?${new URLSearchParams(params)}` });
const deviceAccess = makeJwt({ userId: "u1", userSessionId: "s1", tenantId: OTHER_TENANT_ID });
const otherSession = { ...sessionJson, tenant: { ...sessionJson.tenant, tenantId: OTHER_TENANT_ID } };

let starts: ReturnType<typeof mockRoute>;

beforeEach(async () => {
  open.mockReset();
  (WebBrowser.dismissAuthSession as jest.Mock).mockReset();
  await signIn(TENANT_ID);
  useAuthStore.setState({ isAuthenticated: false, user: null });
  useTenantStore.setState({ activeTenantId: OTHER_TENANT_ID }); // the organization the login screen addresses
  useFleetIdStore.setState({ pending: null });
  starts = mockRoute("get", "/auth/fleet-id/start", { url: "https://id.example.com/authorize", state: STATE });
});

describe("feature flag", () => {
  const extra = (Constants as unknown as { expoConfig: { extra: Record<string, unknown> } }).expoConfig;
  afterEach(() => {
    extra.extra = {};
  });

  it("is off when app.config.ts sets nothing", () => {
    expect(isFleetIdEnabled()).toBe(false);
  });

  it("is on only for a literal true", () => {
    extra.extra = { auth: { fleetId: { enabled: "true" } } };
    expect(isFleetIdEnabled()).toBe(false);
    extra.extra = { auth: { fleetId: { enabled: true } } };
    expect(isFleetIdEnabled()).toBe(true);
  });
});

describe("status", () => {
  it("reads deviceSignIn and localSignIn and ignores other fields", async () => {
    mockRoute("get", "/auth/fleet-id/status", { enabled: true, deviceSignIn: true, localSignIn: false, switcherUrl: null });
    await expect(FleetIdClientService.getStatus()).resolves.toEqual({ deviceSignIn: true, localSignIn: false });
  });

  it("a server without the device path offers no button and keeps the password form", async () => {
    mockRoute("get", "/auth/fleet-id/status", { enabled: true });
    await expect(FleetIdClientService.getStatus()).resolves.toEqual({ deviceSignIn: false, localSignIn: true });
  });

  it("falls back to the older localCredentials field", async () => {
    mockRoute("get", "/auth/fleet-id/status", { enabled: true, deviceSignIn: true, localCredentials: false });
    await expect(FleetIdClientService.getStatus()).resolves.toEqual({ deviceSignIn: true, localSignIn: false });
  });
});

describe("callback parsing", () => {
  it("reads a code", () => {
    expect(parseFleetIdCallback(`${REDIRECT}?state=s&code=c`)).toEqual({ kind: "code", state: "s", code: "c" });
  });

  it("an error wins over a code, and an unknown error counts as server_error", () => {
    expect(parseFleetIdCallback(`${REDIRECT}?state=s&code=c&error=not_member`)).toEqual({ kind: "error", state: "s", error: "not_member" });
    expect(parseFleetIdCallback(`${REDIRECT}?state=s&error=something_new`)).toEqual({ kind: "error", state: "s", error: "server_error" });
  });

  it("no state, or neither a code nor an error, is invalid", () => {
    expect(parseFleetIdCallback(`${REDIRECT}?code=c`)).toEqual({ kind: "invalid" });
    expect(parseFleetIdCallback(`${REDIRECT}?state=s`)).toEqual({ kind: "invalid", state: "s" });
    expect(parseFleetIdCallback(`${REDIRECT}?state=s&code=`)).toEqual({ kind: "invalid", state: "s" });
  });
});

describe("browser flow", () => {
  it("starts with the deep link and an S256 challenge, and opens the returned URL", async () => {
    open.mockResolvedValue({ type: "cancel" });
    await signInWithFleetId();

    expect(FLEET_ID_CALLBACK_PATH).not.toBe("/auth/callback"); // social SSO's deep link stays separate
    expect(starts).toHaveLength(1);
    expect(starts[0].tenantId).toBe(OTHER_TENANT_ID);
    expect(starts[0].query).toMatchObject({ device_redirect: REDIRECT, code_challenge_method: "S256" });
    expect(starts[0].query.code_challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(starts[0].query).not.toHaveProperty("code_verifier");
    expect(open).toHaveBeenCalledWith("https://id.example.com/authorize", REDIRECT);
  });

  it("closing the browser is silent: cancelled, nothing stored, the pending state is dropped", async () => {
    open.mockResolvedValue({ type: "dismiss" });
    await expect(signInWithFleetId()).resolves.toBe("cancelled");
    expect(useFleetIdStore.getState().pending).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it("keeps the state until the callback arrives, and uses it once", async () => {
    open.mockImplementation(async () => {
      expect(useFleetIdStore.getState().pending).toEqual({ state: STATE, tenantId: OTHER_TENANT_ID });
      return callback({ state: "other", code: "c" });
    });
    await signInWithFleetId();
    expect(useFleetIdStore.getState().pending).toBeNull();
  });

  it("rejects a callback whose state is not the one we sent, without trading the code", async () => {
    const exchanges = mockRoute("post", "/auth/fleet-id/device/token", { rawAccessToken: deviceAccess, rawRefreshToken: "r" });
    open.mockResolvedValue(callback({ state: "forged", code: "c" }));
    await expect(signInWithFleetId()).resolves.toBe("state-mismatch");
    expect(exchanges).toHaveLength(0);
    expect(await getToken("accessToken", OTHER_TENANT_ID)).toBeNull();
  });

  it.each([
    ["access_denied", "denied"],
    ["not_member", "not-member"],
    ["server_error", "unavailable"],
  ])("maps error=%s to %s", async (error, outcome) => {
    open.mockResolvedValue(callback({ state: STATE, error }));
    await expect(signInWithFleetId()).resolves.toBe(outcome);
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it("a start the server refuses (not set up, deep link not allowlisted) is unavailable and opens no browser", async () => {
    mockRoute("get", "/auth/fleet-id/start", () => fail(400, { message: "INVALID_REDIRECT" }));
    await expect(signInWithFleetId()).resolves.toBe("unavailable");
    mockRoute("get", "/auth/fleet-id/start", () => fail(404, { message: "Not found" }));
    await expect(signInWithFleetId()).resolves.toBe("unavailable");
    expect(open).not.toHaveBeenCalled();
  });

  it("a refused code (invalid_grant) is unavailable and stores nothing", async () => {
    mockRoute("post", "/auth/fleet-id/device/token", () => fail(400, { error: "invalid_grant" }));
    open.mockResolvedValue(callback({ state: STATE, code: "used-code" }));
    await expect(signInWithFleetId()).resolves.toBe("unavailable");
    expect(await getToken("accessToken", OTHER_TENANT_ID)).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it("a pair the bearer path refuses (session 401) is NOT written", async () => {
    mockRoute("post", "/auth/fleet-id/device/token", { rawAccessToken: "web-audience", rawRefreshToken: "r" });
    mockRoute("get", "/auth/session", () => fail(401, { message: "USER_NOT_AUTHENTICATED" }));
    open.mockResolvedValue(callback({ state: STATE, code: "c" }));
    await expect(signInWithFleetId()).resolves.toBe("unavailable");
    expect(await getToken("accessToken", OTHER_TENANT_ID)).toBeNull();
    expect(await getToken("refreshToken", OTHER_TENANT_ID)).toBeNull();
  });

  it("signs in: trades code + verifier, checks the bearer, then stores the pair and sets tenant and user", async () => {
    const exchanges = mockRoute("post", "/auth/fleet-id/device/token", { rawAccessToken: deviceAccess, rawRefreshToken: "device-refresh" });
    const sessions = mockRoute("get", "/auth/session", otherSession);
    open.mockImplementation(async () => {
      useTenantStore.setState({ activeTenantId: TENANT_ID }); // anything moving the active tenant meanwhile must not redirect the exchange
      return callback({ state: STATE, code: "one-time-code" });
    });

    await expect(signInWithFleetId()).resolves.toBe("signed-in");

    const body = exchanges[0].body as { code: string; code_verifier: string };
    expect(exchanges[0].tenantId).toBe(OTHER_TENANT_ID);
    expect(body.code).toBe("one-time-code");
    expect(await codeChallengeS256(body.code_verifier)).toBe(starts[0].query.code_challenge); // the verifier behind the challenge we sent
    expect(exchanges[0].headers.authorization).toBeUndefined();
    expect(sessions[0].tenantId).toBe(OTHER_TENANT_ID);
    expect(sessions[0].headers.authorization).toBe(`Bearer ${deviceAccess}`);
    expect(await getToken("accessToken", OTHER_TENANT_ID)).toBe(deviceAccess);
    expect(await getToken("refreshToken", OTHER_TENANT_ID)).toBe("device-refresh");
    expect(useTenantStore.getState().activeTenantId).toBe(OTHER_TENANT_ID);
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
  });

  it("gives up when the browser never redirects back to the app", async () => {
    jest.useFakeTimers();
    try {
      open.mockReturnValue(new Promise(() => undefined));
      const pending = signInWithFleetId();
      await jest.advanceTimersByTimeAsync(0);
      await jest.advanceTimersByTimeAsync(SSO_REDIRECT_TIMEOUT_MS);
      await expect(pending).resolves.toBe("unavailable");
      expect(WebBrowser.dismissAuthSession).toHaveBeenCalled();
      expect(useFleetIdStore.getState().pending).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });
});
