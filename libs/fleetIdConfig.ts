import Constants from "expo-constants";

// ============================================================================
// Fleet ID sign-in is an optional feature of this boilerplate, off by default.
// app.config.ts sets `extra.auth.fleetId.enabled` at build time; anything but
// `true` means off, and then no Fleet ID request is ever made.
// ============================================================================

type AuthExtra = { auth?: { fleetId?: { enabled?: unknown } } };

/** True only when this build turned "Continue with Fleet ID" on (`extra.auth.fleetId.enabled`). */
export function isFleetIdEnabled(): boolean {
  const extra = Constants.expoConfig?.extra as AuthExtra | undefined;
  return extra?.auth?.fleetId?.enabled === true;
}
