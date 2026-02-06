import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../services/store.js", () => ({
  getProfiles: vi.fn(),
  getProfile: vi.fn(),
  setActiveProfile: vi.fn(),
  getActiveProfileName: vi.fn(),
  addHistoryEvent: vi.fn(),
  findRestriction: vi.fn(() => null),
}));

vi.mock("../services/git.js", () => ({
  setGitUser: vi.fn().mockResolvedValue(undefined),
  setSigningConfig: vi.fn().mockResolvedValue(undefined),
  disableSigning: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../services/gh.js", () => ({
  switchGhAuth: vi.fn(),
  isGhInstalled: vi.fn().mockResolvedValue(true),
}));

vi.mock("../utils/logger.js", () => ({
  log: { error: vi.fn(), info: vi.fn(), title: vi.fn(), success: vi.fn(), dim: vi.fn() },
}));

vi.mock("chalk", () => ({
  default: { dim: (s: string) => s, green: (s: string) => s, cyan: (s: string) => s },
}));

vi.mock("ora", () => ({
  default: () => ({
    start: () => ({ succeed: vi.fn(), fail: vi.fn(), warn: vi.fn() }),
  }),
}));

vi.mock("inquirer", () => ({
  default: { prompt: vi.fn() },
}));

import { getProfiles, getProfile, setActiveProfile, getActiveProfileName } from "../services/store.js";
import { setGitUser } from "../services/git.js";
import { switchCommand } from "../commands/switch.js";

