import type { Database } from "../../core/db/index.ts";
import { definitions, findDefinition, type SettingDefinition, type SettingValue } from "./definitions.ts";

export class SettingError extends Error {}

const scopeOf = (appId?: number) => (appId === undefined ? "" : `app:${appId}`);

function definitionOrThrow(key: string): SettingDefinition {
  const def = findDefinition(key);
  if (!def) throw new SettingError(`There is no setting called "${key}".`);
  return def;
}

/** Checks a value against its definition; returns it, or throws with a reason. */
export function validate(def: SettingDefinition, value: unknown): SettingValue {
  switch (def.type) {
    case "boolean":
      if (typeof value !== "boolean") throw new SettingError(`${def.key} is on or off (true or false).`);
      return value;
    case "number":
      if (typeof value !== "number" || !Number.isFinite(value) || value < def.min || value > def.max)
        throw new SettingError(`${def.key} is a number from ${def.min} to ${def.max}.`);
      return value;
    case "choice":
      if (typeof value !== "string" || !def.choices.includes(value))
        throw new SettingError(`${def.key} is one of: ${def.choices.join(", ")}.`);
      return value;
    case "text":
      if (typeof value !== "string" || value.length > def.maxLength || /\p{Cc}/u.test(value))
        throw new SettingError(`${def.key} is text of at most ${def.maxLength} characters on one line.`);
      return value;
  }
}

/** Turns text typed at a command line into a value for this setting. */
export function parseValue(key: string, text: string): SettingValue {
  const def = definitionOrThrow(key);
  const t = text.trim();
  if (def.type === "boolean") {
    if (/^(true|on|yes)$/i.test(t)) return true;
    if (/^(false|off|no)$/i.test(t)) return false;
    return validate(def, t);
  }
  if (def.type === "number") return validate(def, t === "" ? NaN : Number(t));
  if (def.type === "text") return validate(def, t.replace(/^"(.*)"$/, "$1"));
  return validate(def, t);
}

function readStored(db: Database, scope: string, key: string): SettingValue | undefined {
  const row = db.prepare("SELECT value FROM settings WHERE scope = ? AND key = ?").get(scope, key) as
    | { value: string }
    | undefined;
  if (!row) return undefined;
  const def = definitionOrThrow(key);
  try {
    return validate(def, JSON.parse(row.value));
  } catch {
    return undefined; // A stored value that no longer fits falls back to the default.
  }
}

/** The value in effect: the app's own value, then the PC's, then the default. */
export function getSetting(db: Database, key: string, appId?: number): SettingValue {
  const def = definitionOrThrow(key);
  if (appId !== undefined && def.perApp) {
    const own = readStored(db, scopeOf(appId), key);
    if (own !== undefined) return own;
  }
  return readStored(db, "", key) ?? def.default;
}

export type SetOptions = {
  appId?: number;
  /** True only when the owner is changing it on the PC. Needed to turn a safeguard off. */
  asOwner?: boolean;
};

export function setSetting(db: Database, key: string, value: unknown, options: SetOptions = {}): SettingValue {
  const def = definitionOrThrow(key);
  if (options.appId !== undefined && !def.perApp) throw new SettingError(`${key} applies to the whole PC, not one app.`);
  const checked = validate(def, value);
  if (def.safeguard && checked === false && !options.asOwner)
    throw new SettingError(`${key} is a safeguard. Only the owner can turn it off, on the PC.`);
  db.prepare(
    "INSERT INTO settings (scope, key, value, updated_at) VALUES (?, ?, ?, ?) " +
      "ON CONFLICT (scope, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
  ).run(scopeOf(options.appId), key, JSON.stringify(checked), new Date().toISOString());
  return checked;
}

/**
 * Goes back to the default (or, for one app, to the PC's value). Safeguards default to on,
 * so this never turns one off.
 */
export function resetSetting(db: Database, key: string, options: Pick<SetOptions, "appId"> = {}): void {
  definitionOrThrow(key);
  db.prepare("DELETE FROM settings WHERE scope = ? AND key = ?").run(scopeOf(options.appId), key);
}

/** Forgets every value set for one app, when it is disconnected. */
export function clearAppSettings(db: Database, appId: number): void {
  db.prepare("DELETE FROM settings WHERE scope = ?").run(scopeOf(appId));
}

export type SettingState = {
  key: string;
  description: string;
  value: SettingValue;
  default: SettingValue;
  changed: boolean;
  perApp: boolean;
};

/** Every setting with the value in effect, for the PC or for one app. */
export function listSettings(db: Database, appId?: number): SettingState[] {
  return definitions
    .filter((d) => appId === undefined || d.perApp)
    .map((d) => {
      const value = getSetting(db, d.key, appId);
      return { key: d.key, description: d.description, value, default: d.default, changed: value !== d.default, perApp: d.perApp };
    });
}
