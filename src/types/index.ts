export interface Profile {
  name: string;
  gitName: string;
  gitEmail: string;
  sshKeyPath: string;
  sshHost: string;
  ghToken?: string;
  // Commit signing
  signingKey?: string;
  signingFormat?: "gpg" | "ssh";
  signCommits?: boolean;
  createdAt: string;
}

export interface SwitchEvent {
  from: string | null;
  to: string;
  timestamp: string;
  trigger: "manual" | "auto" | "bind";
}

export interface Config {
  profiles: Profile[];
  activeProfile: string | null;
  bindings: Record<string, string>;
  restrictions: Record<string, string>;
  history: SwitchEvent[];
}

export interface SSHConfig {
  host: string;
  hostName: string;
  user: string;
  identityFile: string;
  identitiesOnly: boolean;
}

export interface ExportData {
  version: string;
  exportedAt: string;
  profiles: Profile[];
}
