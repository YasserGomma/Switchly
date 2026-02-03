import { describe, it, expect, vi, beforeEach } from "vitest";

const mockRemoveBinding = vi.fn();
vi.mock("../services/store.js", () => ({
  getProfiles: vi.fn(),
  profileExists: vi.fn(),
  getBindings: vi.fn(),
  setBinding: vi.fn(),
  removeBinding: (...args: unknown[]) => mockRemoveBinding(...args),
}));

vi.mock("../services/git.js", () => ({
  isGitRepo: vi.fn(),
}));

vi.mock("../utils/logger.js", () => ({
  log: { error: vi.fn(), warning: vi.fn(), success: vi.fn(), title: vi.fn(), dim: vi.fn(), info: vi.fn() },
}));

vi.mock("chalk", () => ({
  default: { dim: (s: string) => s, green: (s: string) => s, white: (s: string) => s, red: (s: string) => s },
}));
vi.mock("inquirer", () => ({
  default: { prompt: vi.fn().mockResolvedValue({ profile: "personal", proceed: true }) },
}));

import { getProfiles, profileExists, setBinding, getBindings } from "../services/store.js";
import { isGitRepo } from "../services/git.js";
import { bindCommand } from "../commands/bind.js";

describe("Bind Command", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should error when profile not found", async () => {
    vi.mocked(profileExists).mockReturnValue(false);

    await bindCommand("missing");

    expect(profileExists).toHaveBeenCalledWith("missing");
  });

  it("should set binding when profile exists and in repo", async () => {
    vi.mocked(profileExists).mockReturnValue(true);
    vi.mocked(isGitRepo).mockResolvedValue(true);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await bindCommand("personal");

    expect(setBinding).toHaveBeenCalled();
    logSpy.mockRestore();
  });

  it("should not bind when not in repo and user declines", async () => {
    vi.mocked(profileExists).mockReturnValue(true);
    vi.mocked(isGitRepo).mockResolvedValue(false);
    const inquirer = await import("inquirer");
    vi.mocked(inquirer.default.prompt).mockResolvedValue({ proceed: false });

    await bindCommand("personal");

    expect(setBinding).not.toHaveBeenCalled();
  });

  it("bind remove should show success when binding removed", async () => {
    vi.mocked(getBindings).mockReturnValue({ [process.cwd()]: "personal" });
    mockRemoveBinding.mockReturnValue(true);

    await bindCommand("remove");

    expect(mockRemoveBinding).toHaveBeenCalledWith(process.cwd());
  });

  it("bind remove should show info when no binding", async () => {
    mockRemoveBinding.mockReturnValue(false);
    const log = (await import("../utils/logger.js")).log;

    await bindCommand("remove");

    expect(log.info).toHaveBeenCalledWith("No binding found for current directory.");
  });

  it("bind list should show message when no bindings", async () => {
    vi.mocked(getBindings).mockReturnValue({});
    const log = (await import("../utils/logger.js")).log;

    await bindCommand("list");

    expect(log.info).toHaveBeenCalledWith("No directory bindings configured.");
  });

  it("bind list should show bindings", async () => {
    vi.mocked(getBindings).mockReturnValue({
      "/path/a": "personal",
      "/path/b": "work",
    });
    vi.mocked(profileExists).mockImplementation((n) => ["personal", "work"].includes(n));

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await bindCommand("list");

    expect(logSpy.mock.calls.some((c) => String(c).includes("personal"))).toBe(true);
    logSpy.mockRestore();
  });

  it("bind with no arg should error when no profiles", async () => {
    vi.mocked(getProfiles).mockReturnValue([]);
    const log = (await import("../utils/logger.js")).log;

    await bindCommand();

    expect(log.error).toHaveBeenCalledWith("No profiles configured. Run `switchly add` first.");
  });

  it("bind with no arg should prompt and bind", async () => {
    vi.mocked(getProfiles).mockReturnValue([
      { name: "personal", gitName: "P", gitEmail: "p@e.com", sshKeyPath: "", sshHost: "", createdAt: "" },
    ]);
    vi.mocked(profileExists).mockReturnValue(true);
    vi.mocked(isGitRepo).mockResolvedValue(true);
    const inquirer = await import("inquirer");
    vi.mocked(inquirer.default.prompt).mockResolvedValue({ profile: "personal" });

    await bindCommand();

    expect(setBinding).toHaveBeenCalled();
  });

  it("should bind when not in repo and user proceeds", async () => {
    vi.mocked(profileExists).mockReturnValue(true);
    vi.mocked(isGitRepo).mockResolvedValue(false);
    const inquirer = await import("inquirer");
    vi.mocked(inquirer.default.prompt).mockResolvedValue({ proceed: true });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await bindCommand("personal");

    expect(setBinding).toHaveBeenCalled();
    logSpy.mockRestore();
  });

  it("bind ls alias should work", async () => {
    vi.mocked(getBindings).mockReturnValue({});
    const logMod = await import("../utils/logger.js");

    await bindCommand("ls");

    expect(logMod.log.info).toHaveBeenCalledWith("No directory bindings configured.");
  });

  it("bind list should show missing profile indicator", async () => {
    vi.mocked(getBindings).mockReturnValue({
      "/path/a": "missing-profile",
    });
    vi.mocked(profileExists).mockReturnValue(false);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await bindCommand("list");

    expect(logSpy.mock.calls.some((c) => String(c).includes("missing"))).toBe(true);
    logSpy.mockRestore();
  });
});
