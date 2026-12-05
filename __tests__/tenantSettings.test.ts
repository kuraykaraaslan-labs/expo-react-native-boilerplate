import {
  changedSettings,
  pickSettings,
  saveSettingsDiff,
  settingsFromAnswer,
  speaksDottedKeys,
  TENANT_SETTING_DEFAULTS,
  toApiSettings,
} from "@/utils/tenantSettings";
import { readSetting } from "@/utils/settingKeys";

/** An axios-shaped HTTP error, as the transport rejects with it. */
const httpError = (status: number, data: Record<string, unknown> = {}) => Object.assign(new Error("fail"), { response: { status, data, headers: {} } });

describe("readSetting", () => {
  it("prefers the new name, falls back to the old one, and ignores prototype names", () => {
    expect(readSetting({ "tenant_branding.brandPrimaryColor": "#111", brandPrimaryColor: "#222" }, "tenant_branding.brandPrimaryColor", "brandPrimaryColor")).toBe("#111");
    expect(readSetting({ brandPrimaryColor: "#222" }, "tenant_branding.brandPrimaryColor", "brandPrimaryColor")).toBe("#222");
    expect(readSetting({}, "tenant_branding.brandPrimaryColor", "brandPrimaryColor")).toBeUndefined();
    expect(readSetting({}, "constructor", "toString")).toBeUndefined();
  });
});

describe("pickSettings", () => {
  it("reads the new (dotted) names and falls back to the server defaults", () => {
    expect(pickSettings({})).toEqual(TENANT_SETTING_DEFAULTS);
    expect(pickSettings({ "tenant_member.defaultMemberRole": "ADMIN", "notification_mail.smtpPassword": "***SET***", unrelated: "x" })).toEqual({
      ...TENANT_SETTING_DEFAULTS,
      defaultMemberRole: "ADMIN",
    });
  });

  it("falls back to the old names from a server older than 2.5.0", () => {
    expect(pickSettings({ defaultMemberRole: "ADMIN", tenantMemberDualControl: "true", defaultLanguage: "tr" })).toEqual({
      defaultMemberRole: "ADMIN",
      tenantMemberDualControl: "true",
      defaultLanguage: "tr",
    });
  });

  it("takes the new name over its alias when a 2.5.0+ server answers both", () => {
    expect(pickSettings({ "tenant_member.dualControl": "true", tenantMemberDualControl: "false" }).tenantMemberDualControl).toBe("true");
  });

  it("treats an empty string as not set", () => {
    expect(pickSettings({ "tenant_setting.defaultLanguage": "" }).defaultLanguage).toBe("en");
    expect(pickSettings({ defaultLanguage: "" }).defaultLanguage).toBe("en");
  });
});

describe("settingsFromAnswer", () => {
  it("returns only the fields the answer holds, by field name", () => {
    expect(settingsFromAnswer({ "tenant_setting.defaultLanguage": "tr", defaultLanguage: "tr" })).toEqual({ defaultLanguage: "tr" });
    expect(settingsFromAnswer({ tenantMemberDualControl: "true" })).toEqual({ tenantMemberDualControl: "true" });
    expect(settingsFromAnswer({})).toEqual({});
  });
});

describe("changedSettings", () => {
  it("returns only the keys that differ", () => {
    const saved = pickSettings({});
    expect(changedSettings(saved, saved)).toEqual({});
    expect(changedSettings(saved, { ...saved, defaultLanguage: "tr", tenantMemberDualControl: "true" })).toEqual({
      defaultLanguage: "tr",
      tenantMemberDualControl: "true",
    });
  });
});

describe("speaksDottedKeys", () => {
  it("recognises a 2.5.0+ answer by a dotted tenant_* key, and nothing else", () => {
    expect(speaksDottedKeys({ "tenant_setting.siteName": "Acme" })).toBe(true);
    expect(speaksDottedKeys({ defaultLanguage: "en", "fleet_license.deployment_id": "d" })).toBe(false); // a pre-2.5.0 dotted key
    expect(speaksDottedKeys({})).toBe(false);
  });
});

describe("toApiSettings", () => {
  it("maps the draft fields to the new names, or keeps the old names", () => {
    const diff = { defaultMemberRole: "ADMIN", tenantMemberDualControl: "true", defaultLanguage: "tr" };
    expect(toApiSettings(diff, "dotted")).toEqual({
      "tenant_member.defaultMemberRole": "ADMIN",
      "tenant_member.dualControl": "true",
      "tenant_setting.defaultLanguage": "tr",
    });
    expect(toApiSettings(diff, "legacy")).toEqual(diff);
  });
});

describe("saveSettingsDiff", () => {
  const ok = { settings: { "tenant_setting.defaultLanguage": "tr" }, pending: [] };

  it("saves under the new names", async () => {
    const save = jest.fn().mockResolvedValue(ok);
    expect(await saveSettingsDiff(save, { defaultLanguage: "tr" }, false)).toBe(ok);
    expect(save.mock.calls).toEqual([[{ "tenant_setting.defaultLanguage": "tr" }]]);
  });

  it("retries once under the old names when a server not known to be 2.5.0+ refuses the batch with a 400", async () => {
    const legacy = { settings: { defaultLanguage: "tr" }, pending: [] };
    const save = jest.fn().mockRejectedValueOnce(httpError(400, { message: "Unknown setting key(s)" })).mockResolvedValueOnce(legacy);
    expect(await saveSettingsDiff(save, { defaultLanguage: "tr" }, false)).toBe(legacy);
    expect(save.mock.calls).toEqual([[{ "tenant_setting.defaultLanguage": "tr" }], [{ defaultLanguage: "tr" }]]);
  });

  it("does not retry for a server known to speak the new names, or for another error", async () => {
    const save400 = jest.fn().mockRejectedValue(httpError(400));
    await expect(saveSettingsDiff(save400, { defaultLanguage: "tr" }, true)).rejects.toBeTruthy();
    expect(save400).toHaveBeenCalledTimes(1);
    const save403 = jest.fn().mockRejectedValue(httpError(403));
    await expect(saveSettingsDiff(save403, { defaultLanguage: "tr" }, false)).rejects.toBeTruthy();
    expect(save403).toHaveBeenCalledTimes(1);
  });
});
