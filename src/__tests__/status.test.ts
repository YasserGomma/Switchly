import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../services/store.js", () => ({
  getActiveProfile: vi.fn(),
  getProfiles: vi.fn(),
  getConfigPath: vi.fn(() => "/mock/config"),
}));

vi.mock("../services/git.js", () => ({
  getCurrentGitUser: vi.fn(),
  getSigningConfig: vi.fn(),
}));

vi.mock("../services/gh.js", () => ({
  isGhInstalled: vi.fn(),
  getGhAuthStatus: vi.fn(),
}));

vi.mock("../services/ssh.js", () => ({
  testSSHConnection: vi.fn(),
}));

vi.mock("../utils/logger.js", () => ({
  log: { title: vi.fn() },
}));

vi.mock("chalk", () => ({
  default: {
    green: (s: string) => s,
    dim: (s: string) => s,
    cyan: (s: string) => s,
    yellow: (s: string) => s,
    red: (s: string) => s,
    bold: (s: string) => s,
  },
}));

vi.mock("ora", () => ({
  default: () => ({
    start: () => ({ succeed: vi.fn(), fail: vi.fn() }),
  }),
}));

import { getActiveProfile, getProfiles } from "../services/store.js";
import { getCurrentGitUser, getSigningConfig } from "../services/git.js";
import { isGhInstalled, getGhAuthStatus } from "../services/gh.js";
import { statusCommand } from "../commands/status.js";

