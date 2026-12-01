import axiosInstance from "@/libs/axios";
import { SessionResponse, SessionResponseSchema } from "@/modules/auth/auth.dto";
import {
  FleetIdDeviceTokenResponse,
  FleetIdDeviceTokenResponseSchema,
  FleetIdStartResponse,
  FleetIdStartResponseSchema,
  FleetIdStatus,
  FleetIdStatusSchema,
} from "@/modules/auth/fleetId.dto";

// ============================================================================
// Every HTTP call of the optional Fleet ID sign-in, in one place (phase 80
// FE-6). Paths are relative: libs/axios adds `/api/tenant/{tenantId}`. All of
// them run before the device holds a session, so none sends a bearer of its
// own; `tenantId` pins the calls of one flow to the tenant it started on.
// ============================================================================

export class FleetIdClientService {
  /** GET /auth/fleet-id/status — whether the button shows and whether the password form stays. */
  static async getStatus(): Promise<FleetIdStatus> {
    const res = await axiosInstance.get("/auth/fleet-id/status", { skipAuth: true });
    return FleetIdStatusSchema.parse(res.data);
  }

  /**
   * GET /auth/fleet-id/start — the Fleet ID URL and the `state`. `deviceRedirect` is the app's deep link; the server
   * refuses it unless it is listed in SSO_DEVICE_REDIRECT_URIS.
   */
  static async start(tenantId: string, deviceRedirect: string, codeChallenge: string): Promise<FleetIdStartResponse> {
    const res = await axiosInstance.get("/auth/fleet-id/start", {
      tenantId,
      skipAuth: true,
      params: { device_redirect: deviceRedirect, code_challenge: codeChallenge, code_challenge_method: "S256" },
    });
    return FleetIdStartResponseSchema.parse(res.data);
  }

  /** POST /auth/fleet-id/device/token — trades the one-time code and the PKCE verifier for a device pair (400 `invalid_grant` otherwise). */
  static async exchangeCode(tenantId: string, code: string, codeVerifier: string): Promise<FleetIdDeviceTokenResponse> {
    const res = await axiosInstance.post("/auth/fleet-id/device/token", { code, code_verifier: codeVerifier }, { tenantId, skipAuth: true });
    return FleetIdDeviceTokenResponseSchema.parse(res.data);
  }

  /** GET /auth/session with the new bearer — proves it works on this tenant before anything is stored. */
  static async verifySession(tenantId: string, accessToken: string): Promise<SessionResponse> {
    const res = await axiosInstance.get("/auth/session", { tenantId, skipAuth: true, headers: { Authorization: `Bearer ${accessToken}` } });
    return SessionResponseSchema.parse(res.data);
  }
}
