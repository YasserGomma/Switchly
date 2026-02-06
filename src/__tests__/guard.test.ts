import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";

// Mock fs/promises
vi.mock("fs/promises", () => ({
  readFile: vi.fn(),
  writeFile: vi.fn(),
  access: vi.fn(),
  chmod: vi.fn(),
  mkdir: vi.fn(),
}));

// Mock store
vi.mock("../services/store.js", () => ({
  getActiveProfileName: vi.fn(() => "personal"),
  getBindings: vi.fn(() => ({})),
  profileExists: vi.fn(() => true),
  findRestriction: vi.fn(() => null),
}));

// Mock git service
vi.mock("../services/git.js", () => ({
  isGitRepo: vi.fn(() => Promise.resolve(true)),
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

import { readFile, writeFile, access, chmod } from "fs/promises";
import { guardCommand } from "../commands/guard.js";
import { getActiveProfileName, getBindings, profileExists } from "../services/store.js";
import { isGitRepo } from "../services/git.js";
import { log } from "../utils/logger.js";

// Custom error to capture process.exit calls
class ExitError extends Error {
  code: number;
  constructor(code: number) {
    super(`process.exit(${code})`);
    this.code = code;
  }
}

describe("Guard Command", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isGitRepo).mockResolvedValue(true);
    vi.mocked(getActiveProfileName).mockReturnValue("personal");
    vi.mocked(getBindings).mockReturnValue({});
    vi.mocked(profileExists).mockReturnValue(true);
  });

  // ========================================
  // guard (no subcommand)
  // ========================================
  describe("no subcommand", () => {
    it("should show usage info", async () => {
      await guardCommand();
      expect(log.info).toHaveBeenCalledWith("Usage:");
    });
  });

  // ========================================
  // guard install
  // ========================================
  describe("guard install", () => {
    it("should error when not in a git repo", async () => {
      vi.mocked(isGitRepo).mockResolvedValue(false);
      await guardCommand("install");
      expect(log.error).toHaveBeenCalledWith(expect.stringContaining("Not a Git repository"));
    });

    it("should create new hook file when none exists", async () => {
      vi.mocked(readFile).mockRejectedValue(new Error("ENOENT"));
      vi.mocked(writeFile).mockResolvedValue();
      vi.mocked(chmod).mockResolvedValue();
      vi.mocked(access).mockRejectedValue(new Error("ENOENT")); // no .switchlyrc

      await guardCommand("install");

      expect(writeFile).toHaveBeenCalledTimes(1);
      const content = vi.mocked(writeFile).mock.calls[0][1] as string;
      expect(content).toContain("#!/bin/sh");
      expect(content).toContain("switchly guard check");
      expect(chmod).toHaveBeenCalled();
      expect(log.success).toHaveBeenCalled();
    });

    it("should append to existing hook file", async () => {
      vi.mocked(readFile).mockResolvedValue("#!/bin/sh\necho 'existing hook'\n" as any);
      vi.mocked(writeFile).mockResolvedValue();
      vi.mocked(chmod).mockResolvedValue();
      vi.mocked(access).mockRejectedValue(new Error("ENOENT"));

      await guardCommand("install");

      const content = vi.mocked(writeFile).mock.calls[0][1] as string;
      expect(content).toContain("existing hook");
      expect(content).toContain("switchly guard check");
    });

    it("should not install twice", async () => {
      vi.mocked(readFile).mockResolvedValue("#!/bin/sh\n# switchly-guard\nswitchly guard check --strict || exit 1\n" as any);

      await guardCommand("install");

      expect(writeFile).not.toHaveBeenCalled();
      expect(log.info).toHaveBeenCalledWith(expect.stringContaining("already installed"));
    });

    it("should show warning when no bind and no .switchlyrc", async () => {
      vi.mocked(readFile).mockRejectedValue(new Error("ENOENT"));
      vi.mocked(writeFile).mockResolvedValue();
      vi.mocked(chmod).mockResolvedValue();
      vi.mocked(access).mockRejectedValue(new Error("ENOENT"));

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

      await guardCommand("install");

      expect(log.warning).toHaveBeenCalledWith("No profile is associated with this repo yet.");
      logSpy.mockRestore();
    });

    it("should handle install error", async () => {
      vi.mocked(readFile).mockRejectedValue(new Error("ENOENT"));
      vi.mocked(writeFile).mockRejectedValue(new Error("EACCES"));

      await guardCommand("install");

      expect(log.error).toHaveBeenCalledWith(expect.stringContaining("Failed to install hook"));
    });

    it("should not warn when binding exists for current repo", async () => {
      const cwd = process.cwd();
      vi.mocked(getBindings).mockReturnValue({ [cwd]: "personal" });
      vi.mocked(readFile).mockRejectedValue(new Error("ENOENT"));
      vi.mocked(writeFile).mockResolvedValue();
      vi.mocked(chmod).mockResolvedValue();

      await guardCommand("install");

      expect(log.warning).not.toHaveBeenCalled();
      expect(log.success).toHaveBeenCalled();
    });

    it("should not warn when binding exists for parent directory", async () => {
      const cwd = process.cwd();
      const parentDir = cwd.substring(0, cwd.lastIndexOf("/"));
      vi.mocked(getBindings).mockReturnValue({ [parentDir]: "personal" });
      vi.mocked(readFile).mockRejectedValue(new Error("ENOENT"));
      vi.mocked(writeFile).mockResolvedValue();
      vi.mocked(chmod).mockResolvedValue();

      await guardCommand("install");

      expect(log.warning).not.toHaveBeenCalled();
      expect(log.success).toHaveBeenCalled();
    });

    it("should not warn when .switchlyrc exists", async () => {
      vi.mocked(getBindings).mockReturnValue({});
      vi.mocked(readFile).mockRejectedValue(new Error("ENOENT"));
      vi.mocked(writeFile).mockResolvedValue();
      vi.mocked(chmod).mockResolvedValue();
      vi.mocked(access).mockResolvedValue();

      await guardCommand("install");

      expect(log.warning).not.toHaveBeenCalled();
      expect(log.success).toHaveBeenCalled();
    });
  });

  // ========================================
  // guard remove
  // ========================================
  describe("guard remove", () => {
    it("should error when not in a git repo", async () => {
      vi.mocked(isGitRepo).mockResolvedValue(false);
      await guardCommand("remove");
      expect(log.error).toHaveBeenCalledWith(expect.stringContaining("Not a Git repository"));
    });

    it("should remove guard snippet from hook", async () => {
      vi.mocked(readFile).mockResolvedValue(
        "#!/bin/sh\necho 'other'\n# switchly-guard\nswitchly guard check --strict || exit 1\n" as any
      );
      vi.mocked(writeFile).mockResolvedValue();

      await guardCommand("remove");

      const content = vi.mocked(writeFile).mock.calls[0][1] as string;
      expect(content).toContain("other");
      expect(content).not.toContain("switchly-guard");
      expect(content).not.toContain("switchly guard check");
      expect(log.success).toHaveBeenCalled();
    });

    it("should report when guard is not installed", async () => {
      vi.mocked(readFile).mockResolvedValue("#!/bin/sh\necho 'no guard'\n" as any);

      await guardCommand("remove");

      expect(writeFile).not.toHaveBeenCalled();
      expect(log.info).toHaveBeenCalledWith(expect.stringContaining("not installed"));
    });

    it("should handle no hook file", async () => {
      const err: any = new Error("not found");
      err.code = "ENOENT";
      vi.mocked(readFile).mockRejectedValue(err);

      await guardCommand("remove");

      expect(log.info).toHaveBeenCalledWith(expect.stringContaining("No pre-commit hook"));
    });

    it("should write only shebang when guard was only content", async () => {
      vi.mocked(readFile).mockResolvedValue("#!/bin/sh\n# switchly-guard\nswitchly guard check || exit 1\n" as any);
      vi.mocked(writeFile).mockResolvedValue();

      await guardCommand("remove");

      const content = vi.mocked(writeFile).mock.calls[0][1] as string;
      expect(content.trim()).toBe("#!/bin/sh");
      expect(log.success).toHaveBeenCalled();
    });

    it("should handle remove hook error other than ENOENT", async () => {
      vi.mocked(readFile).mockRejectedValue(new Error("EACCES"));

      await guardCommand("remove");

      expect(log.error).toHaveBeenCalledWith(expect.stringContaining("Failed to remove hook"));
    });
  });

  // ========================================
  // guard check
  // ========================================
  describe("guard check", () => {
    let mockExit: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      mockExit = vi.spyOn(process, "exit").mockImplementation((code?: string | number | null | undefined) => {
        throw new ExitError(typeof code === "number" ? code : 0);
      });
    });

    afterAll(() => {
      mockExit?.mockRestore();
    });

    it("should exit 0 when no expected profile configured", async () => {
      vi.mocked(getBindings).mockReturnValue({});
      vi.mocked(readFile).mockRejectedValue(new Error("ENOENT"));

      try {
        await guardCommand("check");
      } catch (e) {
        expect(e).toBeInstanceOf(ExitError);
        expect((e as ExitError).code).toBe(0);
      }

      expect(mockExit).toHaveBeenCalledWith(0);
    });

    it("should exit 0 when profile matches binding", async () => {
      const cwd = process.cwd();
      vi.mocked(getBindings).mockReturnValue({ [cwd]: "personal" });
      vi.mocked(getActiveProfileName).mockReturnValue("personal");

      try {
        await guardCommand("check");
      } catch (e) {
        expect(e).toBeInstanceOf(ExitError);
        expect((e as ExitError).code).toBe(0);
      }

      expect(mockExit).toHaveBeenCalledWith(0);
    });

    it("should exit 1 when profile mismatches binding", async () => {
      const cwd = process.cwd();
      vi.mocked(getBindings).mockReturnValue({ [cwd]: "work" });
      vi.mocked(getActiveProfileName).mockReturnValue("personal");

      try {
        await guardCommand("check");
      } catch (e) {
        expect(e).toBeInstanceOf(ExitError);
        expect((e as ExitError).code).toBe(1);
      }

      expect(mockExit).toHaveBeenCalledWith(1);
      expect(log.warning).toHaveBeenCalledWith("Profile mismatch detected!");
    });

    it("should exit 1 when profile mismatches .switchlyrc", async () => {
      vi.mocked(getBindings).mockReturnValue({});
      vi.mocked(readFile).mockResolvedValue(JSON.stringify({ profile: "work" }) as any);
      vi.mocked(getActiveProfileName).mockReturnValue("personal");

      try {
        await guardCommand("check");
      } catch (e) {
        expect(e).toBeInstanceOf(ExitError);
        expect((e as ExitError).code).toBe(1);
      }

      expect(mockExit).toHaveBeenCalledWith(1);
    });

    it("should exit 0 when expected profile does not exist", async () => {
      const cwd = process.cwd();
      vi.mocked(getBindings).mockReturnValue({ [cwd]: "deleted" });
      vi.mocked(profileExists).mockReturnValue(false);

      try {
        await guardCommand("check");
      } catch (e) {
        expect(e).toBeInstanceOf(ExitError);
        expect((e as ExitError).code).toBe(0);
      }

      expect(mockExit).toHaveBeenCalledWith(0);
    });

    it("should exit 1 with strict message in strict mode", async () => {
      const cwd = process.cwd();
      vi.mocked(getBindings).mockReturnValue({ [cwd]: "work" });
      vi.mocked(getActiveProfileName).mockReturnValue("personal");

      try {
        await guardCommand("check", { strict: true });
      } catch (e) {
        expect(e).toBeInstanceOf(ExitError);
        expect((e as ExitError).code).toBe(1);
      }

      expect(mockExit).toHaveBeenCalledWith(1);
      expect(log.error).toHaveBeenCalledWith(expect.stringContaining("strict mode"));
    });

    it("should exit 1 when profile mismatches and activeProfile is null", async () => {
      const cwd = process.cwd();
      vi.mocked(getBindings).mockReturnValue({ [cwd]: "work" });
      vi.mocked(getActiveProfileName).mockReturnValue(null);

      try {
        await guardCommand("check");
      } catch (e) {
        expect(e).toBeInstanceOf(ExitError);
        expect((e as ExitError).code).toBe(1);
      }

      expect(mockExit).toHaveBeenCalledWith(1);
    });

    it("should match binding from parent directory via startsWith", async () => {
      const cwd = process.cwd();
      const parentDir = cwd.substring(0, cwd.lastIndexOf("/"));
      vi.mocked(getBindings).mockReturnValue({ "/nonexistent/path": "other", [parentDir]: "work" });
      vi.mocked(getActiveProfileName).mockReturnValue("personal");

      try {
        await guardCommand("check");
      } catch (e) {
        expect(e).toBeInstanceOf(ExitError);
        expect((e as ExitError).code).toBe(1);
      }

      expect(mockExit).toHaveBeenCalledWith(1);
      expect(log.warning).toHaveBeenCalledWith("Profile mismatch detected!");
    });

    it("should exit 0 when .switchlyrc has no profile field", async () => {
      vi.mocked(getBindings).mockReturnValue({});
      vi.mocked(readFile).mockResolvedValue(JSON.stringify({ other: "value" }) as any);

      try {
        await guardCommand("check");
      } catch (e) {
        expect(e).toBeInstanceOf(ExitError);
        expect((e as ExitError).code).toBe(0);
      }

      expect(mockExit).toHaveBeenCalledWith(0);
    });
  });
});
