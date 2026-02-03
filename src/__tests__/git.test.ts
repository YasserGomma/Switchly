import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock child_process
vi.mock("child_process", () => ({
  exec: vi.fn(),
}));

import { exec } from "child_process";
import {
  getGitConfig,
  setGitConfig,
  unsetGitConfig,
  getCurrentGitUser,
  setGitUser,
  isGitRepo,
  getRepoRemoteUrl,
  setRepoRemoteUrl,
  updateRemoteForProfile,
  getSigningConfig,
  setSigningConfig,
  disableSigning,
  listGPGKeys,
  listSSHKeys,
} from "../services/git.js";

// Helper to mock exec to resolve with stdout
function mockExecResolve(stdout: string, stderr = "") {
  vi.mocked(exec).mockImplementation((_cmd: any, cb: any) => {
    cb(null, { stdout, stderr });
    return {} as any;
  });
}

// Helper to mock exec to reject
function mockExecReject(message = "Command failed") {
  vi.mocked(exec).mockImplementation((_cmd: any, cb: any) => {
    cb(new Error(message), { stdout: "", stderr: message });
    return {} as any;
  });
}

describe("Git Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ========================================
  // getGitConfig
  // ========================================
  describe("getGitConfig", () => {
    it("should return trimmed value when config exists", async () => {
      mockExecResolve("  John Doe  \n");
      const result = await getGitConfig("user.name");
      expect(result).toBe("John Doe");
      expect(exec).toHaveBeenCalledWith(
        expect.stringContaining("git config --global user.name"),
        expect.any(Function)
      );
    });

    it("should return null when config doesn't exist", async () => {
      mockExecReject("key not found");
      const result = await getGitConfig("user.name");
      expect(result).toBeNull();
    });

    it("should use --local flag when global is false", async () => {
      mockExecResolve("value");
      await getGitConfig("user.name", false);
      expect(exec).toHaveBeenCalledWith(
        expect.stringContaining("--local"),
        expect.any(Function)
      );
    });

    it("should return null for empty output", async () => {
      mockExecResolve("");
      const result = await getGitConfig("user.name");
      expect(result).toBeNull();
    });
  });

  // ========================================
  // setGitConfig
  // ========================================
  describe("setGitConfig", () => {
    it("should call git config with global flag", async () => {
      mockExecResolve("");
      await setGitConfig("user.name", "Test User");
      expect(exec).toHaveBeenCalledWith(
        'git config --global user.name "Test User"',
        expect.any(Function)
      );
    });

    it("should use --local flag when global is false", async () => {
      mockExecResolve("");
      await setGitConfig("user.name", "Test", false);
      expect(exec).toHaveBeenCalledWith(
        'git config --local user.name "Test"',
        expect.any(Function)
      );
    });
  });

  // ========================================
  // unsetGitConfig
  // ========================================
  describe("unsetGitConfig", () => {
    it("should call git config --unset", async () => {
      mockExecResolve("");
      await unsetGitConfig("user.signingkey");
      expect(exec).toHaveBeenCalledWith(
        expect.stringContaining("--unset user.signingkey"),
        expect.any(Function)
      );
    });

    it("should not throw if key doesn't exist", async () => {
      mockExecReject("key not found");
      await expect(unsetGitConfig("nonexistent")).resolves.toBeUndefined();
    });

    it("should use --local flag when global is false", async () => {
      mockExecResolve("");
      await unsetGitConfig("user.signingkey", false);
      expect(exec).toHaveBeenCalledWith(
        expect.stringContaining("--local --unset"),
        expect.any(Function)
      );
    });
  });

  // ========================================
  // getCurrentGitUser
  // ========================================
  describe("getCurrentGitUser", () => {
    it("should return name and email", async () => {
      let callCount = 0;
      vi.mocked(exec).mockImplementation((_cmd: any, cb: any) => {
        const cmd = _cmd as string;
        if (cmd.includes("user.name")) {
          cb(null, { stdout: "John Doe\n", stderr: "" });
        } else if (cmd.includes("user.email")) {
          cb(null, { stdout: "john@example.com\n", stderr: "" });
        }
        return {} as any;
      });

      const result = await getCurrentGitUser();
      expect(result.name).toBe("John Doe");
      expect(result.email).toBe("john@example.com");
    });

    it("should return nulls when not configured", async () => {
      mockExecReject("not configured");
      const result = await getCurrentGitUser();
      expect(result.name).toBeNull();
      expect(result.email).toBeNull();
    });
  });

  // ========================================
  // setGitUser
  // ========================================
  describe("setGitUser", () => {
    it("should set both name and email", async () => {
      mockExecResolve("");
      await setGitUser("Jane", "jane@test.com");
      expect(exec).toHaveBeenCalledTimes(2);
    });
  });

  // ========================================
  // isGitRepo
  // ========================================
  describe("isGitRepo", () => {
    it("should return true inside a git repo", async () => {
      mockExecResolve(".git");
      const result = await isGitRepo();
      expect(result).toBe(true);
    });

    it("should return false outside a git repo", async () => {
      mockExecReject("not a repo");
      const result = await isGitRepo();
      expect(result).toBe(false);
    });
  });

  // ========================================
  // getRepoRemoteUrl
  // ========================================
  describe("getRepoRemoteUrl", () => {
    it("should return the remote URL", async () => {
      mockExecResolve("git@github.com:user/repo.git\n");
      const result = await getRepoRemoteUrl();
      expect(result).toBe("git@github.com:user/repo.git");
    });

    it("should return null when no remote", async () => {
      mockExecReject("no remote");
      const result = await getRepoRemoteUrl();
      expect(result).toBeNull();
    });

    it("should return null for empty stdout", async () => {
      mockExecResolve("");
      const result = await getRepoRemoteUrl();
      expect(result).toBeNull();
    });
  });

  // ========================================
  // setRepoRemoteUrl
  // ========================================
  describe("setRepoRemoteUrl", () => {
    it("should call git remote set-url", async () => {
      mockExecResolve("");
      await setRepoRemoteUrl("git@github.com-work:user/repo.git");
      expect(exec).toHaveBeenCalledWith(
        expect.stringContaining('git remote set-url origin "git@github.com-work:user/repo.git"'),
        expect.any(Function)
      );
    });
  });

  // ========================================
  // updateRemoteForProfile
  // ========================================
  describe("updateRemoteForProfile", () => {
    it("should update SSH URL to use profile host alias", async () => {
      const calls: string[] = [];
      vi.mocked(exec).mockImplementation((_cmd: any, cb: any) => {
        const cmd = _cmd as string;
        calls.push(cmd);
        if (cmd.includes("get-url")) {
          cb(null, { stdout: "git@github.com:user/repo.git\n", stderr: "" });
        } else {
          cb(null, { stdout: "", stderr: "" });
        }
        return {} as any;
      });

      const result = await updateRemoteForProfile("work");
      expect(result).toBe(true);
      // The set-url call should contain the profile host alias
      const setUrlCall = calls.find((c) => c.includes("set-url"));
      expect(setUrlCall).toContain("github.com-work");
      expect(setUrlCall).toContain("user/repo.git");
    });

    it("should return false when no remote URL", async () => {
      mockExecReject("no remote");
      const result = await updateRemoteForProfile("work");
      expect(result).toBe(false);
    });

    it("should return false for HTTPS URLs", async () => {
      mockExecResolve("https://github.com/user/repo.git\n");
      const result = await updateRemoteForProfile("work");
      expect(result).toBe(false);
    });

    it("should handle URLs with existing profile alias", async () => {
      const calls: string[] = [];
      vi.mocked(exec).mockImplementation((_cmd: any, cb: any) => {
        const cmd = _cmd as string;
        calls.push(cmd);
        if (cmd.includes("get-url")) {
          cb(null, { stdout: "git@github.com-old:user/repo.git\n", stderr: "" });
        } else {
          cb(null, { stdout: "", stderr: "" });
        }
        return {} as any;
      });

      const result = await updateRemoteForProfile("new");
      expect(result).toBe(true);
    });
  });

  // ========================================
  // Signing Config
  // ========================================
  describe("getSigningConfig", () => {
    it("should return signing config values", async () => {
      vi.mocked(exec).mockImplementation((_cmd: any, cb: any) => {
        const cmd = _cmd as string;
        if (cmd.includes("user.signingkey")) {
          cb(null, { stdout: "/home/.ssh/key\n", stderr: "" });
        } else if (cmd.includes("gpg.format")) {
          cb(null, { stdout: "ssh\n", stderr: "" });
        } else if (cmd.includes("commit.gpgsign")) {
          cb(null, { stdout: "true\n", stderr: "" });
        }
        return {} as any;
      });

      const result = await getSigningConfig();
      expect(result.signingKey).toBe("/home/.ssh/key");
      expect(result.signingFormat).toBe("ssh");
      expect(result.signCommits).toBe(true);
    });

    it("should handle no signing config", async () => {
      mockExecReject("not set");
      const result = await getSigningConfig();
      expect(result.signingKey).toBeNull();
      expect(result.signingFormat).toBeNull();
      expect(result.signCommits).toBe(false);
    });
  });

  describe("setSigningConfig", () => {
    it("should set all signing config values", async () => {
      const calls: string[] = [];
      vi.mocked(exec).mockImplementation((_cmd: any, cb: any) => {
        calls.push(_cmd as string);
        cb(null, { stdout: "", stderr: "" });
        return {} as any;
      });

      await setSigningConfig("/path/key", "ssh", true);

      expect(calls.some((c) => c.includes("user.signingkey"))).toBe(true);
      expect(calls.some((c) => c.includes("gpg.format"))).toBe(true);
      expect(calls.some((c) => c.includes("commit.gpgsign"))).toBe(true);
      // SSH format should also set allowedSignersFile
      expect(calls.some((c) => c.includes("gpg.ssh.allowedSignersFile"))).toBe(true);
    });

    it("should unset signingKey when undefined", async () => {
      const calls: string[] = [];
      vi.mocked(exec).mockImplementation((_cmd: any, cb: any) => {
        calls.push(_cmd as string);
        cb(null, { stdout: "", stderr: "" });
        return {} as any;
      });

      await setSigningConfig(undefined, undefined, false);

      expect(calls.some((c) => c.includes("--unset user.signingkey"))).toBe(true);
      expect(calls.some((c) => c.includes("--unset gpg.format"))).toBe(true);
    });

    it("should set gpg format without allowedSignersFile", async () => {
      const calls: string[] = [];
      vi.mocked(exec).mockImplementation((_cmd: any, cb: any) => {
        calls.push(_cmd as string);
        cb(null, { stdout: "", stderr: "" });
        return {} as any;
      });

      await setSigningConfig("/path/gpg-key", "gpg", true);

      expect(calls.some((c) => c.includes("gpg.format"))).toBe(true);
      expect(calls.some((c) => c.includes("gpg.ssh.allowedSignersFile"))).toBe(false);
    });

    it("should set signCommits false", async () => {
      mockExecResolve("");
      await setSigningConfig("/key", "gpg", false);
      expect(exec).toHaveBeenCalledWith(
        expect.stringContaining('commit.gpgsign "false"'),
        expect.any(Function)
      );
    });

    it("should skip commit.gpgsign when signCommits is undefined", async () => {
      const calls: string[] = [];
      vi.mocked(exec).mockImplementation((_cmd: any, cb: any) => {
        calls.push(_cmd as string);
        cb(null, { stdout: "", stderr: "" });
        return {} as any;
      });

      await setSigningConfig("/key", "gpg", undefined);

      expect(calls.some((c) => c.includes("commit.gpgsign"))).toBe(false);
    });
  });

  describe("disableSigning", () => {
    it("should set commit.gpgsign to false", async () => {
      mockExecResolve("");
      await disableSigning();
      expect(exec).toHaveBeenCalledWith(
        'git config --global commit.gpgsign "false"',
        expect.any(Function)
      );
    });
  });

  // ========================================
  // Key Listing
  // ========================================
  describe("listGPGKeys", () => {
    it("should parse GPG key IDs from output", async () => {
      const gpgOutput = `sec   rsa4096/ABC123DEF456 2024-01-01 [SC]
      DEADBEEF1234567890
uid           [ultimate] User <user@example.com>
sec   ed25519/789ABC012DEF 2024-06-01 [SC]
      CAFEBABE9876543210
uid           [ultimate] Other <other@example.com>`;

      mockExecResolve(gpgOutput);
      const result = await listGPGKeys();
      expect(result).toHaveLength(2);
      expect(result[0]).toBe("ABC123DEF456");
      expect(result[1]).toBe("789ABC012DEF");
    });

    it("should return empty array on error", async () => {
      mockExecReject("gpg not found");
      const result = await listGPGKeys();
      expect(result).toEqual([]);
    });
  });

  describe("listSSHKeys", () => {
    it("should return list of pub key paths", async () => {
      mockExecResolve("/home/user/.ssh/id_ed25519.pub\n/home/user/.ssh/switchly_personal.pub\n");
      const result = await listSSHKeys();
      expect(result).toHaveLength(2);
      expect(result[0]).toContain("id_ed25519.pub");
    });

    it("should return empty array when no keys found", async () => {
      mockExecReject("no matches");
      const result = await listSSHKeys();
      expect(result).toEqual([]);
    });
  });
});
