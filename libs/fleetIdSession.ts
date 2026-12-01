import * as Linking from "expo-linking";
import { normalizeApiError } from "@/libs/apiError";
import logger from "@/libs/logger";
import { createPkcePair } from "@/libs/pkce";
import { setTokens } from "@/libs/secureStorage";
import { openAuthBrowser } from "@/libs/ssoSession";
import { SafeUserSchema } from "@/modules/auth/auth.dto";
import { FleetIdCallbackError, FleetIdCallbackErrorEnum } from "@/modules/auth/fleetId.dto";
import { FleetIdClientService } from "@/modules/auth/fleetId.service.client";
import { useAuthStore } from "@/stores/authStore";
import { useFleetIdStore } from "@/stores/fleetIdStore";
import { getActiveTenantId, useTenantStore } from "@/stores/tenantStore";

// ============================================================================
// "Continue with Fleet ID" browser flow (phase 80 FE-6, optional feature: only
// reached when libs/fleetIdConfig says it is on).
//
// 1. A PKCE pair is made on the device; only the S256 challenge goes out.
// 2. GET /auth/fleet-id/start with the deep link → { url, state }; the state is kept.
// 3. The browser returns to <scheme>://auth/fleet-id/callback?state&code (or &error).
// 4. The state must be the one we sent (single use); the code and the verifier are
//    traded for a device pair, the bearer is checked against /auth/session, and only
//    then are the tokens stored and the tenant and user set - as libs/ssoSession does.
// ============================================================================

export type FleetIdOutcome =
  | "signed-in"
  /** The user closed the browser — nothing to report. */
  | "cancelled"
  /** The returned `state` is not the one we sent. */
  | "state-mismatch"
  /** The server cannot complete a Fleet ID sign-in for this app right now. */
  | "unavailable"
  /** The Fleet ID account has no membership in this organization. */
  | "not-member"
  /** The person (or Fleet ID) refused the sign-in. */
  | "denied";

/** Deep link the browser comes back to. Distinct from social SSO's `/auth/callback`; the server lists it in SSO_DEVICE_REDIRECT_URIS. */
export const FLEET_ID_CALLBACK_PATH = "/auth/fleet-id/callback";

export type FleetIdCallback =
  | { kind: "code"; state: string; code: string }
  | { kind: "error"; state: string; error: FleetIdCallbackError }
  /** No state, or neither a code nor an error. */
  | { kind: "invalid"; state?: string };

/** Reads the deep link. An `error` this app does not know counts as `server_error`. */
export function parseFleetIdCallback(url: string): FleetIdCallback {
  const { queryParams } = Linking.parse(url);
  const pick = (key: string) => {
    const value = queryParams?.[key];
    return typeof value === "string" && value !== "" ? value : undefined;
  };
  const state = pick("state");
  const error = pick("error");
  const code = pick("code");
  if (!state) return { kind: "invalid" };
  if (error) {
    const known = FleetIdCallbackErrorEnum.safeParse(error);
    return { kind: "error", state, error: known.success ? known.data : "server_error" };
  }
  if (code) return { kind: "code", state, code };
  return { kind: "invalid", state };
}

const ERROR_OUTCOME: Record<FleetIdCallbackError, FleetIdOutcome> = {
  access_denied: "denied",
  not_member: "not-member",
  server_error: "unavailable",
};

/** Start refused by the server: Fleet ID is not set up here (404), the deep link is not allowlisted (400) or refused (403). */
const START_REFUSED = new Set([400, 403, 404]);

export async function signInWithFleetId(): Promise<FleetIdOutcome> {
  const store = useFleetIdStore.getState();
  const tenantId = getActiveTenantId();
  const redirectUrl = Linking.createURL(FLEET_ID_CALLBACK_PATH);
  const { verifier, challenge } = await createPkcePair(); // the verifier stays in this function until step 4

  let started;
  try {
    started = await FleetIdClientService.start(tenantId, redirectUrl, challenge);
  } catch (err) {
    const { statusCode } = normalizeApiError(err);
    if (statusCode !== undefined && START_REFUSED.has(statusCode)) {
      logger.warn("Fleet ID start refused - is the deep link listed in the server's SSO_DEVICE_REDIRECT_URIS?", statusCode);
      return "unavailable";
    }
    throw err; // offline, 5xx: the caller reports it like any other API error
  }
  store.setPending({ state: started.state, tenantId });

  const result = await openAuthBrowser(started.url, redirectUrl);
  if (result === "timeout") {
    store.setPending(null);
    logger.error("Fleet ID browser never redirected back to the app");
    return "unavailable";
  }
  if (result.type !== "success") {
    store.setPending(null);
    return "cancelled"; // cancel / dismiss / locked: the user walked away, no error
  }

  const expected = useFleetIdStore.getState().pending;
  store.setPending(null); // single use
  const callback = parseFleetIdCallback(result.url);
  if (!expected || callback.state !== expected.state) return "state-mismatch";
  if (callback.kind === "error") return ERROR_OUTCOME[callback.error];
  if (callback.kind === "invalid") {
    logger.error("Fleet ID callback carried neither a code nor an error");
    return "unavailable";
  }

  try {
    const pair = await FleetIdClientService.exchangeCode(expected.tenantId, callback.code, verifier);
    const session = await FleetIdClientService.verifySession(expected.tenantId, pair.rawAccessToken);
    await setTokens(expected.tenantId, { accessToken: pair.rawAccessToken, refreshToken: pair.rawRefreshToken });
    useTenantStore.getState().setActiveTenantId(expected.tenantId);
    useAuthStore.getState().setUser(SafeUserSchema.parse(session.user));
    return "signed-in";
  } catch (err) {
    // invalid_grant (expired or replayed code, wrong verifier) or a bearer the device path refuses: nothing was stored.
    const { statusCode, code } = normalizeApiError(err);
    logger.error("Fleet ID code exchange or session check failed", statusCode ?? "-", code ?? "-");
    return "unavailable";
  }
}
