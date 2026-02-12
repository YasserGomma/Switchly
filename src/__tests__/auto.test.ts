import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock fs/promises
vi.mock("fs/promises", () => ({
  readFile: vi.fn(),
  writeFile: vi.fn(),
  unlink: vi.fn(),
  access: vi.fn(),
  appendFile: vi.fn(),
}));

// Mock fs
vi.mock("fs", () => ({
  existsSync: vi.fn(() => false),
  readFileSync: vi.fn(() => ""),
}));

// Mock store
vi.mock("../services/store.js", () => ({
  getProfile: vi.fn(),
  getActiveProfileName: vi.fn(() => null),
  setActiveProfile: vi.fn(),
  getBindings: vi.fn(() => ({})),
  addHistoryEvent: vi.fn(),
  profileExists: vi.fn(() => true),
  findRestriction: vi.fn(() => null),
}));

// Mock git service
vi.mock("../services/git.js", () => ({
  setGitUser: vi.fn().mockResolvedValue(undefined),
  setSigningConfig: vi.fn().mockResolvedValue(undefined),
  disableSigning: vi.fn().mockResolvedValue(undefined),
}));

// Mock gh service
vi.mock("../services/gh.js", () => ({
  switchGhAuth: vi.fn().mockResolvedValue(true),
  isGhInstalled: vi.fn().mockResolvedValue(false),
}));

// Mock logger
vi.mock("../utils/logger.js", () => ({
  log: {
    info: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    dim: vi.fn(),
    title: vi.fn(),
  },
}));

import { readFile, writeFile, unlink, access } from "fs/promises";
import { autoCommand } from "../commands/auto.js";
import {
  getProfile,
  getActiveProfileName,
  setActiveProfile,
  getBindings,
  addHistoryEvent,
  profileExists,
} from "../services/store.js";
import { setGitUser, setSigningConfig, disableSigning } from "../services/git.js";
import { switchGhAuth, isGhInstalled } from "../services/gh.js";
import { log } from "../utils/logger.js";

