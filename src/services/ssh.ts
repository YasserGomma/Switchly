import { exec } from "child_process";
import { promisify } from "util";
import { readFile, writeFile, access, mkdir, rename } from "fs/promises";
import { homedir } from "os";
import { join } from "path";
import type { SSHConfig } from "../types/index.js";

const execAsync = promisify(exec);

const SSH_DIR = join(homedir(), ".ssh");
const SSH_CONFIG_PATH = join(SSH_DIR, "config");

export async function ensureSSHDir(): Promise<void> {
  try {
    await access(SSH_DIR);
  } catch {
    await mkdir(SSH_DIR, { mode: 0o700 });
  }
}

export async function generateSSHKey(
  email: string,
  profileName: string
): Promise<{ privateKey: string; publicKey: string }> {
  await ensureSSHDir();

  const keyName = `switchly_${profileName}`;
  const privateKeyPath = join(SSH_DIR, keyName);
  const publicKeyPath = `${privateKeyPath}.pub`;

  // Generate ED25519 key (more secure and shorter than RSA)
  await execAsync(
    `ssh-keygen -t ed25519 -C "${email}" -f "${privateKeyPath}" -N ""`
  );

  const publicKey = await readFile(publicKeyPath, "utf-8");

  return {
    privateKey: privateKeyPath,
    publicKey: publicKey.trim(),
  };
}

export async function readSSHConfig(): Promise<string> {
  try {
    return await readFile(SSH_CONFIG_PATH, "utf-8");
  } catch {
    return "";
  }
}

export async function writeSSHConfig(content: string): Promise<void> {
  await ensureSSHDir();
  await writeFile(SSH_CONFIG_PATH, content, { mode: 0o600 });
}

export function parseSSHConfig(content: string): Map<string, SSHConfig> {
  const configs = new Map<string, SSHConfig>();
  const lines = content.split("\n");
  let currentHost: string | null = null;
  let currentConfig: Partial<SSHConfig> = {};

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const match = trimmed.match(/^(\S+)\s+(.+)$/);
    if (!match) continue;

    const [, key, value] = match;
    const keyLower = key.toLowerCase();

    if (keyLower === "host") {
      // Save previous config
      if (currentHost && currentConfig.hostName) {
        configs.set(currentHost, currentConfig as SSHConfig);
      }
      currentHost = value;
      currentConfig = { host: value };
    } else if (currentHost) {
      switch (keyLower) {
        case "hostname":
          currentConfig.hostName = value;
          break;
        case "user":
          currentConfig.user = value;
          break;
        case "identityfile":
          currentConfig.identityFile = value.replace("~", homedir());
          break;
        case "identitiesonly":
          currentConfig.identitiesOnly = value.toLowerCase() === "yes";
          break;
      }
    }
  }

  // Save last config
  if (currentHost && currentConfig.hostName) {
    configs.set(currentHost, currentConfig as SSHConfig);
  }

  return configs;
}

export function formatSSHConfig(config: SSHConfig): string {
  const lines = [
    `Host ${config.host}`,
    `  HostName ${config.hostName}`,
    `  User ${config.user}`,
    `  IdentityFile ${config.identityFile}`,
  ];

  if (config.identitiesOnly) {
    lines.push("  IdentitiesOnly yes");
  }

  return lines.join("\n");
}

export async function addSSHHostConfig(
  profileName: string,
  privateKeyPath: string
): Promise<string> {
  const hostAlias = `github.com-${profileName}`;

  const newConfig: SSHConfig = {
    host: hostAlias,
    hostName: "github.com",
    user: "git",
    identityFile: privateKeyPath,
    identitiesOnly: true,
  };

  let currentContent = await readSSHConfig();
  const configs = parseSSHConfig(currentContent);

  // Check if config already exists
  if (configs.has(hostAlias)) {
    // Update existing config
    const lines = currentContent.split("\n");
    const newLines: string[] = [];
    let skipUntilNextHost = false;

    for (const line of lines) {
      if (line.trim().toLowerCase().startsWith("host ")) {
        if (line.includes(hostAlias)) {
          skipUntilNextHost = true;
          newLines.push(formatSSHConfig(newConfig));
        } else {
          skipUntilNextHost = false;
        }
      }

      if (!skipUntilNextHost) {
        newLines.push(line);
      }
    }

    await writeSSHConfig(newLines.join("\n"));
  } else {
    // Add new config
    const newConfigStr = formatSSHConfig(newConfig);
    const separator = currentContent.trim() ? "\n\n" : "";
    await writeSSHConfig(currentContent.trim() + separator + newConfigStr + "\n");
  }

  return hostAlias;
}

export async function removeSSHHostConfig(profileName: string): Promise<void> {
  const hostAlias = `github.com-${profileName}`;
  const currentContent = await readSSHConfig();
  const lines = currentContent.split("\n");
  const newLines: string[] = [];
  let skipUntilNextHost = false;

  for (const line of lines) {
    if (line.trim().toLowerCase().startsWith("host ")) {
      skipUntilNextHost = line.includes(hostAlias);
    }

    if (!skipUntilNextHost) {
      newLines.push(line);
    }
  }

  await writeSSHConfig(newLines.join("\n"));
}

export async function testSSHConnection(host: string): Promise<boolean> {
  try {
    await execAsync(`ssh -T -o StrictHostKeyChecking=no git@${host} 2>&1`, {
      timeout: 10000,
    });
    return true;
  } catch (error: any) {
    // GitHub returns exit code 1 even on success with message "Hi username!"
    return error.stdout?.includes("Hi ") || error.stderr?.includes("Hi ");
  }
}

export function getSSHKeyPath(profileName: string): string {
  return join(SSH_DIR, `switchly_${profileName}`);
}

export async function sshKeyExists(profileName: string): Promise<boolean> {
  try {
    await access(getSSHKeyPath(profileName));
    return true;
  } catch {
    return false;
  }
}

export async function renameSSHHostConfig(
  oldName: string,
  newName: string
): Promise<void> {
  const oldHost = `github.com-${oldName}`;
  const newHost = `github.com-${newName}`;
  const newKeyPath = `~/.ssh/switchly_${newName}`;

  const currentContent = await readSSHConfig();
  const lines = currentContent.split("\n");
  const newLines: string[] = [];
  let insideOldHost = false;

  for (const line of lines) {
    const trimmed = line.trim().toLowerCase();

    if (trimmed.startsWith("host ")) {
      insideOldHost = line.includes(oldHost);
      if (insideOldHost) {
        newLines.push(`Host ${newHost}`);
        continue;
      }
    }

    if (insideOldHost) {
      if (trimmed.startsWith("identityfile")) {
        newLines.push(`  IdentityFile ${newKeyPath}`);
        continue;
      }
    }

    newLines.push(line);
  }

  await writeSSHConfig(newLines.join("\n"));
}

export async function renameSSHKey(
  oldName: string,
  newName: string
): Promise<void> {
  const oldPath = getSSHKeyPath(oldName);
  const newPath = getSSHKeyPath(newName);

  try {
    await rename(oldPath, newPath);
  } catch {
    // Private key might not exist
  }

  try {
    await rename(`${oldPath}.pub`, `${newPath}.pub`);
  } catch {
    // Public key might not exist
  }
}
