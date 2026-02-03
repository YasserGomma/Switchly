import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockStore, MockConf } = vi.hoisted(() => {
  const mockStore: Record<string, any> = {};
  const MockConf = class {
    constructor(opts: any) {
      if (opts?.defaults) {
        for (const [key, val] of Object.entries(opts.defaults)) {
          if (!(key in mockStore)) {
            mockStore[key] = JSON.parse(JSON.stringify(val));
          }
        }
      }
    }
    get(key: string) {
      return JSON.parse(JSON.stringify(mockStore[key] ?? null));
    }
    set(key: string, value: any) {
      mockStore[key] = JSON.parse(JSON.stringify(value));
    }
    get path() {
      return "/mock/config/path";
    }
  };
  return { mockStore, MockConf };
});

vi.mock("conf", () => ({ default: MockConf }));

import {
  getProfiles,
  getActiveProfileName,
  getActiveProfile,
  getProfile,
  profileExists,
  addProfile,
  updateProfile,
  removeProfile,
  setActiveProfile,
  renameProfile,
  getBindings,
  setBinding,
  removeBinding,
  addHistoryEvent,
  getHistory,
  clearHistory,
  getConfigPath,
} from "../services/store.js";
import type { Profile, SwitchEvent } from "../types/index.js";

function makeProfile(name: string, overrides?: Partial<Profile>): Profile {
  return {
    name,
    gitName: `User ${name}`,
    gitEmail: `${name}@example.com`,
    sshKeyPath: `/home/user/.ssh/switchly_${name}`,
    sshHost: `github.com-${name}`,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("Store Service", () => {
  beforeEach(() => {
    // Reset the mock store before each test
    mockStore.profiles = [];
    mockStore.activeProfile = null;
    mockStore.bindings = {};
    mockStore.history = [];
  });

  // ========================================
  // Profiles CRUD
  // ========================================
  describe("profiles CRUD", () => {
    it("getProfiles should return empty array initially", () => {
      expect(getProfiles()).toEqual([]);
    });

    it("addProfile should add a profile", () => {
      const profile = makeProfile("personal");
      addProfile(profile);
      expect(getProfiles()).toHaveLength(1);
      expect(getProfiles()[0].name).toBe("personal");
    });

    it("getProfile should return the profile by name", () => {
      addProfile(makeProfile("work"));
      const result = getProfile("work");
      expect(result).not.toBeNull();
      expect(result!.name).toBe("work");
      expect(result!.gitEmail).toBe("work@example.com");
    });

    it("getProfile should return null for non-existent profile", () => {
      expect(getProfile("nope")).toBeNull();
    });

    it("profileExists should return true/false correctly", () => {
      addProfile(makeProfile("test"));
      expect(profileExists("test")).toBe(true);
      expect(profileExists("nope")).toBe(false);
    });

    it("updateProfile should update fields", () => {
      addProfile(makeProfile("personal"));
      updateProfile("personal", { gitEmail: "new@example.com" });
      const updated = getProfile("personal");
      expect(updated!.gitEmail).toBe("new@example.com");
      expect(updated!.gitName).toBe("User personal"); // unchanged
    });

    it("updateProfile should be a no-op for non-existent profile", () => {
      addProfile(makeProfile("a"));
      updateProfile("nonexistent", { gitEmail: "nope" });
      expect(getProfiles()).toHaveLength(1);
    });

    it("removeProfile should remove and return true", () => {
      addProfile(makeProfile("personal"));
      addProfile(makeProfile("work"));
      const result = removeProfile("personal");
      expect(result).toBe(true);
      expect(getProfiles()).toHaveLength(1);
      expect(getProfiles()[0].name).toBe("work");
    });

    it("removeProfile should return false for non-existent profile", () => {
      expect(removeProfile("nope")).toBe(false);
    });

    it("removeProfile should clear active profile if it was the removed one", () => {
      addProfile(makeProfile("personal"));
      setActiveProfile("personal");
      removeProfile("personal");
      expect(getActiveProfileName()).toBeNull();
    });

    it("removeProfile should not clear active profile if different one was removed", () => {
      addProfile(makeProfile("personal"));
      addProfile(makeProfile("work"));
      setActiveProfile("personal");
      removeProfile("work");
      expect(getActiveProfileName()).toBe("personal");
    });
  });

  // ========================================
  // Active Profile
  // ========================================
  describe("active profile", () => {
    it("getActiveProfileName should return null initially", () => {
      expect(getActiveProfileName()).toBeNull();
    });

    it("setActiveProfile should set the active profile", () => {
      setActiveProfile("work");
      expect(getActiveProfileName()).toBe("work");
    });

    it("getActiveProfile should return the full profile object", () => {
      addProfile(makeProfile("personal"));
      setActiveProfile("personal");
      const active = getActiveProfile();
      expect(active).not.toBeNull();
      expect(active!.name).toBe("personal");
      expect(active!.gitEmail).toBe("personal@example.com");
    });

    it("getActiveProfile should return null when no active profile", () => {
      expect(getActiveProfile()).toBeNull();
    });

    it("getActiveProfile should return null when active name doesn't match any profile", () => {
      setActiveProfile("deleted");
      expect(getActiveProfile()).toBeNull();
    });
  });

  // ========================================
  // Rename Profile
  // ========================================
  describe("renameProfile", () => {
    it("should rename an existing profile", () => {
      addProfile(makeProfile("old"));
      const result = renameProfile("old", "new");
      expect(result).toBe(true);
      expect(profileExists("old")).toBe(false);
      expect(profileExists("new")).toBe(true);
      expect(getProfile("new")!.gitName).toBe("User old"); // other fields preserved
    });

    it("should return false for non-existent profile", () => {
      expect(renameProfile("nope", "new")).toBe(false);
    });

    it("should update activeProfile when renaming the active profile", () => {
      addProfile(makeProfile("active-one"));
      setActiveProfile("active-one");
      renameProfile("active-one", "renamed");
      expect(getActiveProfileName()).toBe("renamed");
    });

    it("should not change activeProfile when renaming a different profile", () => {
      addProfile(makeProfile("a"));
      addProfile(makeProfile("b"));
      setActiveProfile("a");
      renameProfile("b", "c");
      expect(getActiveProfileName()).toBe("a");
    });

    it("should update bindings that reference the old profile name", () => {
      addProfile(makeProfile("old"));
      setBinding("/some/path", "old");
      setBinding("/other/path", "other");
      renameProfile("old", "new");
      const bindings = getBindings();
      expect(bindings["/some/path"]).toBe("new");
      expect(bindings["/other/path"]).toBe("other");
    });
  });

  // ========================================
  // Bindings
  // ========================================
  describe("bindings", () => {
    it("getBindings should return empty object initially", () => {
      expect(getBindings()).toEqual({});
    });

    it("getBindings should return empty object when bindings not set", () => {
      delete mockStore.bindings;
      expect(getBindings()).toEqual({});
    });

    it("setBinding should add a binding", () => {
      setBinding("/home/user/work", "work");
      const bindings = getBindings();
      expect(bindings["/home/user/work"]).toBe("work");
    });

    it("setBinding should overwrite existing binding", () => {
      setBinding("/path", "old");
      setBinding("/path", "new");
      expect(getBindings()["/path"]).toBe("new");
    });

    it("removeBinding should remove and return true", () => {
      setBinding("/path", "work");
      const result = removeBinding("/path");
      expect(result).toBe(true);
      expect(getBindings()["/path"]).toBeUndefined();
    });

    it("removeBinding should return false for non-existent binding", () => {
      expect(removeBinding("/nope")).toBe(false);
    });
  });

  // ========================================
  // History
  // ========================================
  describe("history", () => {
    it("getHistory should return empty array initially", () => {
      expect(getHistory()).toEqual([]);
    });

    it("getHistory should return empty array when history not set", () => {
      delete mockStore.history;
      expect(getHistory()).toEqual([]);
    });

    it("addHistoryEvent should record an event", () => {
      const event: SwitchEvent = {
        from: "personal",
        to: "work",
        timestamp: "2026-01-01T10:00:00.000Z",
        trigger: "manual",
      };
      addHistoryEvent(event);
      const history = getHistory();
      expect(history).toHaveLength(1);
      expect(history[0].from).toBe("personal");
      expect(history[0].to).toBe("work");
      expect(history[0].trigger).toBe("manual");
    });

    it("addHistoryEvent should preserve chronological order", () => {
      addHistoryEvent({ from: null, to: "a", timestamp: "2026-01-01T01:00:00Z", trigger: "manual" });
      addHistoryEvent({ from: "a", to: "b", timestamp: "2026-01-01T02:00:00Z", trigger: "auto" });
      addHistoryEvent({ from: "b", to: "c", timestamp: "2026-01-01T03:00:00Z", trigger: "bind" });
      const history = getHistory();
      expect(history).toHaveLength(3);
      expect(history[0].to).toBe("a");
      expect(history[1].to).toBe("b");
      expect(history[2].to).toBe("c");
    });

    it("addHistoryEvent should cap history at 500 entries", () => {
      for (let i = 0; i < 510; i++) {
        addHistoryEvent({
          from: null,
          to: `profile-${i}`,
          timestamp: new Date().toISOString(),
          trigger: "manual",
        });
      }
      const history = getHistory();
      expect(history.length).toBeLessThanOrEqual(500);
      // Most recent entries should be kept
      expect(history[history.length - 1].to).toBe("profile-509");
    });

    it("clearHistory should empty the history", () => {
      addHistoryEvent({ from: null, to: "a", timestamp: "2026-01-01T00:00:00Z", trigger: "manual" });
      expect(getHistory()).toHaveLength(1);
      clearHistory();
      expect(getHistory()).toHaveLength(0);
    });
  });

  // ========================================
  // Config Path
  // ========================================
  describe("getConfigPath", () => {
    it("should return the config path", () => {
      expect(getConfigPath()).toBe("/mock/config/path");
    });
  });
});