describe("Switch Command", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should error when no profiles", async () => {
    vi.mocked(getProfiles).mockReturnValue([]);

    await switchCommand();

    expect(getProfiles).toHaveBeenCalled();
  });

  it("should error when profile not found", async () => {
    vi.mocked(getProfiles).mockReturnValue([
      { name: "personal", gitName: "P", gitEmail: "p@e.com", sshKeyPath: "", sshHost: "", createdAt: "2026-01-01T00:00:00.000Z" },
    ]);
    vi.mocked(getProfile).mockReturnValue(null);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await switchCommand("missing");

    expect(getProfile).toHaveBeenCalledWith("missing");
    logSpy.mockRestore();
  });

  it("should do nothing when already on profile", async () => {
    const profile = {
      name: "personal",
      gitName: "User",
      gitEmail: "user@example.com",
      sshKeyPath: "/.ssh/p",
      sshHost: "github.com-personal",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    vi.mocked(getProfiles).mockReturnValue([profile]);
    vi.mocked(getProfile).mockReturnValue(profile);
    vi.mocked(getActiveProfileName).mockReturnValue("personal");

    await switchCommand("personal");

    expect(setGitUser).not.toHaveBeenCalled();
  });

  it("should switch profile and set git user", async () => {
    const profile = {
      name: "work",
      gitName: "Work",
      gitEmail: "work@example.com",
      sshKeyPath: "/.ssh/w",
      sshHost: "github.com-work",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    vi.mocked(getProfiles).mockReturnValue([profile]);
    vi.mocked(getProfile).mockReturnValue(profile);
    vi.mocked(getActiveProfileName).mockReturnValue("personal");

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await switchCommand("work");

    expect(setGitUser).toHaveBeenCalledWith("Work", "work@example.com");
    logSpy.mockRestore();
  });

  it("should configure signing when profile has signCommits", async () => {
    const { setSigningConfig } = await import("../services/git.js");
    const profile = {
      name: "signed",
      gitName: "S",
      gitEmail: "s@example.com",
      sshKeyPath: "/.ssh/s",
      sshHost: "github.com-signed",
      signingKey: "/.ssh/key",
      signingFormat: "ssh" as const,
      signCommits: true,
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    vi.mocked(getProfiles).mockReturnValue([profile]);
    vi.mocked(getProfile).mockReturnValue(profile);
    vi.mocked(getActiveProfileName).mockReturnValue("personal");

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await switchCommand("signed");

    expect(setSigningConfig).toHaveBeenCalledWith("/.ssh/key", "ssh", true);
    logSpy.mockRestore();
  });

  it("should call disableSigning when profile has no signing", async () => {
    const { disableSigning } = await import("../services/git.js");
    const profile = {
      name: "nosign",
      gitName: "N",
      gitEmail: "n@example.com",
      sshKeyPath: "/.ssh/n",
      sshHost: "github.com-nosign",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    vi.mocked(getProfiles).mockReturnValue([profile]);
    vi.mocked(getProfile).mockReturnValue(profile);
    vi.mocked(getActiveProfileName).mockReturnValue("personal");

    await switchCommand("nosign");

    expect(disableSigning).toHaveBeenCalled();
  });

  it("should switch gh auth when profile has ghToken", async () => {
    const { switchGhAuth } = await import("../services/gh.js");
    vi.mocked(switchGhAuth).mockResolvedValue(true);
    const profile = {
      name: "gh",
      gitName: "G",
      gitEmail: "g@example.com",
      sshKeyPath: "/.ssh/g",
      sshHost: "github.com-gh",
      ghToken: "token",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    vi.mocked(getProfiles).mockReturnValue([profile]);
    vi.mocked(getProfile).mockReturnValue(profile);
    vi.mocked(getActiveProfileName).mockReturnValue("personal");

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await switchCommand("gh");

    expect(switchGhAuth).toHaveBeenCalledWith("token");
    logSpy.mockRestore();
  });

  it("should prompt when no profile given with both active and non-active profiles", async () => {
    const personal = {
      name: "personal",
      gitName: "P",
      gitEmail: "p@example.com",
      sshKeyPath: "/.ssh/p",
      sshHost: "github.com-personal",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    const work = {
      name: "work",
      gitName: "W",
      gitEmail: "w@example.com",
      sshKeyPath: "/.ssh/w",
      sshHost: "github.com-work",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    vi.mocked(getProfiles).mockReturnValue([personal, work]);
    vi.mocked(getProfile).mockReturnValue(work);
    vi.mocked(getActiveProfileName).mockReturnValue("personal");
    const inquirer = await import("inquirer");
    vi.mocked(inquirer.default.prompt).mockResolvedValue({ profile: "work" });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await switchCommand();

    expect(inquirer.default.prompt).toHaveBeenCalled();
    expect(setGitUser).toHaveBeenCalledWith("W", "w@example.com");
    logSpy.mockRestore();
  });

  it("should not show SSH clone hint when profile has no sshHost", async () => {
    const profile = {
      name: "nossh",
      gitName: "N",
      gitEmail: "n@example.com",
      sshKeyPath: "",
      sshHost: "",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    vi.mocked(getProfiles).mockReturnValue([profile]);
    vi.mocked(getProfile).mockReturnValue(profile);
    vi.mocked(getActiveProfileName).mockReturnValue("personal");

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await switchCommand("nossh");

    expect(setGitUser).toHaveBeenCalledWith("N", "n@example.com");
    expect(logSpy.mock.calls.every((c) => !String(c).includes("git clone git@"))).toBe(true);
    logSpy.mockRestore();
  });

  it("should show dim when gh not installed but profile has token", async () => {
    const { isGhInstalled } = await import("../services/gh.js");
    vi.mocked(isGhInstalled).mockResolvedValue(false);
    const profile = {
      name: "gh",
      gitName: "G",
      gitEmail: "g@example.com",
      sshKeyPath: "/.ssh/g",
      sshHost: "github.com-gh",
      ghToken: "token",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    vi.mocked(getProfiles).mockReturnValue([profile]);
    vi.mocked(getProfile).mockReturnValue(profile);
    vi.mocked(getActiveProfileName).mockReturnValue("personal");
    const log = (await import("../utils/logger.js")).log;

    await switchCommand("gh");

    expect(log.dim).toHaveBeenCalledWith(expect.stringContaining("not installed"));
  });

  it("should handle setGitUser failure", async () => {
    vi.mocked(setGitUser).mockRejectedValue(new Error("git config failed"));
    const profile = {
      name: "fail",
      gitName: "F",
      gitEmail: "f@example.com",
      sshKeyPath: "/.ssh/f",
      sshHost: "github.com-fail",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    vi.mocked(getProfiles).mockReturnValue([profile]);
    vi.mocked(getProfile).mockReturnValue(profile);
    vi.mocked(getActiveProfileName).mockReturnValue("personal");
    const log = (await import("../utils/logger.js")).log;

    await switchCommand("fail");

    expect(log.error).toHaveBeenCalledWith("git config failed");
  });

  it("should handle switchGhAuth failure (returns false)", async () => {
    const { switchGhAuth, isGhInstalled } = await import("../services/gh.js");
    vi.mocked(isGhInstalled).mockResolvedValue(true);
    vi.mocked(switchGhAuth).mockResolvedValue(false);
    const profile = {
      name: "gh",
      gitName: "G",
      gitEmail: "g@example.com",
      sshKeyPath: "/.ssh/g",
      sshHost: "github.com-gh",
      ghToken: "token",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    vi.mocked(getProfiles).mockReturnValue([profile]);
    vi.mocked(getProfile).mockReturnValue(profile);
    vi.mocked(getActiveProfileName).mockReturnValue("personal");

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await switchCommand("gh");

    expect(switchGhAuth).toHaveBeenCalledWith("token");
    logSpy.mockRestore();
  });

  it("should handle setSigningConfig failure", async () => {
    const { setSigningConfig } = await import("../services/git.js");
    vi.mocked(setSigningConfig).mockRejectedValue(new Error("signing failed"));
    const profile = {
      name: "sigfail",
      gitName: "S",
      gitEmail: "s@example.com",
      sshKeyPath: "/.ssh/s",
      sshHost: "github.com-sigfail",
      signingKey: "/.ssh/key",
      signingFormat: "ssh" as const,
      signCommits: true,
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    vi.mocked(getProfiles).mockReturnValue([profile]);
    vi.mocked(getProfile).mockReturnValue(profile);
    vi.mocked(getActiveProfileName).mockReturnValue("personal");
    const logMod = await import("../utils/logger.js");

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await switchCommand("sigfail");

    expect(logMod.log.error).toHaveBeenCalledWith("signing failed");
    logSpy.mockRestore();
  });

  it("should handle switchGhAuth throwing exception", async () => {
    const { switchGhAuth, isGhInstalled } = await import("../services/gh.js");
    vi.mocked(isGhInstalled).mockResolvedValue(true);
    vi.mocked(switchGhAuth).mockRejectedValue(new Error("gh auth failed"));
    const profile = {
      name: "ghex",
      gitName: "G",
      gitEmail: "g@example.com",
      sshKeyPath: "/.ssh/g",
      sshHost: "github.com-ghex",
      ghToken: "token",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    vi.mocked(getProfiles).mockReturnValue([profile]);
    vi.mocked(getProfile).mockReturnValue(profile);
    vi.mocked(getActiveProfileName).mockReturnValue("personal");
    const logMod = await import("../utils/logger.js");

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await switchCommand("ghex");

    expect(logMod.log.error).toHaveBeenCalledWith("gh auth failed");
    logSpy.mockRestore();
  });
});