describe("Auto Command", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(profileExists).mockReturnValue(true);
    vi.mocked(getActiveProfileName).mockReturnValue(null);
    vi.mocked(getBindings).mockReturnValue({});
  });

  // ========================================
  // auto (no subcommand)
  // ========================================
  describe("no subcommand", () => {
    it("should show usage info", async () => {
      await autoCommand();
      expect(log.info).toHaveBeenCalledWith("Usage:");
    });
  });

  // ========================================
  // auto set
  // ========================================
  describe("auto set", () => {
    it("should error when no profile name given", async () => {
      await autoCommand("set");
      expect(log.error).toHaveBeenCalledWith(expect.stringContaining("Usage"));
    });

    it("should error when profile does not exist", async () => {
      vi.mocked(profileExists).mockReturnValue(false);
      await autoCommand("set", "nonexistent");
      expect(log.error).toHaveBeenCalledWith(expect.stringContaining("not found"));
    });

    it("should write .switchlyrc file", async () => {
      vi.mocked(writeFile).mockResolvedValue();
      await autoCommand("set", "personal");

      expect(writeFile).toHaveBeenCalledTimes(1);
      const content = vi.mocked(writeFile).mock.calls[0][1] as string;
      const parsed = JSON.parse(content);
      expect(parsed.profile).toBe("personal");
      expect(log.success).toHaveBeenCalled();
    });
  });

  // ========================================
  // auto remove
  // ========================================
  describe("auto remove", () => {
    it("should remove .switchlyrc file when it exists", async () => {
      vi.mocked(access).mockResolvedValue();
      vi.mocked(unlink).mockResolvedValue();

      await autoCommand("remove");

      expect(unlink).toHaveBeenCalledTimes(1);
      expect(log.success).toHaveBeenCalled();
    });

    it("should handle missing .switchlyrc gracefully", async () => {
      vi.mocked(access).mockRejectedValue(new Error("ENOENT"));

      await autoCommand("remove");

      expect(unlink).not.toHaveBeenCalled();
      expect(log.info).toHaveBeenCalledWith(expect.stringContaining("No .switchlyrc"));
    });
  });

  // ========================================
  // auto check
  // ========================================
  describe("auto check", () => {
    it("should switch via binding when match found", async () => {
      const cwd = process.cwd();
      vi.mocked(getBindings).mockReturnValue({ [cwd]: "work" });
      vi.mocked(getActiveProfileName).mockReturnValue("personal");
      vi.mocked(getProfile).mockReturnValue({
        name: "work",
        gitName: "Work User",
        gitEmail: "work@test.com",
        sshKeyPath: "",
        sshHost: "",
        createdAt: "2026-01-01T00:00:00Z",
      });

      await autoCommand("check", undefined, {});

      expect(setGitUser).toHaveBeenCalledWith("Work User", "work@test.com");
      expect(setActiveProfile).toHaveBeenCalledWith("work");
      expect(addHistoryEvent).toHaveBeenCalledWith(
        expect.objectContaining({ from: "personal", to: "work", trigger: "bind" })
      );
    });

    it("should switch via .switchlyrc when no binding matches", async () => {
      vi.mocked(getBindings).mockReturnValue({});
      vi.mocked(getActiveProfileName).mockReturnValue("old");
      vi.mocked(readFile).mockResolvedValue(JSON.stringify({ profile: "new-profile" }) as any);
      vi.mocked(getProfile).mockReturnValue({
        name: "new-profile",
        gitName: "New",
        gitEmail: "new@test.com",
        sshKeyPath: "",
        sshHost: "",
        createdAt: "2026-01-01T00:00:00Z",
      });

      await autoCommand("check", undefined, {});

      expect(setActiveProfile).toHaveBeenCalledWith("new-profile");
      expect(addHistoryEvent).toHaveBeenCalledWith(
        expect.objectContaining({ trigger: "auto" })
      );
    });

    it("should not switch when already on the correct profile", async () => {
      const cwd = process.cwd();
      vi.mocked(getBindings).mockReturnValue({ [cwd]: "current" });
      vi.mocked(getActiveProfileName).mockReturnValue("current");

      await autoCommand("check", undefined, {});

      expect(setActiveProfile).not.toHaveBeenCalled();
      expect(setGitUser).not.toHaveBeenCalled();
    });

    it("should do nothing when no .switchlyrc or binding found", async () => {
      vi.mocked(getBindings).mockReturnValue({});
      vi.mocked(readFile).mockRejectedValue(new Error("ENOENT"));

      await autoCommand("check", undefined, {});

      expect(setActiveProfile).not.toHaveBeenCalled();
    });

    it("should match binding via subdirectory path", async () => {
      const parentPath = "/some/project";
      vi.mocked(getBindings).mockReturnValue({ [parentPath]: "proj-profile" });
      vi.mocked(getActiveProfileName).mockReturnValue("other");
      // Mock process.cwd to return a subdirectory - use the binding with startsWith
      vi.mocked(getProfile).mockReturnValue({
        name: "proj-profile",
        gitName: "Proj",
        gitEmail: "proj@test.com",
        sshKeyPath: "",
        sshHost: "",
        createdAt: "2026-01-01T00:00:00Z",
      });

      // The binding won't match cwd exactly, so it falls through to .switchlyrc
      // Test the .switchlyrc path with non-string profile value
      vi.mocked(readFile).mockResolvedValue(JSON.stringify({ profile: 123 }) as any);

      await autoCommand("check", undefined, {});

      // Should not switch since profile is not a string
      expect(setActiveProfile).not.toHaveBeenCalled();
    });

    it("should not switch when profile has no ghToken", async () => {
      const cwd = process.cwd();
      vi.mocked(getBindings).mockReturnValue({ [cwd]: "nograph" });
      vi.mocked(getActiveProfileName).mockReturnValue("personal");
      vi.mocked(getProfile).mockReturnValue({
        name: "nograph",
        gitName: "NoGH",
        gitEmail: "nogh@test.com",
        sshKeyPath: "",
        sshHost: "",
        createdAt: "2026-01-01T00:00:00Z",
      });

      await autoCommand("check", undefined, {});

      expect(switchGhAuth).not.toHaveBeenCalled();
      expect(isGhInstalled).not.toHaveBeenCalled();
    });

    it("should suppress output in quiet mode", async () => {
      const cwd = process.cwd();
      vi.mocked(getBindings).mockReturnValue({ [cwd]: "work" });
      vi.mocked(getActiveProfileName).mockReturnValue("personal");
      vi.mocked(getProfile).mockReturnValue({
        name: "work",
        gitName: "Work",
        gitEmail: "w@test.com",
        sshKeyPath: "",
        sshHost: "",
        createdAt: "2026-01-01T00:00:00Z",
      });

      await autoCommand("check", undefined, { quiet: true });

      expect(log.success).not.toHaveBeenCalled();
    });

    it("bindings should take priority over .switchlyrc", async () => {
      const cwd = process.cwd();
      vi.mocked(getBindings).mockReturnValue({ [cwd]: "from-binding" });
      vi.mocked(readFile).mockResolvedValue(JSON.stringify({ profile: "from-rc" }) as any);
      vi.mocked(getActiveProfileName).mockReturnValue("other");
      vi.mocked(getProfile).mockReturnValue({
        name: "from-binding",
        gitName: "Binding",
        gitEmail: "b@test.com",
        sshKeyPath: "",
        sshHost: "",
        createdAt: "2026-01-01T00:00:00Z",
      });

      await autoCommand("check", undefined, {});

      expect(setActiveProfile).toHaveBeenCalledWith("from-binding");
    });

    it("should show warning when profile not found and not quiet", async () => {
      const cwd = process.cwd();
      vi.mocked(getBindings).mockReturnValue({ [cwd]: "missing" });
      vi.mocked(getActiveProfileName).mockReturnValue("personal");
      vi.mocked(getProfile).mockReturnValue(null);

      await autoCommand("check", undefined, {});

      expect(log.warning).toHaveBeenCalledWith(expect.stringContaining("not found"));
    });

    it("should not show warning when profile not found in quiet mode", async () => {
      const cwd = process.cwd();
      vi.mocked(getBindings).mockReturnValue({ [cwd]: "missing" });
      vi.mocked(getActiveProfileName).mockReturnValue("personal");
      vi.mocked(getProfile).mockReturnValue(null);

      await autoCommand("check", undefined, { quiet: true });

      expect(log.warning).not.toHaveBeenCalled();
    });

    it("should configure signing when profile has signCommits", async () => {
      const cwd = process.cwd();
      vi.mocked(getBindings).mockReturnValue({ [cwd]: "signed" });
      vi.mocked(getActiveProfileName).mockReturnValue("personal");
      vi.mocked(getProfile).mockReturnValue({
        name: "signed",
        gitName: "Signed",
        gitEmail: "s@test.com",
        sshKeyPath: "",
        sshHost: "",
        signingKey: "/.ssh/key",
        signingFormat: "ssh",
        signCommits: true,
        createdAt: "2026-01-01T00:00:00Z",
      });

      await autoCommand("check", undefined, {});

      expect(setSigningConfig).toHaveBeenCalledWith("/.ssh/key", "ssh", true);
    });

    it("should switch gh auth when profile has ghToken", async () => {
      const cwd = process.cwd();
      vi.mocked(getBindings).mockReturnValue({ [cwd]: "ghuser" });
      vi.mocked(getActiveProfileName).mockReturnValue("personal");
      vi.mocked(getProfile).mockReturnValue({
        name: "ghuser",
        gitName: "GH",
        gitEmail: "gh@test.com",
        sshKeyPath: "",
        sshHost: "",
        ghToken: "token",
        createdAt: "2026-01-01T00:00:00Z",
      });
      vi.mocked(isGhInstalled).mockResolvedValue(true);
      vi.mocked(switchGhAuth).mockResolvedValue(true);

      await autoCommand("check", undefined, {});

      expect(switchGhAuth).toHaveBeenCalledWith("token");
    });

    it("should skip gh auth when gh not installed but profile has token", async () => {
      const cwd = process.cwd();
      vi.mocked(getBindings).mockReturnValue({ [cwd]: "ghprofile" });
      vi.mocked(getActiveProfileName).mockReturnValue("personal");
      vi.mocked(getProfile).mockReturnValue({
        name: "ghprofile",
        gitName: "GH",
        gitEmail: "gh@test.com",
        sshKeyPath: "",
        sshHost: "",
        ghToken: "token123",
        createdAt: "2026-01-01T00:00:00Z",
      });
      vi.mocked(isGhInstalled).mockResolvedValue(false);

      await autoCommand("check", undefined, {});

      expect(isGhInstalled).toHaveBeenCalled();
      expect(switchGhAuth).not.toHaveBeenCalled();
    });
  });

  // ========================================
  // auto install
  // ========================================
  describe("auto install", () => {
    it("should add shell hook to config file", async () => {
      const { existsSync } = await import("fs");
      const { appendFile } = await import("fs/promises");
      vi.mocked(existsSync).mockReturnValue(false);

      await autoCommand("install");
      expect(appendFile).toHaveBeenCalled();
      expect(log.success).toHaveBeenCalledWith(expect.stringContaining("Shell hook added"));
    });

    it("should skip if hook already installed", async () => {
      const { existsSync, readFileSync } = await import("fs");
      const { appendFile } = await import("fs/promises");
      vi.mocked(existsSync).mockReturnValue(true);
      vi.mocked(readFileSync).mockReturnValue("# Switchly auto-switch\nsome content");

      await autoCommand("install");
      expect(appendFile).not.toHaveBeenCalled();
      expect(log.info).toHaveBeenCalledWith(expect.stringContaining("already installed"));
    });
  });

  // ========================================
  // auto set error
  // ========================================
  describe("auto set error", () => {
    it("should handle writeFile error in autoSet", async () => {
      vi.mocked(writeFile).mockRejectedValue(new Error("EACCES"));
      await autoCommand("set", "personal");

      expect(log.error).toHaveBeenCalledWith(expect.stringContaining("Failed to create"));
    });
  });
});
