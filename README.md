# Switchly

[![npm version](https://img.shields.io/npm/v/switchly.svg)](https://www.npmjs.com/package/switchly)
[![Node.js](https://img.shields.io/node/v/switchly)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Switch between multiple GitHub accounts in one command.** Manage SSH keys, Git config, and GitHub CLI auth from a single CLI—no more editing `~/.ssh/config` or juggling credentials by hand.

```bash
npm install -g switchly
switchly add    # Add personal & work profiles
switchly use personal   # or switchly use work
```

---

## Table of Contents

- [Features](#features)
- [Requirements](#requirements)
- [Installation](#installation)
- [Quick Start](#quick-start)
- [Usage](#usage)
- [How It Works](#how-it-works)
- [Example Workflow](#example-workflow)
- [Troubleshooting](#troubleshooting)
- [License](#license)

---

## Features

| Feature | Description |
|--------|-------------|
| **Profile management** | Add, list, switch, and remove profiles (e.g. `personal`, `work`) |
| **SSH key generation** | Generate and wire up SSH keys per profile with `~/.ssh/config` |
| **Git config** | Switch global `user.name` and `user.email` when you switch profiles |
| **GitHub CLI** | Use different `gh` auth per profile (optional PAT) |
| **Commit signing** | Attach different signing keys (SSH or GPG) per profile |

---

## Requirements

- **Node.js** ≥ 18
- **Git**
- **SSH** (for key generation)
- **GitHub CLI** (optional, for `gh auth` switching)

---

## Installation

```bash
npm install -g switchly
```

Verify:

```bash
switchly --version
```

---

## Quick Start

1. **Add your first profile** (e.g. personal):

   ```bash
   switchly add
   ```

   You’ll be prompted for profile name, Git name/email, and optionally SSH key generation and GitHub CLI token.

2. **Add another profile** (e.g. work) with `switchly add` again.

3. **Switch**:

   ```bash
   switchly use personal
   # or
   switchly use work
   ```

   Or run `switchly use` with no arguments for an interactive list.

4. **Clone with a profile** (using the SSH host alias):

   ```bash
   git clone git@github.com-personal:username/repo.git
   ```

---

## Usage

### Add a profile

```bash
switchly add
```

Prompts for:

- Profile name (e.g. `personal`, `work`)
- Git username and email
- SSH key generation (optional)
- GitHub CLI token (optional)
- Commit signing key (optional)

### List profiles

```bash
switchly list
# or
switchly ls
```

Example output:

```
GitHub Profiles

● personal
    Name:  YasserGomma
    Email: yassergomma204@gmail.com
    SSH:   github.com-personal

○ work
    Name:  YasserGommaMostafa
    Email: yasser@company.com
    SSH:   github.com-work
```

### Switch profile

```bash
switchly use personal
# or interactive:
switchly use
```

### Check current status

```bash
switchly status
switchly status -v   # Verbose (includes SSH test)
```

### List SSH keys

```bash
switchly keys
```

### Remove a profile

```bash
switchly remove personal
switchly rm personal -f   # Skip confirmation
```

---

## How It Works

### SSH keys

For each profile, Switchly can create an SSH key and add a block to `~/.ssh/config`:

```
Host github.com-personal
  HostName github.com
  User git
  IdentityFile ~/.ssh/switchly_personal
  IdentitiesOnly yes
```

Use the host alias when cloning:

```bash
git clone git@github.com-personal:owner/repo.git
```

### Git config

On `switchly use <profile>`, global Git config is updated:

```bash
git config --global user.name "Your Name"
git config --global user.email "your@email.com"
```

### GitHub CLI

If you store a Personal Access Token for a profile, Switchly switches `gh` to that account when you switch profiles.

### Commit signing

You can set a different signing key (SSH or GPG) per profile so commits use the right identity.

---

## Example Workflow

```bash
# Morning: switch to work
switchly use work
git clone git@github.com-work:company/repo.git
cd repo && git pull

# Evening: switch to personal
switchly use personal
git push   # Uses personal SSH + git config
```

---

## Troubleshooting

| Issue | What to try |
|-------|--------------|
| **`Permission denied (publickey)`** | Run `switchly keys` and add the listed public key to the right GitHub account under Settings → SSH and GPG keys. |
| **Wrong Git user on commits** | Run `switchly status` and `switchly use <profile>` so the active profile matches the repo. |
| **`gh` still uses old account** | Re-add the profile with `switchly add` and enter a valid PAT, or run `gh auth login` for that account. |
| **Host alias not found** | Ensure you use the host from `switchly list` (e.g. `github.com-personal`) in clone URLs: `git@github.com-personal:user/repo.git`. |

---

## License

MIT © [Yasser Gomma](https://github.com/YasserGomma)
