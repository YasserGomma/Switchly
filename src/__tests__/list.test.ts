import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../services/store.js", () => ({
  getProfiles: vi.fn(),
  getActiveProfileName: vi.fn(),
}));

vi.mock("../utils/logger.js", () => ({
  log: { info: vi.fn(), title: vi.fn() },
}));

vi.mock("chalk", () => ({
  default: {
    dim: (s: string) => s,
    green: (s: string) => s,
    white: (s: string) => s,
    bold: { green: (s: string) => s },
    yellow: (s: string) => s,
  },
}));

import { getProfiles, getActiveProfileName } from "../services/store.js";
import { listCommand } from "../commands/list.js";

describe("List Command", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should show message when no profiles", async () => {
    vi.mocked(getProfiles).mockReturnValue([]);
    vi.mocked(getActiveProfileName).mockReturnValue(null);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await listCommand();

    expect(getProfiles).toHaveBeenCalled();
    expect(logSpy).toHaveBeenCalled();
    logSpy.mockRestore();
  });

  it("should list profiles with active indicator", async () => {
    vi.mocked(getProfiles).mockReturnValue([
      {
        name: "personal",
        gitName: "User",
        gitEmail: "user@example.com",
        sshKeyPath: "/.ssh/p",
        sshHost: "github.com-personal",
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
    vi.mocked(getActiveProfileName).mockReturnValue("personal");

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await listCommand();

    expect(getProfiles).toHaveBeenCalled();
    expect(logSpy.mock.calls.some((c) => String(c).includes("personal"))).toBe(true);
    logSpy.mockRestore();
  });

  it("should show SSH host and signing when set", async () => {
    vi.mocked(getProfiles).mockReturnValue([
      {
        name: "work",
        gitName: "Work",
        gitEmail: "work@example.com",
        sshKeyPath: "/.ssh/w",
        sshHost: "github.com-work",
        ghToken: "token",
        signingKey: "/.ssh/key",
        signingFormat: "ssh",
        signCommits: true,
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
    vi.mocked(getActiveProfileName).mockReturnValue(null);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await listCommand();

    expect(logSpy.mock.calls.some((c) => String(c).includes("github.com-work"))).toBe(true);
    logSpy.mockRestore();
  });

  it("should show profile without sshHost or ghToken or signing", async () => {
    vi.mocked(getProfiles).mockReturnValue([
      {
        name: "minimal",
        gitName: "Min",
        gitEmail: "min@example.com",
        sshKeyPath: "",
        sshHost: "",
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
    vi.mocked(getActiveProfileName).mockReturnValue(null);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await listCommand();

    expect(logSpy.mock.calls.some((c) => String(c).includes("minimal"))).toBe(true);
    // Should not contain SSH or GH lines
    expect(logSpy.mock.calls.some((c) => String(c).includes("SSH:"))).toBe(false);
    expect(logSpy.mock.calls.some((c) => String(c).includes("Token configured"))).toBe(false);
    logSpy.mockRestore();
  });
});
