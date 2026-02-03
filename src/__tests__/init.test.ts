import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../services/store.js", () => ({
  addProfile: vi.fn(),
  profileExists: vi.fn(() => false),
}));

vi.mock("../services/git.js", () => ({
  getCurrentGitUser: vi.fn(),
  getSigningConfig: vi.fn(),
  listSSHKeys: vi.fn().mockResolvedValue([]),
}));

vi.mock("../services/ssh.js", () => ({
  readSSHConfig: vi.fn(),
  parseSSHConfig: vi.fn(),
}));

vi.mock("../services/gh.js", () => ({
  isGhInstalled: vi.fn().mockResolvedValue(false),
  getGhAuthStatus: vi.fn().mockResolvedValue({ authenticated: false, user: null }),
}));

vi.mock("../utils/logger.js", () => ({
  log: { title: vi.fn(), warning: vi.fn(), success: vi.fn(), info: vi.fn() },
}));

vi.mock("chalk", () => ({
  default: { cyan: (s: string) => s, dim: (s: string) => s, yellow: (s: string) => s },
}));

vi.mock("ora", () => ({
  default: () => ({ start: () => ({ succeed: vi.fn() }) }),
}));

vi.mock("inquirer", () => ({
  default: { prompt: vi.fn() },
}));

import { addProfile, profileExists } from "../services/store.js";
import { getCurrentGitUser, getSigningConfig } from "../services/git.js";
import { readSSHConfig, parseSSHConfig } from "../services/ssh.js";
import { isGhInstalled, getGhAuthStatus } from "../services/gh.js";
import { initCommand } from "../commands/init.js";
import inquirer from "inquirer";
import { log } from "../utils/logger.js";

