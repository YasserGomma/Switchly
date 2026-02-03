import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../services/store.js", () => ({
  addProfile: vi.fn(),
  profileExists: vi.fn(() => false),
}));

vi.mock("../services/ssh.js", () => ({
  generateSSHKey: vi.fn(),
  addSSHHostConfig: vi.fn(),
  sshKeyExists: vi.fn(() => false),
  getSSHKeyPath: vi.fn(() => "/.ssh/switchly_test"),
}));

vi.mock("../services/gh.js", () => ({
  validateToken: vi.fn(),
}));

vi.mock("../services/git.js", () => ({
  listGPGKeys: vi.fn().mockResolvedValue([]),
  listSSHKeys: vi.fn().mockResolvedValue([]),
}));

vi.mock("../utils/logger.js", () => ({
  log: { title: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock("chalk", () => ({
  default: {
    dim: (s: string) => s,
    cyan: (s: string) => s,
    yellow: (s: string) => s,
  },
}));

vi.mock("ora", () => ({
  default: () => ({
    start: () => ({
      stop: vi.fn(),
      succeed: vi.fn(),
      fail: vi.fn(),
      warn: vi.fn(),
    }),
  }),
}));

vi.mock("inquirer", () => ({
  default: { prompt: vi.fn() },
}));

import { addProfile, profileExists } from "../services/store.js";
import { generateSSHKey, addSSHHostConfig, sshKeyExists, getSSHKeyPath } from "../services/ssh.js";
import { validateToken } from "../services/gh.js";
import { listGPGKeys, listSSHKeys } from "../services/git.js";
import { addCommand } from "../commands/add.js";
import inquirer from "inquirer";
import { log } from "../utils/logger.js";

describe("Add Command", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should add profile with minimal options (skip SSH, gh, signing)", async () => {
    vi.mocked(inquirer.prompt).mockResolvedValue({
      name: "test",
      gitName: "Test User",
      gitEmail: "test@example.com",
      generateSsh: false,
      addGhToken: false,
      setupSigning: false,
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await addCommand({ skipSsh: true, skipGh: true, skipSigning: true });

    expect(addProfile).toHaveBeenCalled();
    const call = vi.mocked(addProfile).mock.calls[0][0];
    expect(call.name).toBe("test");
    expect(call.gitName).toBe("Test User");
    expect(call.gitEmail).toBe("test@example.com");
    expect(call.sshKeyPath).toBe("");
    expect(call.signCommits).toBe(false);
    logSpy.mockRestore();
  });

  it("should generate SSH key when requested", async () => {
    vi.mocked(inquirer.prompt).mockResolvedValue({
      name: "sshuser",
      gitName: "SSH User",
      gitEmail: "ssh@example.com",
      generateSsh: true,
      addGhToken: false,
      setupSigning: false,
    });
    vi.mocked(sshKeyExists).mockResolvedValue(false);
    vi.mocked(generateSSHKey).mockResolvedValue({
      privateKey: "/home/.ssh/switchly_sshuser",
      publicKey: "ssh-ed25519 AAAAC3...",
    });
    vi.mocked(addSSHHostConfig).mockResolvedValue("github.com-sshuser");

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await addCommand({});

    expect(generateSSHKey).toHaveBeenCalledWith("ssh@example.com", "sshuser");
    expect(addSSHHostConfig).toHaveBeenCalled();

    const call = vi.mocked(addProfile).mock.calls[0][0];
    expect(call.sshKeyPath).toBe("/home/.ssh/switchly_sshuser");
    expect(call.sshHost).toBe("github.com-sshuser");
    logSpy.mockRestore();
  });

  it("should warn when SSH key already exists", async () => {
    vi.mocked(inquirer.prompt).mockResolvedValue({
      name: "existing",
      gitName: "User",
      gitEmail: "e@example.com",
      generateSsh: true,
      addGhToken: false,
      setupSigning: false,
    });
    vi.mocked(sshKeyExists).mockResolvedValue(true);
    vi.mocked(addSSHHostConfig).mockResolvedValue("github.com-existing");

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await addCommand({});

    expect(generateSSHKey).not.toHaveBeenCalled();
    expect(addProfile).toHaveBeenCalled();
    logSpy.mockRestore();
  });

  it("should handle SSH key generation failure", async () => {
    vi.mocked(inquirer.prompt).mockResolvedValue({
      name: "fail",
      gitName: "Fail",
      gitEmail: "fail@example.com",
      generateSsh: true,
      addGhToken: false,
      setupSigning: false,
    });
    vi.mocked(sshKeyExists).mockResolvedValue(false);
    vi.mocked(generateSSHKey).mockRejectedValue(new Error("ssh-keygen failed"));

    await addCommand({});

    expect(log.error).toHaveBeenCalledWith("ssh-keygen failed");
    expect(addProfile).not.toHaveBeenCalled();
  });

  it("should set signing key from __generated__", async () => {
    vi.mocked(inquirer.prompt).mockResolvedValue({
      name: "signer",
      gitName: "Signer",
      gitEmail: "s@example.com",
      generateSsh: true,
      addGhToken: false,
      setupSigning: true,
      signingFormat: "ssh",
      signingKeyChoice: "__generated__",
    });
    vi.mocked(sshKeyExists).mockResolvedValue(false);
    vi.mocked(generateSSHKey).mockResolvedValue({
      privateKey: "/home/.ssh/switchly_signer",
      publicKey: "ssh-ed25519 AAAAC3...",
    });
    vi.mocked(addSSHHostConfig).mockResolvedValue("github.com-signer");

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await addCommand({});

    const call = vi.mocked(addProfile).mock.calls[0][0];
    expect(call.signingKey).toBe("/home/.ssh/switchly_signer");
    expect(call.signingFormat).toBe("ssh");
    expect(call.signCommits).toBe(true);
    logSpy.mockRestore();
  });

  it("should use getSSHKeyPath for __generated__ when no sshKeyPath", async () => {
    vi.mocked(inquirer.prompt).mockResolvedValue({
      name: "nossh",
      gitName: "NoSSH",
      gitEmail: "n@example.com",
      generateSsh: false,
      addGhToken: false,
      setupSigning: true,
      signingFormat: "ssh",
      signingKeyChoice: "__generated__",
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await addCommand({ skipSsh: true });

    const call = vi.mocked(addProfile).mock.calls[0][0];
    expect(call.signingKey).toBe("/.ssh/switchly_test");
    expect(getSSHKeyPath).toHaveBeenCalled();
    logSpy.mockRestore();
  });

  it("should set signing key from manual input", async () => {
    vi.mocked(inquirer.prompt).mockResolvedValue({
      name: "manual",
      gitName: "Manual",
      gitEmail: "m@example.com",
      generateSsh: false,
      addGhToken: false,
      setupSigning: true,
      signingFormat: "gpg",
      signingKeyChoice: "__manual__",
      signingKeyManual: "ABCD1234",
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await addCommand({ skipSsh: true });

    const call = vi.mocked(addProfile).mock.calls[0][0];
    expect(call.signingKey).toBe("ABCD1234");
    expect(call.signingFormat).toBe("gpg");
    expect(call.signCommits).toBe(true);
    logSpy.mockRestore();
  });

  it("should set signing key from list selection", async () => {
    vi.mocked(inquirer.prompt).mockResolvedValue({
      name: "listed",
      gitName: "Listed",
      gitEmail: "l@example.com",
      generateSsh: false,
      addGhToken: false,
      setupSigning: true,
      signingFormat: "ssh",
      signingKeyChoice: "/home/.ssh/id_ed25519.pub",
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await addCommand({ skipSsh: true });

    const call = vi.mocked(addProfile).mock.calls[0][0];
    expect(call.signingKey).toBe("/home/.ssh/id_ed25519.pub");
    logSpy.mockRestore();
  });

  it("should store ghToken when provided", async () => {
    vi.mocked(inquirer.prompt).mockResolvedValue({
      name: "ghuser",
      gitName: "GH User",
      gitEmail: "gh@example.com",
      generateSsh: false,
      addGhToken: true,
      ghToken: "ghp_test123",
      setupSigning: false,
    });

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await addCommand({ skipSsh: true });

    const call = vi.mocked(addProfile).mock.calls[0][0];
    expect(call.ghToken).toBe("ghp_test123");
    logSpy.mockRestore();
  });

  it("should show SSH clone hint when sshHost is set", async () => {
    vi.mocked(inquirer.prompt).mockResolvedValue({
      name: "withssh",
      gitName: "SSH",
      gitEmail: "s@example.com",
      generateSsh: true,
      addGhToken: false,
      setupSigning: false,
    });
    vi.mocked(sshKeyExists).mockResolvedValue(false);
    vi.mocked(generateSSHKey).mockResolvedValue({
      privateKey: "/home/.ssh/switchly_withssh",
      publicKey: "ssh-ed25519 AAAAC3...",
    });
    vi.mocked(addSSHHostConfig).mockResolvedValue("github.com-withssh");

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await addCommand({});

    expect(logSpy.mock.calls.some((c) => String(c).includes("git clone git@github.com-withssh"))).toBe(true);
    logSpy.mockRestore();
  });

  // ========================================
  // Validator and when() callback tests
  // ========================================
  describe("prompt validators", () => {
    it("should validate profile name - empty, invalid chars, already exists", async () => {
      let capturedQuestions: any[] = [];
      vi.mocked(inquirer.prompt).mockImplementation(async (questions: any) => {
        capturedQuestions = questions;
        return {
          name: "valid",
          gitName: "User",
          gitEmail: "u@example.com",
          generateSsh: false,
          addGhToken: false,
          setupSigning: false,
        };
      });

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      await addCommand({});
      logSpy.mockRestore();

      const nameQ = capturedQuestions.find((q: any) => q.name === "name");
      expect(nameQ.validate("")).toBe("Profile name is required");
      expect(nameQ.validate("  ")).toBe("Profile name is required");
      expect(nameQ.validate("bad name!")).toContain("letters, numbers");
      vi.mocked(profileExists).mockReturnValue(true);
      expect(nameQ.validate("taken")).toContain("already exists");
      vi.mocked(profileExists).mockReturnValue(false);
      expect(nameQ.validate("good-name")).toBe(true);
    });

    it("should validate gitName - empty", async () => {
      let capturedQuestions: any[] = [];
      vi.mocked(inquirer.prompt).mockImplementation(async (questions: any) => {
        capturedQuestions = questions;
        return {
          name: "test",
          gitName: "User",
          gitEmail: "u@example.com",
          generateSsh: false,
          addGhToken: false,
          setupSigning: false,
        };
      });

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      await addCommand({});
      logSpy.mockRestore();

      const gitNameQ = capturedQuestions.find((q: any) => q.name === "gitName");
      expect(gitNameQ.validate("")).toBe("Git name is required");
      expect(gitNameQ.validate("  ")).toBe("Git name is required");
      expect(gitNameQ.validate("Valid Name")).toBe(true);
    });

    it("should validate gitEmail - empty, invalid format", async () => {
      let capturedQuestions: any[] = [];
      vi.mocked(inquirer.prompt).mockImplementation(async (questions: any) => {
        capturedQuestions = questions;
        return {
          name: "test",
          gitName: "User",
          gitEmail: "u@example.com",
          generateSsh: false,
          addGhToken: false,
          setupSigning: false,
        };
      });

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      await addCommand({});
      logSpy.mockRestore();

      const emailQ = capturedQuestions.find((q: any) => q.name === "gitEmail");
      expect(emailQ.validate("")).toBe("Email is required");
      expect(emailQ.validate("not-an-email")).toContain("valid email");
      expect(emailQ.validate("good@email.com")).toBe(true);
    });

    it("should validate ghToken - empty, invalid, valid", async () => {
      let capturedQuestions: any[] = [];
      vi.mocked(inquirer.prompt).mockImplementation(async (questions: any) => {
        capturedQuestions = questions;
        return {
          name: "test",
          gitName: "User",
          gitEmail: "u@example.com",
          generateSsh: false,
          addGhToken: true,
          ghToken: "ghp_valid",
          setupSigning: false,
        };
      });

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      await addCommand({});
      logSpy.mockRestore();

      const tokenQ = capturedQuestions.find((q: any) => q.name === "ghToken");

      // Test empty
      expect(await tokenQ.validate("")).toBe("Token is required");
      expect(await tokenQ.validate("  ")).toBe("Token is required");

      // Test invalid
      vi.mocked(validateToken).mockResolvedValue({ valid: false, user: null, scopes: [] });
      expect(await tokenQ.validate("bad_token")).toContain("Invalid token");

      // Test valid
      vi.mocked(validateToken).mockResolvedValue({ valid: true, user: "octocat", scopes: [] });
      expect(await tokenQ.validate("ghp_good")).toBe(true);
    });

    it("should validate signingKeyManual - empty", async () => {
      let capturedQuestions: any[] = [];
      vi.mocked(inquirer.prompt).mockImplementation(async (questions: any) => {
        capturedQuestions = questions;
        return {
          name: "test",
          gitName: "User",
          gitEmail: "u@example.com",
          generateSsh: false,
          addGhToken: false,
          setupSigning: true,
          signingFormat: "gpg",
          signingKeyChoice: "__manual__",
          signingKeyManual: "KEY123",
        };
      });

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      await addCommand({});
      logSpy.mockRestore();

      const manualQ = capturedQuestions.find((q: any) => q.name === "signingKeyManual");
      expect(manualQ.validate("")).toBe("Signing key is required");
      expect(manualQ.validate("  ")).toBe("Signing key is required");
      expect(manualQ.validate("KEY")).toBe(true);
    });

    it("should test when() conditions for conditional prompts", async () => {
      let capturedQuestions: any[] = [];
      vi.mocked(inquirer.prompt).mockImplementation(async (questions: any) => {
        capturedQuestions = questions;
        return {
          name: "test",
          gitName: "User",
          gitEmail: "u@example.com",
          generateSsh: false,
          addGhToken: false,
          setupSigning: false,
        };
      });

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      await addCommand({});
      logSpy.mockRestore();

      // ghToken when: ans.addGhToken
      const ghTokenQ = capturedQuestions.find((q: any) => q.name === "ghToken");
      expect(ghTokenQ.when({ addGhToken: true })).toBe(true);
      expect(ghTokenQ.when({ addGhToken: false })).toBe(false);

      // signingFormat when: ans.setupSigning
      const sigFormatQ = capturedQuestions.find((q: any) => q.name === "signingFormat");
      expect(sigFormatQ.when({ setupSigning: true })).toBe(true);
      expect(sigFormatQ.when({ setupSigning: false })).toBe(false);

      // signingKeyChoice when: ans.setupSigning
      const sigKeyQ = capturedQuestions.find((q: any) => q.name === "signingKeyChoice");
      expect(sigKeyQ.when({ setupSigning: true })).toBe(true);
      expect(sigKeyQ.when({ setupSigning: false })).toBe(false);

      // signingKeyManual when: ans.signingKeyChoice === "__manual__"
      const manualQ = capturedQuestions.find((q: any) => q.name === "signingKeyManual");
      expect(manualQ.when({ signingKeyChoice: "__manual__" })).toBe(true);
      expect(manualQ.when({ signingKeyChoice: "other" })).toBe(false);
    });

    it("should test signingKeyChoice choices builder for SSH keys", async () => {
      vi.mocked(listSSHKeys).mockResolvedValue(["/home/.ssh/id_ed25519.pub"]);

      let capturedQuestions: any[] = [];
      vi.mocked(inquirer.prompt).mockImplementation(async (questions: any) => {
        capturedQuestions = questions;
        return {
          name: "test",
          gitName: "User",
          gitEmail: "u@example.com",
          generateSsh: true,
          addGhToken: false,
          setupSigning: true,
          signingFormat: "ssh",
          signingKeyChoice: "/home/.ssh/id_ed25519.pub",
        };
      });

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      vi.mocked(sshKeyExists).mockResolvedValue(false);
      vi.mocked(generateSSHKey).mockResolvedValue({ privateKey: "/home/.ssh/switchly_test", publicKey: "ssh-ed25519 AAAA" });
      vi.mocked(addSSHHostConfig).mockResolvedValue("github.com-test");
      await addCommand({});
      logSpy.mockRestore();

      const sigKeyQ = capturedQuestions.find((q: any) => q.name === "signingKeyChoice");

      // SSH format with generateSsh
      const sshChoices = await sigKeyQ.choices({ signingFormat: "ssh", generateSsh: true });
      expect(sshChoices.some((c: any) => c.value === "__generated__")).toBe(true);
      expect(sshChoices.some((c: any) => c.value === "/home/.ssh/id_ed25519.pub")).toBe(true);
      expect(sshChoices.some((c: any) => c.value === "__manual__")).toBe(true);

      // SSH format without generateSsh
      const sshChoices2 = await sigKeyQ.choices({ signingFormat: "ssh", generateSsh: false });
      expect(sshChoices2.some((c: any) => c.value === "__generated__")).toBe(false);
    });

    it("should test signingKeyChoice choices builder for GPG keys", async () => {
      vi.mocked(listGPGKeys).mockResolvedValue(["ABC123DEF456"]);

      let capturedQuestions: any[] = [];
      vi.mocked(inquirer.prompt).mockImplementation(async (questions: any) => {
        capturedQuestions = questions;
        return {
          name: "test",
          gitName: "User",
          gitEmail: "u@example.com",
          generateSsh: false,
          addGhToken: false,
          setupSigning: true,
          signingFormat: "gpg",
          signingKeyChoice: "ABC123DEF456",
        };
      });

      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      await addCommand({ skipSsh: true });
      logSpy.mockRestore();

      const sigKeyQ = capturedQuestions.find((q: any) => q.name === "signingKeyChoice");

      const gpgChoices = await sigKeyQ.choices({ signingFormat: "gpg" });
      expect(gpgChoices.some((c: any) => c.value === "ABC123DEF456")).toBe(true);
      expect(gpgChoices.some((c: any) => c.value === "__manual__")).toBe(true);
    });
  });
});
