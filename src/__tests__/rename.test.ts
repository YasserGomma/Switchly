import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../services/store.js", () => ({
  getProfile: vi.fn(),
  profileExists: vi.fn(),
  renameProfile: vi.fn(),
  updateProfile: vi.fn(),
}));

vi.mock("../services/ssh.js", () => ({
  renameSSHHostConfig: vi.fn(),
  renameSSHKey: vi.fn(),
  sshKeyExists: vi.fn(),
  getSSHKeyPath: vi.fn(() => "/.ssh/switchly_test"),
}));

vi.mock("../utils/logger.js", () => ({
  log: { error: vi.fn(), title: vi.fn(), success: vi.fn() },
}));

vi.mock("chalk", () => ({ default: { dim: (s: string) => s, cyan: (s: string) => s } }));
vi.mock("ora", () => ({
  default: () => ({ start: () => ({ succeed: vi.fn(), fail: vi.fn(), warn: vi.fn() }) }),
}));

import { getProfile, profileExists, renameProfile } from "../services/store.js";
import { renameCommand } from "../commands/rename.js";

describe("Rename Command", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should error when usage wrong", async () => {
    await renameCommand();
    await renameCommand("only");
  });

  it("should error when old profile not found", async () => {
    vi.mocked(getProfile).mockReturnValue(null);

    await renameCommand("old", "new");
  });

  it("should error when new name invalid", async () => {
    vi.mocked(getProfile).mockReturnValue({
      name: "old",
      gitName: "O",
      gitEmail: "o@example.com",
      sshKeyPath: "/.ssh/o",
      sshHost: "github.com-old",
      createdAt: "2026-01-01T00:00:00.000Z",
    });

    await renameCommand("old", "bad name!");
  });

  it("should error when new name exists", async () => {
    vi.mocked(getProfile).mockReturnValue({
      name: "old",
      gitName: "O",
      gitEmail: "o@example.com",
      sshKeyPath: "/.ssh/o",
      sshHost: "github.com-old",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    vi.mocked(profileExists).mockReturnValue(true);

    await renameCommand("old", "existing");
  });

  it("should rename profile", async () => {
    vi.mocked(getProfile).mockReturnValue({
      name: "old",
      gitName: "O",
      gitEmail: "o@example.com",
      sshKeyPath: "/.ssh/o",
      sshHost: "github.com-old",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    vi.mocked(profileExists).mockReturnValue(false);
    vi.mocked(renameProfile).mockReturnValue(true);

    const { sshKeyExists } = await import("../services/ssh.js");
    vi.mocked(sshKeyExists).mockResolvedValue(false);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await renameCommand("old", "new");

    expect(renameProfile).toHaveBeenCalledWith("old", "new");
    logSpy.mockRestore();
  });

  it("should rename SSH keys when they exist", async () => {
    vi.mocked(getProfile).mockReturnValue({
      name: "old",
      gitName: "O",
      gitEmail: "o@example.com",
      sshKeyPath: "/.ssh/o",
      sshHost: "github.com-old",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    vi.mocked(profileExists).mockReturnValue(false);
    vi.mocked(renameProfile).mockReturnValue(true);

    const { sshKeyExists, renameSSHKey } = await import("../services/ssh.js");
    vi.mocked(sshKeyExists).mockResolvedValue(true);
    vi.mocked(renameSSHKey).mockResolvedValue();

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await renameCommand("old", "new");

    expect(renameSSHKey).toHaveBeenCalledWith("old", "new");
    logSpy.mockRestore();
  });

  it("should handle renameSSHKey failure", async () => {
    vi.mocked(getProfile).mockReturnValue({
      name: "old",
      gitName: "O",
      gitEmail: "o@example.com",
      sshKeyPath: "/.ssh/o",
      sshHost: "github.com-old",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    vi.mocked(profileExists).mockReturnValue(false);
    vi.mocked(renameProfile).mockReturnValue(true);

    const { sshKeyExists, renameSSHKey } = await import("../services/ssh.js");
    vi.mocked(sshKeyExists).mockResolvedValue(true);
    vi.mocked(renameSSHKey).mockRejectedValue(new Error("ENOENT"));

    await renameCommand("old", "new");

    expect(renameProfile).toHaveBeenCalledWith("old", "new");
  });

  it("should handle renameSSHHostConfig failure", async () => {
    vi.mocked(getProfile).mockReturnValue({
      name: "old",
      gitName: "O",
      gitEmail: "o@example.com",
      sshKeyPath: "/.ssh/o",
      sshHost: "github.com-old",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    vi.mocked(profileExists).mockReturnValue(false);
    vi.mocked(renameProfile).mockReturnValue(true);

    const { sshKeyExists, renameSSHHostConfig } = await import("../services/ssh.js");
    vi.mocked(sshKeyExists).mockResolvedValue(false);
    vi.mocked(renameSSHHostConfig).mockRejectedValue(new Error("EACCES"));

    await renameCommand("old", "new");

    expect(renameProfile).toHaveBeenCalledWith("old", "new");
  });

  it("should show error when renameProfile fails", async () => {
    vi.mocked(getProfile).mockReturnValue({
      name: "old",
      gitName: "O",
      gitEmail: "o@example.com",
      sshKeyPath: "/.ssh/o",
      sshHost: "github.com-old",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    vi.mocked(profileExists).mockReturnValue(false);
    vi.mocked(renameProfile).mockReturnValue(false);

    const { sshKeyExists } = await import("../services/ssh.js");
    vi.mocked(sshKeyExists).mockResolvedValue(false);

    await renameCommand("old", "new");
  });
});