describe("Init Command", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCurrentGitUser).mockResolvedValue({ name: null, email: null });
    vi.mocked(getSigningConfig).mockResolvedValue({
      signingKey: null,
      signingFormat: null,
      signCommits: false,
    });
    vi.mocked(readSSHConfig).mockResolvedValue("");
    vi.mocked(parseSSHConfig).mockReturnValue(new Map());
  });

  it("should show warning when no config found", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await initCommand();
    expect(log.warning).toHaveBeenCalledWith(expect.stringContaining("No existing configuration"));
    logSpy.mockRestore();
  });

  it("should detect git user and display findings", async () => {
    vi.mocked(getCurrentGitUser).mockResolvedValue({ name: "John", email: "john@example.com" });
    vi.mocked(inquirer.prompt).mockResolvedValueOnce({ proceed: false });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await initCommand();

    expect(logSpy.mock.calls.some((c) => String(c).includes("John"))).toBe(true);
    expect(log.info).toHaveBeenCalledWith("Init cancelled.");
    logSpy.mockRestore();
  });

  it("should detect GitHub CLI auth", async () => {
    vi.mocked(getCurrentGitUser).mockResolvedValue({ name: "User", email: "user@example.com" });
    vi.mocked(isGhInstalled).mockResolvedValue(true);
    vi.mocked(getGhAuthStatus).mockResolvedValue({ authenticated: true, user: "octocat" });
    vi.mocked(inquirer.prompt).mockResolvedValueOnce({ proceed: false });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await initCommand();
    expect(logSpy.mock.calls.some((c) => String(c).includes("octocat"))).toBe(true);
    logSpy.mockRestore();
  });

  it("should detect gh not authenticated", async () => {
    vi.mocked(getCurrentGitUser).mockResolvedValue({ name: "User", email: "user@example.com" });
    vi.mocked(isGhInstalled).mockResolvedValue(true);
    vi.mocked(getGhAuthStatus).mockResolvedValue({ authenticated: false, user: null });
    vi.mocked(inquirer.prompt).mockResolvedValueOnce({ proceed: false });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await initCommand();
    expect(logSpy.mock.calls.some((c) => String(c).includes("Not authenticated"))).toBe(true);
    logSpy.mockRestore();
  });

  it("should detect SSH hosts", async () => {
    vi.mocked(getCurrentGitUser).mockResolvedValue({ name: "User", email: "user@example.com" });
    const sshMap = new Map<string, any>();
    sshMap.set("github.com-personal", {
      hostName: "github.com",
      user: "git",
      identityFile: "~/.ssh/switchly_personal",
    });
    vi.mocked(parseSSHConfig).mockReturnValue(sshMap);
    vi.mocked(inquirer.prompt).mockResolvedValueOnce({ proceed: false });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await initCommand();
    expect(logSpy.mock.calls.some((c) => String(c).includes("github.com-personal"))).toBe(true);
    logSpy.mockRestore();
  });

  it("should detect signing config", async () => {
    vi.mocked(getCurrentGitUser).mockResolvedValue({ name: "User", email: "user@example.com" });
    vi.mocked(getSigningConfig).mockResolvedValue({
      signingKey: "/home/.ssh/key",
      signingFormat: "ssh",
      signCommits: true,
    });
    vi.mocked(inquirer.prompt).mockResolvedValueOnce({ proceed: false });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await initCommand();
    expect(logSpy.mock.calls.some((c) => String(c).includes("ssh"))).toBe(true);
    logSpy.mockRestore();
  });

  it("should create profile when user proceeds with single SSH host", async () => {
    vi.mocked(getCurrentGitUser).mockResolvedValue({ name: "John", email: "john@example.com" });
    const sshMap = new Map<string, any>();
    sshMap.set("github.com-personal", {
      hostName: "github.com",
      user: "git",
      identityFile: "~/.ssh/switchly_personal",
    });
    vi.mocked(parseSSHConfig).mockReturnValue(sshMap);
    vi.mocked(inquirer.prompt)
      .mockResolvedValueOnce({ proceed: true })
      .mockResolvedValueOnce({ name: "personal", gitName: "John", gitEmail: "john@example.com" });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await initCommand();

    expect(addProfile).toHaveBeenCalled();
    const call = vi.mocked(addProfile).mock.calls[0][0];
    expect(call.name).toBe("personal");
    expect(call.sshHost).toBe("github.com-personal");
    expect(call.sshKeyPath).toBe("~/.ssh/switchly_personal");
    logSpy.mockRestore();
  });

  it("should prompt for SSH host selection when multiple hosts", async () => {
    vi.mocked(getCurrentGitUser).mockResolvedValue({ name: "John", email: "john@example.com" });
    const sshMap = new Map<string, any>();
    sshMap.set("github.com-personal", {
      hostName: "github.com",
      user: "git",
      identityFile: "~/.ssh/switchly_personal",
    });
    sshMap.set("github.com-work", {
      hostName: "github.com",
      user: "git",
      identityFile: "~/.ssh/switchly_work",
    });
    vi.mocked(parseSSHConfig).mockReturnValue(sshMap);
    vi.mocked(inquirer.prompt)
      .mockResolvedValueOnce({ proceed: true })
      .mockResolvedValueOnce({ host: "github.com-work" })
      .mockResolvedValueOnce({ name: "work", gitName: "John", gitEmail: "john@example.com" });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await initCommand();

    expect(addProfile).toHaveBeenCalled();
    const call = vi.mocked(addProfile).mock.calls[0][0];
    expect(call.sshHost).toBe("github.com-work");
    expect(call.sshKeyPath).toBe("~/.ssh/switchly_work");
    logSpy.mockRestore();
  });

  it("should create profile with signing config when detected", async () => {
    vi.mocked(getCurrentGitUser).mockResolvedValue({ name: "John", email: "john@example.com" });
    vi.mocked(getSigningConfig).mockResolvedValue({
      signingKey: "/home/.ssh/signkey",
      signingFormat: "ssh",
      signCommits: true,
    });
    vi.mocked(inquirer.prompt)
      .mockResolvedValueOnce({ proceed: true })
      .mockResolvedValueOnce({ name: "signer", gitName: "John", gitEmail: "john@example.com" });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await initCommand();

    const call = vi.mocked(addProfile).mock.calls[0][0];
    expect(call.signingKey).toBe("/home/.ssh/signkey");
    expect(call.signingFormat).toBe("ssh");
    expect(call.signCommits).toBe(true);
    logSpy.mockRestore();
  });

  it("should create profile without signing when not configured", async () => {
    vi.mocked(getCurrentGitUser).mockResolvedValue({ name: "John", email: "john@example.com" });
    vi.mocked(inquirer.prompt)
      .mockResolvedValueOnce({ proceed: true })
      .mockResolvedValueOnce({ name: "nosign", gitName: "John", gitEmail: "john@example.com" });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await initCommand();

    const call = vi.mocked(addProfile).mock.calls[0][0];
    expect(call.signCommits).toBe(false);
    expect(call.signingKey).toBeUndefined();
    logSpy.mockRestore();
  });

  it("should show no SSH hosts message when none found", async () => {
    vi.mocked(getCurrentGitUser).mockResolvedValue({ name: "User", email: "user@example.com" });
    vi.mocked(inquirer.prompt).mockResolvedValueOnce({ proceed: false });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await initCommand();
    expect(logSpy.mock.calls.some((c) => String(c).includes("No GitHub SSH hosts"))).toBe(true);
    logSpy.mockRestore();
  });

  it("should show no git user message when not configured", async () => {
    // SSH hosts exist but no git user
    const sshMap = new Map<string, any>();
    sshMap.set("github.com-work", {
      hostName: "github.com",
      user: "git",
      identityFile: "~/.ssh/key",
    });
    vi.mocked(parseSSHConfig).mockReturnValue(sshMap);
    vi.mocked(inquirer.prompt).mockResolvedValueOnce({ proceed: false });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await initCommand();
    expect(logSpy.mock.calls.some((c) => String(c).includes("No Git user"))).toBe(true);
    logSpy.mockRestore();
  });

  it("should create profile with no SSH host when none found", async () => {
    vi.mocked(getCurrentGitUser).mockResolvedValue({ name: "John", email: "john@example.com" });
    vi.mocked(inquirer.prompt)
      .mockResolvedValueOnce({ proceed: true })
      .mockResolvedValueOnce({ name: "basic", gitName: "John", gitEmail: "john@example.com" });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await initCommand();

    const call = vi.mocked(addProfile).mock.calls[0][0];
    expect(call.sshHost).toBe("github.com-basic");
    expect(call.sshKeyPath).toBe("");
    logSpy.mockRestore();
  });

  // ========================================
  // Prompt Validators (lines 123-151)
  // ========================================
  describe("prompt validators", () => {
    it("should validate profile name", async () => {
      vi.mocked(getCurrentGitUser).mockResolvedValue({ name: "John", email: "john@example.com" });
      let capturedQuestions: any[] = [];
      vi.mocked(inquirer.prompt)
        .mockResolvedValueOnce({ proceed: true })
        .mockImplementationOnce(async (questions: any) => {
          capturedQuestions = questions;
          return { name: "valid", gitName: "John", gitEmail: "john@example.com" };
        });

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      await initCommand();
      logSpy.mockRestore();

      const nameQ = capturedQuestions.find((q: any) => q.name === "name");
      expect(nameQ).toBeDefined();
      expect(nameQ.validate("")).toBe("Profile name is required");
      expect(nameQ.validate("bad name!")).toContain("letters, numbers");
      vi.mocked(profileExists).mockReturnValue(true);
      expect(nameQ.validate("existing")).toContain("already exists");
      vi.mocked(profileExists).mockReturnValue(false);
      expect(nameQ.validate("valid-name")).toBe(true);
    });

    it("should validate git name", async () => {
      vi.mocked(getCurrentGitUser).mockResolvedValue({ name: "John", email: "john@example.com" });
      let capturedQuestions: any[] = [];
      vi.mocked(inquirer.prompt)
        .mockResolvedValueOnce({ proceed: true })
        .mockImplementationOnce(async (questions: any) => {
          capturedQuestions = questions;
          return { name: "test", gitName: "John", gitEmail: "john@example.com" };
        });

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      await initCommand();
      logSpy.mockRestore();

      const gitNameQ = capturedQuestions.find((q: any) => q.name === "gitName");
      expect(gitNameQ).toBeDefined();
      expect(gitNameQ.validate("")).toBe("Git name is required");
      expect(gitNameQ.validate("  ")).toBe("Git name is required");
      expect(gitNameQ.validate("John")).toBe(true);
    });

    it("should validate git email", async () => {
      vi.mocked(getCurrentGitUser).mockResolvedValue({ name: "John", email: "john@example.com" });
      let capturedQuestions: any[] = [];
      vi.mocked(inquirer.prompt)
        .mockResolvedValueOnce({ proceed: true })
        .mockImplementationOnce(async (questions: any) => {
          capturedQuestions = questions;
          return { name: "test", gitName: "John", gitEmail: "john@example.com" };
        });

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      await initCommand();
      logSpy.mockRestore();

      const emailQ = capturedQuestions.find((q: any) => q.name === "gitEmail");
      expect(emailQ).toBeDefined();
      expect(emailQ.validate("")).toBe("Email is required");
      expect(emailQ.validate("not-an-email")).toContain("valid email");
      expect(emailQ.validate("valid@example.com")).toBe(true);
    });

    it("should have correct defaults when git user is null", async () => {
      vi.mocked(getCurrentGitUser).mockResolvedValue({ name: null, email: null });
      const sshMap = new Map<string, any>();
      sshMap.set("github.com-host", {
        hostName: "github.com",
        user: "git",
        identityFile: "~/.ssh/key",
      });
      vi.mocked(parseSSHConfig).mockReturnValue(sshMap);

      let capturedQuestions: any[] = [];
      vi.mocked(inquirer.prompt)
        .mockResolvedValueOnce({ proceed: true })
        .mockImplementationOnce(async (questions: any) => {
          capturedQuestions = questions;
          return { name: "test", gitName: "User", gitEmail: "u@e.com" };
        });

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      await initCommand();
      logSpy.mockRestore();

      const gitNameQ = capturedQuestions.find((q: any) => q.name === "gitName");
      expect(gitNameQ.default).toBe("");
      const emailQ = capturedQuestions.find((q: any) => q.name === "gitEmail");
      expect(emailQ.default).toBe("");
    });
  });

  it("should detect SSH host where host includes 'github' but hostName is different", async () => {
    vi.mocked(getCurrentGitUser).mockResolvedValue({ name: "User", email: "user@example.com" });
    const sshMap = new Map<string, any>();
    // Non-github entry first (false branch of the if condition)
    sshMap.set("gitlab.com", {
      hostName: "gitlab.com",
      user: "git",
      identityFile: "~/.ssh/gitlab_key",
    });
    // GitHub entry via host.includes("github") (true branch, second condition)
    sshMap.set("my-github-host", {
      hostName: "gh.example.com",
      user: "git",
      identityFile: "~/.ssh/custom_key",
    });
    vi.mocked(parseSSHConfig).mockReturnValue(sshMap);
    vi.mocked(inquirer.prompt).mockResolvedValueOnce({ proceed: false });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await initCommand();
    expect(logSpy.mock.calls.some((c) => String(c).includes("my-github-host"))).toBe(true);
    logSpy.mockRestore();
  });

  it("should display email when name is null (name fallback)", async () => {
    vi.mocked(getCurrentGitUser).mockResolvedValue({ name: null, email: "user@example.com" });
    vi.mocked(inquirer.prompt).mockResolvedValueOnce({ proceed: false });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await initCommand();
    // name should fall back to "(not set)"
    expect(logSpy.mock.calls.some((c) => String(c).includes("(not set)"))).toBe(true);
    expect(logSpy.mock.calls.some((c) => String(c).includes("user@example.com"))).toBe(true);
    logSpy.mockRestore();
  });

  it("should display name only when email is null", async () => {
    vi.mocked(getCurrentGitUser).mockResolvedValue({ name: "John", email: null });
    vi.mocked(inquirer.prompt).mockResolvedValueOnce({ proceed: false });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await initCommand();
    expect(logSpy.mock.calls.some((c) => String(c).includes("(not set)"))).toBe(true);
    logSpy.mockRestore();
  });

  it("should create profile with signing null values", async () => {
    vi.mocked(getCurrentGitUser).mockResolvedValue({ name: "John", email: "john@example.com" });
    vi.mocked(getSigningConfig).mockResolvedValue({
      signingKey: null,
      signingFormat: null,
      signCommits: true,
    });
    vi.mocked(inquirer.prompt)
      .mockResolvedValueOnce({ proceed: true })
      .mockResolvedValueOnce({ name: "sigtest", gitName: "John", gitEmail: "john@example.com" });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await initCommand();
    logSpy.mockRestore();

    const call = vi.mocked(addProfile).mock.calls[0][0];
    expect(call.signingKey).toBeUndefined();
    expect(call.signingFormat).toBeUndefined();
    expect(call.signCommits).toBe(true);
  });
});
