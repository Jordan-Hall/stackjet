# StackJet Hub (UI + Auth + API)

This app provides a GitHub/GitLab-like UI and auth layer for StackJet, built with Next.js and shadcn/ui.

Data storage
- Default location (cross-platform, no native deps):
  - Windows: %LOCALAPPDATA%\StackJet\Hub\db.json (fallback %APPDATA% if needed)
  - Linux: $XDG_DATA_HOME/stackjet-hub/db.json (fallback ~/.local/share/stackjet-hub/db.json)
- Override with environment variable: STACKJET_HUB_DATA_DIR
- First run migrates from project-local ./.data/db.json if found.

Auth features
- Users: register, login, logout, current session
- Sessions via httpOnly cookie (sj_session)
- Personal Access Tokens (hashed; only shown once on creation)
- SSH keys (fingerprint dedupe)
- Orgs + memberships (owner/admin/member)
- TOTP 2FA with recovery codes (initiate, verify, disable, reset)
- Repo and branch-level ACLs, collaborators, and branch rules

UI pages
- Public: / (home), /login, /register
- App: /app (dashboard), /repos, /repos/[owner]/[name], /orgs, /settings (2FA, PATs, SSH keys)

Pull Requests (lightweight)
- Create from repo page (Pull Requests tab): specify source_branch, optional target (default main), title, description
- Diff summary captured at creation via CLI diff (truncated)
- Actions: merge (marks merged), close (without merge)
- Stored in db.json under pull_requests; statuses: open | merged | closed
  - Merge/close change status + timestamps; no automatic fast-forward/push performed (out-of-band via CLI)
  - Future enhancement: perform auto-merge snapshot/push when merging

API endpoints (App Router)
- POST /api/auth/register { email, username, name?, password }
- POST /api/auth/login { identifier, password }
- DELETE /api/auth/login
- GET /api/auth/me
- GET /api/pats; POST /api/pats { name, scopes?, daysValid? }
- GET /api/ssh-keys; POST /api/ssh-keys { name, publicKey }
- GET /api/orgs; POST /api/orgs { slug, name }
- GET /api/repos/[owner]/[name]/pulls (list PRs)
- POST /api/repos/[owner]/[name]/pulls { source_branch, target_branch?, title, description? }
- GET /api/repos/[owner]/[name]/pulls/[id]
- POST /api/repos/[owner]/[name]/pulls/[id] { action: 'merge' | 'close' }

StackJet CLI integration
- API calls the monorepo CLI via child_process spawn.
- Configure with env STACKJET_CLI_PATH to the TS file path of the CLI.

Dev
- Start: npm run dev (http://localhost:3000)
- Node 18+ required

Security notes
- Passwords hashed with scrypt
- Cookies: httpOnly + SameSite=Lax
- Tokens stored as SHA-256 hashes; response shows token string once

Next steps
- Email verification, password reset, and TOTP 2FA endpoints
- Enforce repo/org ACL on StackJet routes
