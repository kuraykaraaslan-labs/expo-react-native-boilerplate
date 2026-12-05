// ============================================================================
// Setting key names across server versions.
// next-boilerplate 2.5.0 (phase 81) renamed every setting key to
// `<moduleId>.<camelCaseLeaf>` (`brandPrimaryColor` → `tenant_branding.brandPrimaryColor`).
// A 2.5.0+ server answers both names on GET /settings/public and GET/POST /settings
// (decision D81-6), but an older server only knows the old names, and the old
// names will go once every supported app version reads the new ones. So the app
// reads the new name first and falls back to the old one.
// ============================================================================

/** A setting's value under its new (dotted) name, else under its pre-2.5.0 name; undefined when neither is present. */
export function readSetting(settings: Record<string, string | undefined>, key: string, legacyKey: string): string | undefined {
  if (Object.prototype.hasOwnProperty.call(settings, key) && typeof settings[key] === "string") return settings[key];
  if (Object.prototype.hasOwnProperty.call(settings, legacyKey) && typeof settings[legacyKey] === "string") return settings[legacyKey];
  return undefined;
}
