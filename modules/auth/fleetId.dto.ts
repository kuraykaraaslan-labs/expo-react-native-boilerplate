import { z } from "zod";

// ============================================================================
// Fleet ID device sign-in DTOs — mirror of next-boilerplate's node routes
// /auth/fleet-id/{status,start,device/token} (phase 80 FE-5). Optional feature:
// see libs/fleetIdConfig.ts.
// ============================================================================

/**
 * GET /auth/fleet-id/status — what the login screen may offer. Other fields the
 * server sends are ignored. A server without the device path leaves
 * `deviceSignIn` out (no button); `localSignIn` falls back to the older
 * `localCredentials` field and then to true, so a missing answer never hides
 * the password form.
 */
export const FleetIdStatusSchema = z
  .object({
    deviceSignIn: z.boolean().optional(),
    localSignIn: z.boolean().optional(),
    localCredentials: z.boolean().optional(),
  })
  .passthrough()
  .transform((s) => ({
    deviceSignIn: s.deviceSignIn === true,
    localSignIn: s.localSignIn ?? s.localCredentials ?? true,
  }));
export type FleetIdStatus = z.infer<typeof FleetIdStatusSchema>;

/** GET /auth/fleet-id/start?device_redirect&code_challenge&code_challenge_method=S256 — where the browser goes, and the `state`. */
export const FleetIdStartResponseSchema = z.object({
  url: z.string().url(),
  state: z.string().min(1),
});
export type FleetIdStartResponse = z.infer<typeof FleetIdStartResponseSchema>;

/** POST /auth/fleet-id/device/token { code, code_verifier } — a `device`-audience pair. */
export const FleetIdDeviceTokenResponseSchema = z.object({
  rawAccessToken: z.string().min(1),
  rawRefreshToken: z.string().min(1),
});
export type FleetIdDeviceTokenResponse = z.infer<typeof FleetIdDeviceTokenResponseSchema>;

/** `error` values the server may put on the deep link instead of a `code`. */
export const FleetIdCallbackErrorEnum = z.enum(["access_denied", "not_member", "server_error"]);
export type FleetIdCallbackError = z.infer<typeof FleetIdCallbackErrorEnum>;
