import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock fs/promises
vi.mock("fs/promises", () => ({
  writeFile: vi.fn(),
  readFile: vi.fn(),
}));

// Mock store
const mockProfiles: any[] = [];
const mockProfileNames = new Set<string>();

vi.mock("../services/store.js", () => ({
  getProfiles: vi.fn(() => [...mockProfiles]),
  addProfile: vi.fn((p: any) => {
    mockProfiles.push(p);
    mockProfileNames.add(p.name);
  }),
  profileExists: vi.fn((name: string) => mockProfileNames.has(name)),
  removeProfile: vi.fn((name: string) => {
    const idx = mockProfiles.findIndex((p: any) => p.name === name);
    if (idx !== -1) {
      mockProfiles.splice(idx, 1);
      mockProfileNames.delete(name);
      return true;
    }
    return false;
  }),
}));

// Mock inquirer
vi.mock("inquirer", () => ({
  default: { prompt: vi.fn() },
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

vi.mock("chalk", () => ({
  default: {
    dim: (s: string) => s,
    yellow: (s: string) => s,
  },
}));

import { writeFile, readFile } from "fs/promises";
import { exportCommand } from "../commands/export.js";
import { importCommand } from "../commands/import.js";
import { addProfile, removeProfile } from "../services/store.js";
import { log } from "../utils/logger.js";
import inquirer from "inquirer";
import type { Profile, ExportData } from "../types/index.js";

function makeProfile(name: string): Profile {
  return {
    name,
    gitName: `User ${name}`,
    gitEmail: `${name}@example.com`,
    sshKeyPath: `/home/.ssh/switchly_${name}`,
    sshHost: `github.com-${name}`,
    ghToken: "ghp_secret123",
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}

describe("Export Command", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockProfiles.length = 0;
    mockProfileNames.clear();
  });

  it("should export profiles without tokens by default", async () => {
    mockProfiles.push(makeProfile("personal"), makeProfile("work"));
    vi.mocked(writeFile).mockResolvedValue();

    await exportCommand();

    expect(writeFile).toHaveBeenCalledTimes(1);
    const [path, content] = vi.mocked(writeFile).mock.calls[0] as [string, string, string];
    expect(path).toContain("switchly-profiles.json");

    const data: ExportData = JSON.parse(content);
    expect(data.profiles).toHaveLength(2);
    expect(data.version).toBe("1.0.4");
    expect(data.exportedAt).toBeTruthy();
    expect(data.profiles[0].ghToken).toBeUndefined();
    expect(data.profiles[1].ghToken).toBeUndefined();
  });

  it("should include tokens when --include-tokens is set", async () => {
    mockProfiles.push(makeProfile("personal"));
    vi.mocked(writeFile).mockResolvedValue();

    await exportCommand(undefined, { includeTokens: true });

    const content = vi.mocked(writeFile).mock.calls[0][1] as string;
    const data: ExportData = JSON.parse(content);
    expect(data.profiles[0].ghToken).toBe("ghp_secret123");
  });

  it("should use custom file path", async () => {
    mockProfiles.push(makeProfile("test"));
    vi.mocked(writeFile).mockResolvedValue();

    await exportCommand("my-backup.json");

    const path = vi.mocked(writeFile).mock.calls[0][0] as string;
    expect(path).toContain("my-backup.json");
  });

  it("should handle no profiles", async () => {
    await exportCommand();
    expect(writeFile).not.toHaveBeenCalled();
    expect(log.info).toHaveBeenCalledWith("No profiles to export.");
  });

  it("should handle write errors", async () => {
    mockProfiles.push(makeProfile("test"));
    vi.mocked(writeFile).mockRejectedValue(new Error("Permission denied"));

    await exportCommand();

    expect(log.error).toHaveBeenCalledWith(expect.stringContaining("Permission denied"));
  });
});

describe("Import Command", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockProfiles.length = 0;
    mockProfileNames.clear();
  });

  it("should show error when no file path given", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await importCommand();
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining("Usage"));
    logSpy.mockRestore();
  });

  it("should show error for non-existent file", async () => {
    const err: any = new Error("not found");
    err.code = "ENOENT";
    vi.mocked(readFile).mockRejectedValue(err);

    await importCommand("missing.json");
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining("File not found"));
  });

  it("should show error for invalid JSON", async () => {
    vi.mocked(readFile).mockResolvedValue("not json" as any);

    await importCommand("bad.json");
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining("Invalid JSON"));
  });

  it("should show error for generic read error", async () => {
    vi.mocked(readFile).mockRejectedValue(new Error("Permission denied"));

    await importCommand("bad.json");
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining("Failed to read file"));
  });

  it("should show error for missing profiles array", async () => {
    vi.mocked(readFile).mockResolvedValue(JSON.stringify({ version: "1.0.4" }) as any);

    await importCommand("bad.json");
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining("missing profiles"));
  });

  it("should import profiles from valid file", async () => {
    const data: ExportData = {
      version: "1.0.4",
      exportedAt: "2026-01-01T00:00:00Z",
      profiles: [makeProfile("imported")],
    };
    vi.mocked(readFile).mockResolvedValue(JSON.stringify(data) as any);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await importCommand("backup.json");
    logSpy.mockRestore();

    expect(log.success).toHaveBeenCalledWith("Import complete.");
  });

  it("should skip profiles with missing required fields", async () => {
    const data: ExportData = {
      version: "1.0.4",
      exportedAt: "2026-01-01T00:00:00Z",
      profiles: [{ name: "", gitName: "", gitEmail: "" } as any],
    };
    vi.mocked(readFile).mockResolvedValue(JSON.stringify(data) as any);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await importCommand("backup.json");
    logSpy.mockRestore();

    expect(log.warning).toHaveBeenCalledWith(expect.stringContaining("invalid profile"));
  });

  it("should auto-skip existing profiles with --merge", async () => {
    mockProfiles.push(makeProfile("existing"));
    mockProfileNames.add("existing");

    const data: ExportData = {
      version: "1.0.4",
      exportedAt: "2026-01-01T00:00:00Z",
      profiles: [makeProfile("existing"), makeProfile("new-one")],
    };
    vi.mocked(readFile).mockResolvedValue(JSON.stringify(data) as any);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await importCommand("backup.json", { merge: true });
    logSpy.mockRestore();

    expect(log.success).toHaveBeenCalledWith("Import complete.");
  });

  it("should handle empty profiles array", async () => {
    const data: ExportData = {
      version: "1.0.4",
      exportedAt: "2026-01-01T00:00:00Z",
      profiles: [],
    };
    vi.mocked(readFile).mockResolvedValue(JSON.stringify(data) as any);

    await importCommand("empty.json");

    expect(log.info).toHaveBeenCalledWith(expect.stringContaining("No profiles found"));
  });

  it("should auto-overwrite existing profiles with --overwrite", async () => {
    mockProfiles.push(makeProfile("existing"));
    mockProfileNames.add("existing");

    const data: ExportData = {
      version: "1.0.4",
      exportedAt: "2026-01-01T00:00:00Z",
      profiles: [makeProfile("existing")],
    };
    vi.mocked(readFile).mockResolvedValue(JSON.stringify(data) as any);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await importCommand("backup.json", { overwrite: true });
    logSpy.mockRestore();

    expect(removeProfile).toHaveBeenCalledWith("existing");
    expect(log.info).toHaveBeenCalledWith(expect.stringContaining("Overwritten"));
  });

  it("should auto-overwrite existing profile without createdAt", async () => {
    mockProfiles.push(makeProfile("existing"));
    mockProfileNames.add("existing");

    const profileNoDate = makeProfile("existing");
    delete (profileNoDate as any).createdAt;

    const data: ExportData = {
      version: "1.0.4",
      exportedAt: "2026-01-01T00:00:00Z",
      profiles: [profileNoDate],
    };
    vi.mocked(readFile).mockResolvedValue(JSON.stringify(data) as any);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await importCommand("backup.json", { overwrite: true });
    logSpy.mockRestore();

    expect(addProfile).toHaveBeenCalledWith(expect.objectContaining({
      createdAt: expect.any(String),
    }));
  });

  it("should handle interactive skip action", async () => {
    mockProfiles.push(makeProfile("existing"));
    mockProfileNames.add("existing");

    const data: ExportData = {
      version: "1.0.4",
      exportedAt: "2026-01-01T00:00:00Z",
      profiles: [makeProfile("existing")],
    };
    vi.mocked(readFile).mockResolvedValue(JSON.stringify(data) as any);
    vi.mocked(inquirer.prompt).mockResolvedValue({ action: "skip" });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await importCommand("backup.json");
    logSpy.mockRestore();

    expect(log.success).toHaveBeenCalledWith("Import complete.");
  });

  it("should handle interactive overwrite action without createdAt", async () => {
    mockProfiles.push(makeProfile("existing"));
    mockProfileNames.add("existing");

    const profileNoDate = makeProfile("existing");
    delete (profileNoDate as any).createdAt;

    const data: ExportData = {
      version: "1.0.4",
      exportedAt: "2026-01-01T00:00:00Z",
      profiles: [profileNoDate],
    };
    vi.mocked(readFile).mockResolvedValue(JSON.stringify(data) as any);
    vi.mocked(inquirer.prompt).mockResolvedValue({ action: "overwrite" });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await importCommand("backup.json");
    logSpy.mockRestore();

    expect(removeProfile).toHaveBeenCalledWith("existing");
    expect(addProfile).toHaveBeenCalledWith(expect.objectContaining({
      createdAt: expect.any(String),
    }));
  });

  it("should handle interactive overwrite action", async () => {
    mockProfiles.push(makeProfile("existing"));
    mockProfileNames.add("existing");

    const data: ExportData = {
      version: "1.0.4",
      exportedAt: "2026-01-01T00:00:00Z",
      profiles: [makeProfile("existing")],
    };
    vi.mocked(readFile).mockResolvedValue(JSON.stringify(data) as any);
    vi.mocked(inquirer.prompt).mockResolvedValue({ action: "overwrite" });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await importCommand("backup.json");
    logSpy.mockRestore();

    expect(removeProfile).toHaveBeenCalledWith("existing");
  });

  it("should handle interactive rename action", async () => {
    mockProfiles.push(makeProfile("existing"));
    mockProfileNames.add("existing");

    const data: ExportData = {
      version: "1.0.4",
      exportedAt: "2026-01-01T00:00:00Z",
      profiles: [makeProfile("existing")],
    };
    vi.mocked(readFile).mockResolvedValue(JSON.stringify(data) as any);
    vi.mocked(inquirer.prompt)
      .mockResolvedValueOnce({ action: "rename" })
      .mockResolvedValueOnce({ newName: "renamed" });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await importCommand("backup.json");
    logSpy.mockRestore();

    expect(addProfile).toHaveBeenCalledWith(expect.objectContaining({
      name: "renamed",
      sshHost: "github.com-renamed",
    }));
  });

  it("should handle interactive rename with profile missing createdAt", async () => {
    mockProfiles.push(makeProfile("existing"));
    mockProfileNames.add("existing");

    const profileNoDate = makeProfile("existing");
    delete (profileNoDate as any).createdAt;

    const data: ExportData = {
      version: "1.0.4",
      exportedAt: "2026-01-01T00:00:00Z",
      profiles: [profileNoDate],
    };
    vi.mocked(readFile).mockResolvedValue(JSON.stringify(data) as any);
    vi.mocked(inquirer.prompt)
      .mockResolvedValueOnce({ action: "rename" })
      .mockResolvedValueOnce({ newName: "renamed" });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await importCommand("backup.json");
    logSpy.mockRestore();

    expect(addProfile).toHaveBeenCalledWith(expect.objectContaining({
      name: "renamed",
      createdAt: expect.any(String),
    }));
  });

  it("should validate rename input during interactive rename", async () => {
    mockProfiles.push(makeProfile("existing"));
    mockProfileNames.add("existing");

    const data: ExportData = {
      version: "1.0.4",
      exportedAt: "2026-01-01T00:00:00Z",
      profiles: [makeProfile("existing")],
    };
    vi.mocked(readFile).mockResolvedValue(JSON.stringify(data) as any);

    let capturedRenameQuestions: any[] = [];
    vi.mocked(inquirer.prompt)
      .mockResolvedValueOnce({ action: "rename" })
      .mockImplementationOnce(async (questions: any) => {
        capturedRenameQuestions = questions;
        return { newName: "renamed" };
      });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await importCommand("backup.json");
    logSpy.mockRestore();

    const nameQ = capturedRenameQuestions.find((q: any) => q.name === "newName");
    expect(nameQ).toBeDefined();
    expect(nameQ.validate("")).toBe("Name is required");
    expect(nameQ.validate("bad name!")).toContain("Letters, numbers");
    expect(nameQ.validate("existing")).toContain("already exists");
    expect(nameQ.validate("valid-name")).toBe(true);
  });

  it("should import file without version or exportedAt metadata", async () => {
    const data = {
      profiles: [makeProfile("simple")],
    };
    vi.mocked(readFile).mockResolvedValue(JSON.stringify(data) as any);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await importCommand("backup.json");
    logSpy.mockRestore();

    expect(log.success).toHaveBeenCalledWith("Import complete.");
  });

  it("should handle profile without createdAt field", async () => {
    const profileWithoutCreatedAt = makeProfile("no-date");
    delete (profileWithoutCreatedAt as any).createdAt;

    const data: ExportData = {
      version: "1.0.4",
      exportedAt: "2026-01-01T00:00:00Z",
      profiles: [profileWithoutCreatedAt],
    };
    vi.mocked(readFile).mockResolvedValue(JSON.stringify(data) as any);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await importCommand("backup.json");
    logSpy.mockRestore();

    expect(addProfile).toHaveBeenCalledWith(expect.objectContaining({
      name: "no-date",
      createdAt: expect.any(String),
    }));
  });

  it("should show SSH keys note when profiles are imported", async () => {
    const data: ExportData = {
      version: "1.0.4",
      exportedAt: "2026-01-01T00:00:00Z",
      profiles: [makeProfile("new-profile")],
    };
    vi.mocked(readFile).mockResolvedValue(JSON.stringify(data) as any);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await importCommand("backup.json");

    expect(logSpy.mock.calls.some((c) => String(c).includes("SSH keys are not imported"))).toBe(true);
    logSpy.mockRestore();
  });
});
