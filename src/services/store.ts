import Conf from "conf";
import type { Profile, Config } from "../types/index.js";

const config = new Conf<Config>({
  projectName: "switchly",
  defaults: {
    profiles: [],
    activeProfile: null,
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

export function getConfigPath(): string {
  return config.path;
}
