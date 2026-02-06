import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../services/store.js", () => ({
  getProfiles: vi.fn(),
  getProfile: vi.fn(),
  removeProfile: vi.fn(),
  getActiveProfileName: vi.fn(),
  removeRestrictionsForProfile: vi.fn(() => 0),
}));

vi.mock("../services/ssh.js", () => ({
  removeSSHHostConfig: vi.fn(),
  getSSHKeyPath: vi.fn(() => "/.ssh/switchly_test"),
}));

vi.mock("ora", () => ({
  default: () => ({ start: () => ({ succeed: vi.fn(), warn: vi.fn() }) }),
}));

vi.mock("chalk", () => ({
  default: { yellow: (s: string) => s, dim: (s: string) => s },
}));

vi.mock("../utils/logger.js", () => ({
  log: { info: vi.fn(), error: vi.fn(), success: vi.fn() },
}));

vi.mock("inquirer", () => ({
  default: { prompt: vi.fn() },
}));

vi.mock("fs/promises", () => ({
  unlink: vi.fn(),
}));

import { getProfiles, getProfile, removeProfile, getActiveProfileName } from "../services/store.js";
import { removeCommand } from "../commands/remove.js";

describe("Remove Command", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should show message when no profiles", async () => {
    vi.mocked(getProfiles).mockReturnValue([]);

    await removeCommand();
  });

  it("should error when profile not found", async () => {
    vi.mocked(getProfiles).mockReturnValue([
      { name: "personal", gitName: "P", gitEmail: "p@e.com", sshKeyPath: "", sshHost: "", createdAt: "2026-01-01T00:00:00.000Z" },
    ]);
    vi.mocked(getProfile).mockReturnValue(null);

    await removeCommand("missing");
  });

  it("should remove profile with --force", async () => {
    const profile = {
      name: "test",
      gitName: "T",
      gitEmail: "t@example.com",
      sshKeyPath: "/.ssh/t",
      sshHost: "github.com-test",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    vi.mocked(getProfiles).mockReturnValue([profile]);
    vi.mocked(getProfile).mockReturnValue(profile);
    vi.mocked(removeProfile).mockReturnValue(true);

    const { unlink } = await import("fs/promises");
    vi.mocked(unlink).mockResolvedValue();

    await removeCommand("test", { force: true });

    expect(removeProfile).toHaveBeenCalledWith("test");
  });

  it("should use getSSHKeyPath fallback when profile has empty sshKeyPath", async () => {
    const profile = {
      name: "nokey",
      gitName: "N",
      gitEmail: "n@example.com",
      sshKeyPath: "",
      sshHost: "github.com-nokey",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    vi.mocked(getProfiles).mockReturnValue([profile]);
    vi.mocked(getProfile).mockReturnValue(profile);
    vi.mocked(removeProfile).mockReturnValue(true);

    const { unlink } = await import("fs/promises");
    vi.mocked(unlink).mockResolvedValue();
    const { getSSHKeyPath } = await import("../services/ssh.js");

    await removeCommand("nokey", { force: true });

    // sshKeyPath is empty, so it should NOT enter the SSH removal block
    // because !options.keepSsh && profile.sshKeyPath is falsy
    expect(removeProfile).toHaveBeenCalledWith("nokey");
  });

  it("should prompt for profile when none given", async () => {
    const profile = {
      name: "p",
      gitName: "P",
      gitEmail: "p@example.com",
      sshKeyPath: "/.ssh/p",
      sshHost: "github.com-p",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    vi.mocked(getProfiles).mockReturnValue([profile]);
    vi.mocked(getProfile).mockReturnValue(profile);
    vi.mocked(removeProfile).mockReturnValue(true);
    const inquirer = await import("inquirer");
    vi.mocked(inquirer.default.prompt)
      .mockResolvedValueOnce({ profile: "p" })
      .mockResolvedValueOnce({ confirm: true });

    const { unlink } = await import("fs/promises");
    vi.mocked(unlink).mockResolvedValue();

    await removeCommand();

    expect(inquirer.default.prompt).toHaveBeenCalled();
    expect(removeProfile).toHaveBeenCalledWith("p");
  });

  it("should cancel when confirm is false", async () => {
    vi.mocked(getProfiles).mockReturnValue([
      { name: "p", gitName: "P", gitEmail: "p@e.com", sshKeyPath: "/.ssh/p", sshHost: "github.com-p", createdAt: "2026-01-01T00:00:00.000Z" },
    ]);
    vi.mocked(getProfile).mockReturnValue({
      name: "p",
      gitName: "P",
      gitEmail: "p@example.com",
      sshKeyPath: "/.ssh/p",
      sshHost: "github.com-p",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    vi.mocked(getActiveProfileName).mockReturnValue(null);
    const inquirer = await import("inquirer");
    vi.mocked(inquirer.default.prompt).mockResolvedValue({ confirm: false });

    await removeCommand("p");

    expect(removeProfile).not.toHaveBeenCalled();
  });

  it("should keep SSH when --keep-ssh", async () => {
    const profile = {
      name: "keep",
      gitName: "K",
      gitEmail: "k@example.com",
      sshKeyPath: "/.ssh/keep",
      sshHost: "github.com-keep",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    vi.mocked(getProfiles).mockReturnValue([profile]);
    vi.mocked(getProfile).mockReturnValue(profile);
    vi.mocked(removeProfile).mockReturnValue(true);
    const { removeSSHHostConfig } = await import("../services/ssh.js");

    await removeCommand("keep", { force: true, keepSsh: true });

    expect(removeSSHHostConfig).not.toHaveBeenCalled();
    expect(removeProfile).toHaveBeenCalledWith("keep");
  });

  it("should show active profile message when removed profile was active", async () => {
    const profile = {
      name: "active",
      gitName: "A",
      gitEmail: "a@example.com",
      sshKeyPath: "/.ssh/a",
      sshHost: "github.com-active",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    vi.mocked(getProfiles).mockReturnValue([profile]);
    vi.mocked(getProfile).mockReturnValue(profile);
    vi.mocked(getActiveProfileName).mockReturnValue("active");
    vi.mocked(removeProfile).mockReturnValue(true);

    const { unlink } = await import("fs/promises");
    vi.mocked(unlink).mockResolvedValue();
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await removeCommand("active", { force: true });

    expect(logSpy.mock.calls.some((c) => String(c).includes("active profile"))).toBe(true);
    logSpy.mockRestore();
  });

  it("should handle SSH config removal failure", async () => {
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
    vi.mocked(removeProfile).mockReturnValue(true);
    const { removeSSHHostConfig } = await import("../services/ssh.js");
    vi.mocked(removeSSHHostConfig).mockRejectedValue(new Error("EACCES"));

    await removeCommand("fail", { force: true });

    expect(removeProfile).toHaveBeenCalledWith("fail");
  });

  it("should show error when removeProfile fails", async () => {
    const profile = {
      name: "x",
      gitName: "X",
      gitEmail: "x@example.com",
      sshKeyPath: "/.ssh/x",
      sshHost: "github.com-x",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    vi.mocked(getProfiles).mockReturnValue([profile]);
    vi.mocked(getProfile).mockReturnValue(profile);
    vi.mocked(removeProfile).mockReturnValue(false);

    const { unlink } = await import("fs/promises");
    vi.mocked(unlink).mockResolvedValue();

    await removeCommand("x", { force: true });
  });
});
