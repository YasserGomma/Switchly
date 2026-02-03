import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../services/git.js", () => ({
  listSSHKeys: vi.fn(),
}));

vi.mock("../utils/logger.js", () => ({
  log: { title: vi.fn(), info: vi.fn() },
}));

vi.mock("chalk", () => ({
  default: {
    dim: (s: string) => s,
    green: (s: string) => s,
    white: (s: string) => s,
  },
}));

vi.mock("fs/promises", () => ({
  readFile: vi.fn(),
}));

import { listSSHKeys } from "../services/git.js";
import { readFile } from "fs/promises";
import { keysCommand } from "../commands/keys.js";

describe("Keys Command", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should show message when no keys", async () => {
    vi.mocked(listSSHKeys).mockResolvedValue([]);

    await keysCommand();

    expect(listSSHKeys).toHaveBeenCalled();
  });

  it("should list keys with type and comment", async () => {
    vi.mocked(listSSHKeys).mockResolvedValue(["/home/.ssh/id_ed25519.pub", "/home/.ssh/switchly_personal.pub"]);
    vi.mocked(readFile).mockResolvedValue("ssh-ed25519 AAAAC3... user@example.com");

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await keysCommand();

    expect(readFile).toHaveBeenCalled();
    expect(logSpy.mock.calls.some((c) => String(c).includes("switchly_"))).toBe(true);
    logSpy.mockRestore();
  });

  it("should handle readFile error for a key", async () => {
    vi.mocked(listSSHKeys).mockResolvedValue(["/home/.ssh/missing.pub"]);
    vi.mocked(readFile).mockRejectedValue(new Error("ENOENT"));

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await keysCommand();

    expect(logSpy).toHaveBeenCalled();
    logSpy.mockRestore();
  });

  it("should show key without comment", async () => {
    vi.mocked(listSSHKeys).mockResolvedValue(["/home/.ssh/id_rsa.pub"]);
    vi.mocked(readFile).mockResolvedValue("ssh-rsa AAAAB3...");

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await keysCommand();

    // Should show type but no comment line
    expect(logSpy.mock.calls.some((c) => String(c).includes("ssh-rsa"))).toBe(true);
    logSpy.mockRestore();
  });

  it("should show non-switchly key with dim indicator", async () => {
    vi.mocked(listSSHKeys).mockResolvedValue(["/home/.ssh/id_ed25519.pub"]);
    vi.mocked(readFile).mockResolvedValue("ssh-ed25519 AAAAC3... user@host");

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await keysCommand();

    expect(logSpy.mock.calls.some((c) => String(c).includes("id_ed25519.pub"))).toBe(true);
    logSpy.mockRestore();
  });

  it("should handle key path where split pop returns empty string", async () => {
    vi.mocked(listSSHKeys).mockResolvedValue(["/home/.ssh/"]);
    vi.mocked(readFile).mockResolvedValue("ssh-ed25519 AAAAC3... user@host");

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await keysCommand();

    // Should fall back to full path as keyName
    expect(logSpy.mock.calls.some((c) => String(c).includes("/home/.ssh/"))).toBe(true);
    logSpy.mockRestore();
  });

  it("should handle key file with empty content", async () => {
    vi.mocked(listSSHKeys).mockResolvedValue(["/home/.ssh/empty.pub"]);
    vi.mocked(readFile).mockResolvedValue("");

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await keysCommand();

    expect(logSpy).toHaveBeenCalled();
    logSpy.mockRestore();
  });
});
