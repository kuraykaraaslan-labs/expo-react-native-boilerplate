import { normalizeApiError } from "@/libs/apiError";
import { readSetting } from "@/utils/settingKeys";

// ============================================================================
// The tenant settings this app edits (A3: an explicit allowlist, never a raw
// key/value editor). Keys and defaults mirror next-boilerplate's field files:
//   tenant_member/server/tenant_member.settings.fields.ts
//   tenant_setting/server/tenant_setting.localization.fields.ts
// The server stores every value as a string; booleans are 'true' | 'false'.
//
// The draft uses the app's own field names (the pre-2.5.0 key names). Only the
// API mapping knows the server's names: the new dotted key (2.5.0+, phase 81)
// first, the old name as the fallback for an older server (utils/settingKeys).
// ============================================================================

export const TENANT_SETTING_KEYS = ["defaultMemberRole", "tenantMemberDualControl", "defaultLanguage"] as const;
export type TenantSettingKey = (typeof TENANT_SETTING_KEYS)[number];
export type TenantSettingsDraft = Record<TenantSettingKey, string>;

/** Each field's setting key on a 2.5.0+ server. The old key is the field's own name. */
export const TENANT_SETTING_API_KEYS: Record<TenantSettingKey, string> = {
  defaultMemberRole: "tenant_member.defaultMemberRole",
  tenantMemberDualControl: "tenant_member.dualControl",
  defaultLanguage: "tenant_setting.defaultLanguage",
};

export const TENANT_SETTING_DEFAULTS: TenantSettingsDraft = {
  defaultMemberRole: "USER",
  tenantMemberDualControl: "false",
  defaultLanguage: "en",
};

/** OWNER is deliberately absent: defaulting new members to owner is unsafe (server rule). */
export const DEFAULT_MEMBER_ROLES = ["USER", "ADMIN"] as const;

/** The fields present in a settings answer (new name first, then the old one), by field name. */
export function settingsFromAnswer(all: Record<string, string>): Partial<TenantSettingsDraft> {
  const out: Partial<TenantSettingsDraft> = {};
  for (const key of TENANT_SETTING_KEYS) {
    const value = readSetting(all, TENANT_SETTING_API_KEYS[key], key);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

/** The allowlisted values of a `GET /settings` answer, with the server's defaults for keys that were never set. */
export function pickSettings(all: Record<string, string>): TenantSettingsDraft {
  const out = { ...TENANT_SETTING_DEFAULTS };
  for (const [key, value] of Object.entries(settingsFromAnswer(all)) as [TenantSettingKey, string][]) {
    if (value !== "") out[key] = value;
  }
  return out;
}

/** Only what changed — the POST must not rewrite untouched keys (and gated keys queue approvals). */
export function changedSettings(saved: TenantSettingsDraft, draft: TenantSettingsDraft): Partial<TenantSettingsDraft> {
  const diff: Partial<TenantSettingsDraft> = {};
  for (const key of TENANT_SETTING_KEYS) if (draft[key] !== saved[key]) diff[key] = draft[key];
  return diff;
}

/**
 * True when a settings answer comes from a 2.5.0+ server: it carries a dotted `tenant_*.` key. No pre-2.5.0 key
 * starts with `tenant_` and holds a dot, so this never mistakes an old server for a new one. An answer without
 * such a key (a tenant that set nothing) proves nothing.
 */
export function speaksDottedKeys(all: Record<string, string>): boolean {
  return Object.keys(all).some((key) => /^tenant_[a-z_]+\./.test(key));
}

/** A draft diff under the server's key names: the new dotted names, or the old names for a pre-2.5.0 server. */
export function toApiSettings(diff: Partial<TenantSettingsDraft>, dialect: "dotted" | "legacy"): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(diff) as [TenantSettingKey, string][]) {
    out[dialect === "dotted" ? TENANT_SETTING_API_KEYS[key] : key] = value;
  }
  return out;
}

type SaveAnswer = { settings: Record<string, string>; pending: { key: string; approvalItemId: string }[] };

/**
 * POSTs a draft diff under the new key names. When the server is not known to speak them (`knownDotted` false) and
 * refuses the batch as a validation error (a pre-2.5.0 server refuses keys it does not declare, so nothing was
 * written), the same diff is sent once more under the old names.
 */
export async function saveSettingsDiff(
  save: (settings: Record<string, string>) => Promise<SaveAnswer>,
  diff: Partial<TenantSettingsDraft>,
  knownDotted: boolean,
): Promise<SaveAnswer> {
  try {
    return await save(toApiSettings(diff, "dotted"));
  } catch (err: unknown) {
    if (knownDotted || normalizeApiError(err).statusCode !== 400) throw err;
    return save(toApiSettings(diff, "legacy"));
  }
}
