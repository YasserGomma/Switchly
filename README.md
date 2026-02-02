npm login
# Switchly

A CLI tool to easily switch between multiple GitHub accounts. Manage SSH keys, Git configuration, and GitHub CLI authentication all in one place.

## Installation

```bash
npm install -g switchly
```

## Features

- **Profile Management**: Create and manage multiple GitHub profiles
- **SSH Key Generation**: Automatically generate and configure SSH keys per profile
- **Git Config Switching**: Seamlessly switch `user.name` and `user.email`
- **GitHub CLI Integration**: Switch `gh` CLI authentication between accounts
- **Commit Signing**: Configure different signing keys per profile (GPG/SSH)

## Usage

### Add a new profile

```bash
switchly add
```

This will interactively prompt you for:
- Profile name (e.g., "personal", "work")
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

### Switch to a profile

```bash
switchly use personal
# or
switchly use  # Interactive selection
```

### Check current status

```bash
switchly status
switchly status -v  # Verbose, includes SSH test
```

### List SSH keys

```bash
switchly keys
```

### Remove a profile

```bash
switchly remove personal
switchly rm personal -f  # Skip confirmation
```

## How It Works

### SSH Keys

When you add a profile, Switchly can generate a new SSH key and configure `~/.ssh/config` with a host alias:

```
Host github.com-personal
  HostName github.com
  User git
  IdentityFile ~/.ssh/switchly_personal
  IdentitiesOnly yes
```

When cloning repos with this profile, use:
```bash
git clone git@github.com-personal:username/repo.git
```

### Git Config

When switching profiles, Switchly updates your global Git configuration:
```bash
git config --global user.name "Your Name"
git config --global user.email "your@email.com"
```

### Commit Signing

Switchly can configure different signing keys per profile:
- SSH signing (recommended for GitHub)
- GPG signing

### GitHub CLI

If you provide a Personal Access Token, Switchly will switch `gh` CLI authentication when you switch profiles.

## Requirements

- Node.js >= 18
- Git
- SSH (for key generation)
- GitHub CLI (optional, for `gh` auth switching)

## License

MIT
