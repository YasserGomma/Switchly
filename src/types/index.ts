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

export interface Config {
  profiles: Profile[];
  activeProfile: string | null;
}

export interface SSHConfig {
  host: string;
  hostName: string;
  user: string;
  identityFile: string;
  identitiesOnly: boolean;
}