describe("Status Command", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getProfiles).mockReturnValue([]);
    vi.mocked(getCurrentGitUser).mockResolvedValue({ name: "User", email: "user@example.com" });
    vi.mocked(getSigningConfig).mockResolvedValue({
      signingKey: null,
      signingFormat: null,
      signCommits: false,
    });
    vi.mocked(isGhInstalled).mockResolvedValue(false);
  });

  it("should show status with no active profile", async () => {
    vi.mocked(getActiveProfile).mockReturnValue(null);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await statusCommand();

    expect(logSpy).toHaveBeenCalled();
    logSpy.mockRestore();
  });

  it("should show status with active profile", async () => {
    vi.mocked(getActiveProfile).mockReturnValue({
      name: "personal",
      gitName: "User",
      gitEmail: "user@example.com",
      sshKeyPath: "/.ssh/p",
      sshHost: "github.com-personal",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    vi.mocked(getProfiles).mockReturnValue([
      { name: "personal", gitName: "P", gitEmail: "p@e.com", sshKeyPath: "", sshHost: "", createdAt: "2026-01-01T00:00:00.000Z" },
    ]);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await statusCommand();

    expect(logSpy.mock.calls.some((c) => String(c).includes("personal"))).toBe(true);
    logSpy.mockRestore();
  });

  it("should show signing and SSH host when set", async () => {
    vi.mocked(getActiveProfile).mockReturnValue({
      name: "work",
      gitName: "Work",
      gitEmail: "work@example.com",
      sshKeyPath: "/.ssh/w",
      sshHost: "github.com-work",
      signingKey: "/.ssh/key",
      signingFormat: "ssh",
      signCommits: true,
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    vi.mocked(getSigningConfig).mockResolvedValue({
      signingKey: "/.ssh/key",
      signingFormat: "ssh",
      signCommits: true,
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await statusCommand();

    expect(logSpy).toHaveBeenCalled();
    logSpy.mockRestore();
  });

  it("should show gh auth when installed", async () => {
    vi.mocked(getActiveProfile).mockReturnValue(null);
    vi.mocked(isGhInstalled).mockResolvedValue(true);
    vi.mocked(getGhAuthStatus).mockResolvedValue({ authenticated: true, user: "octocat" });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await statusCommand();

    expect(logSpy).toHaveBeenCalled();
    logSpy.mockRestore();
  });

  it("should run SSH test when verbose and profile has sshHost", async () => {
    const { testSSHConnection } = await import("../services/ssh.js");
    vi.mocked(getActiveProfile).mockReturnValue({
      name: "p",
      gitName: "P",
      gitEmail: "p@e.com",
      sshKeyPath: "/.ssh/p",
      sshHost: "github.com-p",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    vi.mocked(testSSHConnection).mockResolvedValue(true);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await statusCommand({ verbose: true });

    expect(testSSHConnection).toHaveBeenCalledWith("github.com-p");
    logSpy.mockRestore();
  });

  it("should show git config mismatch when name/email differ", async () => {
    vi.mocked(getActiveProfile).mockReturnValue({
      name: "personal",
      gitName: "User",
      gitEmail: "user@example.com",
      sshKeyPath: "/.ssh/p",
      sshHost: "github.com-personal",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    vi.mocked(getCurrentGitUser).mockResolvedValue({ name: "Other", email: "other@example.com" });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await statusCommand();

    expect(logSpy.mock.calls.some((c) => String(c).includes("doesn't match"))).toBe(true);
    logSpy.mockRestore();
  });

  it("should show gh not authenticated", async () => {
    vi.mocked(getActiveProfile).mockReturnValue(null);
    vi.mocked(isGhInstalled).mockResolvedValue(true);
    vi.mocked(getGhAuthStatus).mockResolvedValue({ authenticated: false, user: null });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await statusCommand();

    expect(logSpy).toHaveBeenCalled();
    logSpy.mockRestore();
  });

  it("should show config path when verbose", async () => {
    vi.mocked(getActiveProfile).mockReturnValue(null);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await statusCommand({ verbose: true });

    expect(logSpy.mock.calls.some((c) => String(c).includes("Config file"))).toBe(true);
    logSpy.mockRestore();
  });

  it("should show SSH failure when verbose and test fails", async () => {
    const { testSSHConnection } = await import("../services/ssh.js");
    vi.mocked(getActiveProfile).mockReturnValue({
      name: "p",
      gitName: "P",
      gitEmail: "p@e.com",
      sshKeyPath: "/.ssh/p",
      sshHost: "github.com-p",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    vi.mocked(testSSHConnection).mockResolvedValue(false);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await statusCommand({ verbose: true });

    expect(logSpy.mock.calls.some((c) => String(c).includes("public key"))).toBe(true);
    logSpy.mockRestore();
  });

  it("should show active profile without sshHost", async () => {
    vi.mocked(getActiveProfile).mockReturnValue({
      name: "nossh",
      gitName: "NoSSH",
      gitEmail: "nossh@example.com",
      sshKeyPath: "",
      sshHost: "",
      createdAt: "2026-01-01T00:00:00.000Z",
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await statusCommand();

    expect(logSpy.mock.calls.some((c) => String(c).includes("nossh"))).toBe(true);
    // SSH Host line should not appear
    expect(logSpy.mock.calls.some((c) => String(c).includes("SSH Host:"))).toBe(false);
    logSpy.mockRestore();
  });

  it("should show null git user values", async () => {
    vi.mocked(getActiveProfile).mockReturnValue(null);
    vi.mocked(getCurrentGitUser).mockResolvedValue({ name: null, email: null });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await statusCommand();

    expect(logSpy.mock.calls.some((c) => String(c).includes("(not set)"))).toBe(true);
    logSpy.mockRestore();
  });

  it("should show signing key details when enabled", async () => {
    vi.mocked(getActiveProfile).mockReturnValue(null);
    vi.mocked(getSigningConfig).mockResolvedValue({
      signingKey: "/home/.ssh/signing_key",
      signingFormat: "ssh",
      signCommits: true,
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await statusCommand();

    expect(logSpy.mock.calls.some((c) => String(c).includes("Enabled"))).toBe(true);
    expect(logSpy.mock.calls.some((c) => String(c).includes("signing_key"))).toBe(true);
    logSpy.mockRestore();
  });

  it("should show signing with null key and format fallback", async () => {
    vi.mocked(getActiveProfile).mockReturnValue(null);
    vi.mocked(getSigningConfig).mockResolvedValue({
      signingKey: null,
      signingFormat: null,
      signCommits: true,
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await statusCommand();

    expect(logSpy.mock.calls.some((c) => String(c).includes("gpg"))).toBe(true);
    expect(logSpy.mock.calls.some((c) => String(c).includes("(not set)"))).toBe(true);
    logSpy.mockRestore();
  });
});
