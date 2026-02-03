import Conf from "conf";
import type { Profile, Config, SwitchEvent } from "../types/index.js";

const config = new Conf<Config>({
  projectName: "switchly",
  defaults: {
    profiles: [],
    activeProfile: null,
    bindings: {},
    history: [],
  },
});

export function getProfiles(): Profile[] {
  return config.get("profiles");
}

export function getActiveProfileName(): string | null {
  return config.get("activeProfile");
}

export function getActiveProfile(): Profile | null {
  const activeName = getActiveProfileName();
  if (!activeName) return null;
  return getProfiles().find((p) => p.name === activeName) || null;
}

export function getProfile(name: string): Profile | null {
  return getProfiles().find((p) => p.name === name) || null;
}

export function profileExists(name: string): boolean {
  return getProfiles().some((p) => p.name === name);
}

export function addProfile(profile: Profile): void {
  const profiles = getProfiles();
  profiles.push(profile);
  config.set("profiles", profiles);
}

export function updateProfile(name: string, updates: Partial<Profile>): void {
  const profiles = getProfiles();
  const index = profiles.findIndex((p) => p.name === name);
  if (index !== -1) {
    profiles[index] = { ...profiles[index], ...updates };
    config.set("profiles", profiles);
  }
}

export function removeProfile(name: string): boolean {
  const profiles = getProfiles();
  const filtered = profiles.filter((p) => p.name !== name);
  if (filtered.length === profiles.length) return false;
  config.set("profiles", filtered);

  // Clear active profile if it was removed
  if (getActiveProfileName() === name) {
    config.set("activeProfile", null);
  }
  return true;
}

export function setActiveProfile(name: string | null): void {
  config.set("activeProfile", name);
}

export function renameProfile(oldName: string, newName: string): boolean {
  const profiles = getProfiles();
  const index = profiles.findIndex((p) => p.name === oldName);
  if (index === -1) return false;

  profiles[index] = { ...profiles[index], name: newName };
  config.set("profiles", profiles);

  // Update active profile reference if needed
  if (getActiveProfileName() === oldName) {
    config.set("activeProfile", newName);
  }

  // Update bindings that reference this profile
  const bindings = getBindings();
  let bindingsChanged = false;
  for (const [path, profileName] of Object.entries(bindings)) {
    if (profileName === oldName) {
      bindings[path] = newName;
      bindingsChanged = true;
    }
  }
  if (bindingsChanged) {
    config.set("bindings", bindings);
  }

  return true;
}

// ============================================
// Bindings (path -> profile)
// ============================================

export function getBindings(): Record<string, string> {
  return config.get("bindings") || {};
}

export function setBinding(dirPath: string, profileName: string): void {
  const bindings = getBindings();
  bindings[dirPath] = profileName;
  config.set("bindings", bindings);
}

export function removeBinding(dirPath: string): boolean {
  const bindings = getBindings();
  if (!(dirPath in bindings)) return false;
  delete bindings[dirPath];
  config.set("bindings", bindings);
  return true;
}

// ============================================
// History
// ============================================

const MAX_HISTORY = 500;

export function addHistoryEvent(event: SwitchEvent): void {
  const history = getHistory();
  history.push(event);
  // Keep history bounded
  if (history.length > MAX_HISTORY) {
    history.splice(0, history.length - MAX_HISTORY);
  }
  config.set("history", history);
}

export function getHistory(): SwitchEvent[] {
  return config.get("history") || [];
}

export function clearHistory(): void {
  config.set("history", []);
}

export function getConfigPath(): string {
  return config.path;
}
