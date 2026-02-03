import { describe, it, expect, vi, beforeEach } from "vitest";
import { homedir } from "os";
import { join } from "path";

// Mock fs/promises
vi.mock("fs/promises", () => ({
  readFile: vi.fn(),
  writeFile: vi.fn(),
  access: vi.fn(),
  mkdir: vi.fn(),
  rename: vi.fn(),
}));

// Mock child_process
vi.mock("child_process", () => ({
  exec: vi.fn(),
}));

import {
  ensureSSHDir,
  generateSSHKey,
  parseSSHConfig,
  formatSSHConfig,
  getSSHKeyPath,
  addSSHHostConfig,
  removeSSHHostConfig,
  renameSSHHostConfig,
  renameSSHKey,
  sshKeyExists,
  testSSHConnection,
} from "../services/ssh.js";
import { readFile, writeFile, access, mkdir, rename } from "fs/promises";
import { exec } from "child_process";
import type { SSHConfig } from "../types/index.js";

const SSH_DIR = join(homedir(), ".ssh");

describe("SSH Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ========================================
  // ensureSSHDir
  // ========================================
  describe("ensureSSHDir", () => {
    it("should create .ssh dir when it does not exist", async () => {
      vi.mocked(access).mockRejectedValue(new Error("ENOENT"));
      vi.mocked(mkdir).mockResolvedValue(undefined);

      await ensureSSHDir();

      expect(mkdir).toHaveBeenCalledWith(SSH_DIR, { mode: 0o700 });
    });

    it("should not call mkdir when .ssh exists", async () => {
      vi.mocked(access).mockResolvedValue(undefined);

      await ensureSSHDir();

      expect(mkdir).not.toHaveBeenCalled();
    });
  });

  // ========================================
  // generateSSHKey
  // ========================================
  describe("generateSSHKey", () => {
    it("should generate key and return paths and public key", async () => {
      vi.mocked(access).mockResolvedValue(undefined);
      vi.mocked(exec).mockImplementation((_cmd: any, cb?: any) => {
        const callback = typeof cb === "function" ? cb : (() => {}) as any;
        callback(null, { stdout: "", stderr: "" });
        return {} as any;
      });
      vi.mocked(readFile).mockResolvedValue("ssh-ed25519 AAAAC3... user@example.com\n");

      const result = await generateSSHKey("user@example.com", "personal");

      expect(result.privateKey).toContain("switchly_personal");
      expect(result.publicKey).toBe("ssh-ed25519 AAAAC3... user@example.com");
      expect(exec).toHaveBeenCalledWith(
        expect.stringContaining("ssh-keygen"),
        expect.any(Function)
      );
    });
  });

  // ========================================
  // parseSSHConfig
  // ========================================
  describe("parseSSHConfig", () => {
    it("should parse a single host block", () => {
      const content = `Host github.com-personal
  HostName github.com
  User git
  IdentityFile ~/.ssh/switchly_personal
  IdentitiesOnly yes`;

      const result = parseSSHConfig(content);
      expect(result.size).toBe(1);
      expect(result.has("github.com-personal")).toBe(true);

      const config = result.get("github.com-personal")!;
      expect(config.host).toBe("github.com-personal");
      expect(config.hostName).toBe("github.com");
      expect(config.user).toBe("git");
      expect(config.identityFile).toBe(join(homedir(), ".ssh/switchly_personal"));
      expect(config.identitiesOnly).toBe(true);
    });

    it("should parse multiple host blocks", () => {
      const content = `Host github.com-personal
  HostName github.com
  User git
  IdentityFile ~/.ssh/switchly_personal
  IdentitiesOnly yes

Host github.com-work
  HostName github.com
  User git
  IdentityFile ~/.ssh/switchly_work
  IdentitiesOnly yes`;

      const result = parseSSHConfig(content);
      expect(result.size).toBe(2);
      expect(result.has("github.com-personal")).toBe(true);
      expect(result.has("github.com-work")).toBe(true);
    });

    it("should skip comments and empty lines", () => {
      const content = `# This is a comment

Host github.com-personal
  # Another comment
  HostName github.com
  User git
  IdentityFile ~/.ssh/switchly_personal`;

      const result = parseSSHConfig(content);
      expect(result.size).toBe(1);
      expect(result.get("github.com-personal")!.hostName).toBe("github.com");
    });

    it("should return empty map for empty content", () => {
      const result = parseSSHConfig("");
      expect(result.size).toBe(0);
    });

    it("should handle case-insensitive keys", () => {
      const content = `Host github.com-test
  HOSTNAME github.com
  USER git
  IDENTITYFILE ~/.ssh/test_key
  IDENTITIESONLY yes`;

      const result = parseSSHConfig(content);
      expect(result.size).toBe(1);
      const config = result.get("github.com-test")!;
      expect(config.hostName).toBe("github.com");
      expect(config.user).toBe("git");
    });

    it("should skip host blocks without a HostName", () => {
      const content = `Host some-alias
  User git
  IdentityFile ~/.ssh/key`;

      const result = parseSSHConfig(content);
      expect(result.size).toBe(0);
    });

    it("should handle IdentitiesOnly set to no", () => {
      const content = `Host github.com-test
  HostName github.com
  User git
  IdentityFile ~/.ssh/key
  IdentitiesOnly no`;

      const config = parseSSHConfig(content).get("github.com-test")!;
      expect(config.identitiesOnly).toBe(false);
    });

    it("should handle lines that don't match key-value pattern", () => {
      const content = `Host github.com-test
  HostName github.com
  User git
  IdentityFile ~/.ssh/key
  malformed-line-without-space`;

      const result = parseSSHConfig(content);
      expect(result.size).toBe(1);
      expect(result.get("github.com-test")!.hostName).toBe("github.com");
    });

    it("should handle config lines before any Host block", () => {
      const content = `SomeGlobalOption value
Host github.com-test
  HostName github.com
  User git
  IdentityFile ~/.ssh/key`;

      const result = parseSSHConfig(content);
      expect(result.size).toBe(1);
    });
  });

  // ========================================
  // formatSSHConfig
  // ========================================
  describe("formatSSHConfig", () => {
    it("should format a config with IdentitiesOnly", () => {
      const config: SSHConfig = {
        host: "github.com-personal",
        hostName: "github.com",
        user: "git",
        identityFile: "~/.ssh/switchly_personal",
        identitiesOnly: true,
      };

      const result = formatSSHConfig(config);
      expect(result).toBe(
        `Host github.com-personal\n  HostName github.com\n  User git\n  IdentityFile ~/.ssh/switchly_personal\n  IdentitiesOnly yes`
      );
    });

    it("should omit IdentitiesOnly when false", () => {
      const config: SSHConfig = {
        host: "github.com-work",
        hostName: "github.com",
        user: "git",
        identityFile: "~/.ssh/switchly_work",
        identitiesOnly: false,
      };

      const result = formatSSHConfig(config);
      expect(result).not.toContain("IdentitiesOnly");
      expect(result).toContain("Host github.com-work");
      expect(result).toContain("HostName github.com");
    });
  });

  // ========================================
  // getSSHKeyPath
  // ========================================
  describe("getSSHKeyPath", () => {
    it("should return the correct path for a profile", () => {
      const result = getSSHKeyPath("personal");
      expect(result).toBe(join(SSH_DIR, "switchly_personal"));
    });

    it("should handle hyphenated profile names", () => {
      const result = getSSHKeyPath("work-main");
      expect(result).toBe(join(SSH_DIR, "switchly_work-main"));
    });
  });

  // ========================================
  // addSSHHostConfig
  // ========================================
  describe("addSSHHostConfig", () => {
    it("should add a new host config to empty file", async () => {
      vi.mocked(readFile).mockRejectedValue(new Error("ENOENT"));
      vi.mocked(writeFile).mockResolvedValue();
      vi.mocked(access).mockResolvedValue();

      const result = await addSSHHostConfig("personal", "~/.ssh/switchly_personal");

      expect(result).toBe("github.com-personal");
      expect(writeFile).toHaveBeenCalledTimes(1);

      const writtenContent = vi.mocked(writeFile).mock.calls[0][1] as string;
      expect(writtenContent).toContain("Host github.com-personal");
      expect(writtenContent).toContain("HostName github.com");
      expect(writtenContent).toContain("User git");
      expect(writtenContent).toContain("IdentitiesOnly yes");
    });

    it("should append to existing config", async () => {
      const existing = `Host github.com-work
  HostName github.com
  User git
  IdentityFile ~/.ssh/switchly_work
  IdentitiesOnly yes`;

      vi.mocked(readFile).mockResolvedValue(existing);
      vi.mocked(writeFile).mockResolvedValue();
      vi.mocked(access).mockResolvedValue();

      await addSSHHostConfig("personal", "~/.ssh/switchly_personal");

      const writtenContent = vi.mocked(writeFile).mock.calls[0][1] as string;
      expect(writtenContent).toContain("Host github.com-work");
      expect(writtenContent).toContain("Host github.com-personal");
    });

    it("should update existing host config when host already exists", async () => {
      const existing = `Host github.com-personal
  HostName github.com
  User git
  IdentityFile ~/.ssh/old_key
  IdentitiesOnly yes`;

      vi.mocked(readFile).mockResolvedValue(existing);
      vi.mocked(writeFile).mockResolvedValue();
      vi.mocked(access).mockResolvedValue();

      await addSSHHostConfig("personal", "~/.ssh/switchly_personal");

      const writtenContent = vi.mocked(writeFile).mock.calls[0][1] as string;
      expect(writtenContent).toContain("Host github.com-personal");
      expect(writtenContent).toContain("~/.ssh/switchly_personal");
      expect(writtenContent).not.toContain("~/.ssh/old_key");
    });

    it("should update matching host while preserving other hosts", async () => {
      const existing = `Host github.com-personal
  HostName github.com
  User git
  IdentityFile ~/.ssh/old_key
  IdentitiesOnly yes

Host github.com-work
  HostName github.com
  User git
  IdentityFile ~/.ssh/switchly_work
  IdentitiesOnly yes`;

      vi.mocked(readFile).mockResolvedValue(existing);
      vi.mocked(writeFile).mockResolvedValue();
      vi.mocked(access).mockResolvedValue();

      await addSSHHostConfig("personal", "~/.ssh/switchly_personal");

      const writtenContent = vi.mocked(writeFile).mock.calls[0][1] as string;
      expect(writtenContent).toContain("Host github.com-personal");
      expect(writtenContent).toContain("~/.ssh/switchly_personal");
      expect(writtenContent).not.toContain("~/.ssh/old_key");
      // Work host should be preserved
      expect(writtenContent).toContain("Host github.com-work");
      expect(writtenContent).toContain("~/.ssh/switchly_work");
    });
  });

  // ========================================
  // removeSSHHostConfig
  // ========================================
  describe("removeSSHHostConfig", () => {
    it("should remove a host block from config", async () => {
      const content = `Host github.com-personal
  HostName github.com
  User git
  IdentityFile ~/.ssh/switchly_personal
  IdentitiesOnly yes

Host github.com-work
  HostName github.com
  User git
  IdentityFile ~/.ssh/switchly_work
  IdentitiesOnly yes`;

      vi.mocked(readFile).mockResolvedValue(content);
      vi.mocked(writeFile).mockResolvedValue();
      vi.mocked(access).mockResolvedValue();

      await removeSSHHostConfig("personal");

      const writtenContent = vi.mocked(writeFile).mock.calls[0][1] as string;
      expect(writtenContent).not.toContain("github.com-personal");
      expect(writtenContent).toContain("github.com-work");
    });
  });

  // ========================================
  // renameSSHHostConfig
  // ========================================
  describe("renameSSHHostConfig", () => {
    it("should rename the host and identity file", async () => {
      const content = `Host github.com-old
  HostName github.com
  User git
  IdentityFile ~/.ssh/switchly_old
  IdentitiesOnly yes`;

      vi.mocked(readFile).mockResolvedValue(content);
      vi.mocked(writeFile).mockResolvedValue();
      vi.mocked(access).mockResolvedValue();

      await renameSSHHostConfig("old", "new");

      const writtenContent = vi.mocked(writeFile).mock.calls[0][1] as string;
      expect(writtenContent).toContain("Host github.com-new");
      expect(writtenContent).toContain("IdentityFile ~/.ssh/switchly_new");
      expect(writtenContent).not.toContain("github.com-old");
      expect(writtenContent).not.toContain("switchly_old");
    });

    it("should only rename the matching host block", async () => {
      const content = `Host github.com-keep
  HostName github.com
  User git
  IdentityFile ~/.ssh/switchly_keep
  IdentitiesOnly yes

Host github.com-old
  HostName github.com
  User git
  IdentityFile ~/.ssh/switchly_old
  IdentitiesOnly yes`;

      vi.mocked(readFile).mockResolvedValue(content);
      vi.mocked(writeFile).mockResolvedValue();
      vi.mocked(access).mockResolvedValue();

      await renameSSHHostConfig("old", "new");

      const writtenContent = vi.mocked(writeFile).mock.calls[0][1] as string;
      expect(writtenContent).toContain("Host github.com-keep");
      expect(writtenContent).toContain("switchly_keep");
      expect(writtenContent).toContain("Host github.com-new");
    });
  });

  // ========================================
  // renameSSHKey
  // ========================================
  describe("renameSSHKey", () => {
    it("should rename both private and public key files", async () => {
      vi.mocked(rename).mockResolvedValue();

      await renameSSHKey("old", "new");

      expect(rename).toHaveBeenCalledTimes(2);
      expect(rename).toHaveBeenCalledWith(
        join(SSH_DIR, "switchly_old"),
        join(SSH_DIR, "switchly_new")
      );
      expect(rename).toHaveBeenCalledWith(
        join(SSH_DIR, "switchly_old.pub"),
        join(SSH_DIR, "switchly_new.pub")
      );
    });

    it("should handle missing key files gracefully", async () => {
      vi.mocked(rename).mockRejectedValue(new Error("ENOENT"));

      // Should not throw
      await expect(renameSSHKey("missing", "new")).resolves.toBeUndefined();
    });
  });

  // ========================================
  // sshKeyExists
  // ========================================
  describe("sshKeyExists", () => {
    it("should return true when key file exists", async () => {
      vi.mocked(access).mockResolvedValue();
      const result = await sshKeyExists("personal");
      expect(result).toBe(true);
    });

    it("should return false when key file does not exist", async () => {
      vi.mocked(access).mockRejectedValue(new Error("ENOENT"));
      const result = await sshKeyExists("missing");
      expect(result).toBe(false);
    });
  });

  // ========================================
  // testSSHConnection
  // ========================================
  describe("testSSHConnection", () => {
    it("should return true when ssh succeeds", async () => {
      vi.mocked(exec).mockImplementation((_cmd: any, _opts: any, cb?: any) => {
        const callback = cb || _opts;
        if (typeof callback === "function") {
          callback(null, { stdout: "", stderr: "" });
        }
        return {} as any;
      });

      const result = await testSSHConnection("github.com-personal");
      expect(result).toBe(true);
    });

    it("should return true when GitHub responds with Hi message in stderr", async () => {
      vi.mocked(exec).mockImplementation((_cmd: any, _opts: any, cb?: any) => {
        const callback = cb || _opts;
        const error: any = new Error("exit code 1");
        error.stdout = "";
        error.stderr = "Hi username! You've successfully authenticated";
        callback(error, { stdout: "", stderr: "" });
        return {} as any;
      });

      const result = await testSSHConnection("github.com-personal");
      expect(result).toBe(true);
    });

    it("should return true when Hi is in stdout", async () => {
      vi.mocked(exec).mockImplementation((_cmd: any, _opts: any, cb?: any) => {
        const callback = cb || _opts;
        const error: any = new Error("exit 1");
        error.stdout = "Hi user!";
        error.stderr = "";
        callback(error, { stdout: "Hi user!", stderr: "" });
        return {} as any;
      });

      const result = await testSSHConnection("github.com-personal");
      expect(result).toBe(true);
    });

    it("should return false on connection failure", async () => {
      vi.mocked(exec).mockImplementation((_cmd: any, _opts: any, cb?: any) => {
        const callback = cb || _opts;
        const error: any = new Error("Connection refused");
        error.stdout = "";
        error.stderr = "Connection refused";
        callback(error, { stdout: "", stderr: "" });
        return {} as any;
      });

      const result = await testSSHConnection("github.com-bad");
      expect(result).toBe(false);
    });
  });
});
