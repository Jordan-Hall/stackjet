import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function HomePage() {
  return (
    <main className="px-6 py-10 max-w-5xl mx-auto space-y-10">
      {/* Hero */}
      <section className="space-y-4">
        <h1 className="text-3xl md:text-4xl font-bold tracking-tight">StackJet Hub</h1>
        <p className="text-base md:text-lg text-muted-foreground max-w-3xl">
          A modern, lightweight code hosting UI powered by StackJet — an AI‑native source control system.
          This is not Git; it’s StackJet under the hood (repos, refs, push/pull, ACLs) exposed through a familiar web UI.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Link href="/register" className="inline-flex items-center rounded-md bg-foreground px-4 py-2 text-background hover:opacity-90">Create account</Link>
          <Link href="/login" className="inline-flex items-center rounded-md border px-4 py-2 hover:bg-muted">Sign in</Link>
          <Link href="/app" className="inline-flex items-center rounded-md px-4 py-2 underline">Open app</Link>
        </div>
        <p className="text-xs text-muted-foreground">
          Source control: <span className="font-medium">StackJet</span>. You’ll use the StackJet CLI to push/pull; Hub handles auth, orgs, repos, and permissions.
        </p>
      </section>

      {/* What is StackJet */}
      <section className="grid md:grid-cols-3 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>AI‑native VCS</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            StackJet is a version control system designed for AI workflows and rich code operations.
            Hub wraps it with a simple UI for common hosting tasks.
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Repos, Orgs, ACLs</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Create user/org repos, manage collaborators and branch rules, and control who can push.
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Auth + Security</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Sessions with 2FA (TOTP + recovery codes), Personal Access Tokens, and SSH key support for CLI operations.
          </CardContent>
        </Card>
      </section>

      {/* Get started */}
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Get started</h2>
        <ol className="list-decimal list-inside space-y-2 text-sm text-muted-foreground">
          <li>
            <span className="text-foreground">Create an account</span> → then sign in.
          </li>
          <li>
            Go to <Link className="underline" href="/orgs">Orgs</Link> or <Link className="underline" href="/repos">Repos</Link> to create your first repository.
          </li>
          <li>
            In <Link className="underline" href="/settings">Settings</Link>, add an SSH key or create a PAT for the CLI.
          </li>
          <li>
            Use the StackJet CLI to <span className="text-foreground">push</span>/<span className="text-foreground">pull</span> your code and manage refs.
          </li>
        </ol>
        <div className="text-xs text-muted-foreground">
          Tip: the Hub’s StackJet APIs are available under <code className="px-1 py-0.5 rounded bg-muted">/api/stackjet</code> (refs, remote push/pull, snapshots) with access control applied.
        </div>
      </section>

      {/* CLI quick start */}
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">CLI quick start</h2>
        <p className="text-sm text-muted-foreground">
          Use the StackJet CLI to work with repos locally. Configure a Hub origin, authenticate with a Personal Access Token (PAT), then push/pull.
        </p>
        <div className="grid md:grid-cols-2 gap-4">
          <Card>
            <CardHeader>
              <CardTitle>1) Configure origin + login</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-muted-foreground">PowerShell examples (Windows):</p>
              <pre className="rounded bg-muted p-3 text-xs overflow-auto"><code>
# point CLI to your Hub
STACKJET origin add --id hub --url http://localhost:3000
STACKJET origin use --id hub

# create a PAT in Hub → Settings → Personal Access Tokens
# then login the CLI with your PAT
$token = "&lt;paste-your-PAT&gt;"
$user = "&lt;your-username&gt;"  # optional
STACKJET auth login --origin hub --user $user --token $token
              </code></pre>
              <p className="text-xs text-muted-foreground">
                Working in this monorepo? You can run the local CLI via Bun, e.g.:
              </p>
              <pre className="rounded bg-muted p-3 text-xs overflow-auto"><code>
bun aivc/src/stackjet/cli.ts origin add --id hub --url http://localhost:3000
              </code></pre>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>2) Snapshot, push, pull</CardTitle>
            </CardHeader>
            <CardContent>
              <pre className="rounded bg-muted p-3 text-xs overflow-auto"><code>
# initialize (once per repo)
STACKJET init

# capture your working tree as a snapshot
STACKJET snapshot

# push to the active origin (Hub)
STACKJET remote push

# pull from Hub
STACKJET remote pull
              </code></pre>
              <p className="text-xs text-muted-foreground pt-2">
                Need SSH instead of PAT? Add a key in Settings → SSH Keys and configure your local agent.
              </p>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Quick links */}
      <section className="grid sm:grid-cols-3 gap-3">
        <Link href="/repos" className="rounded-md border p-4 hover:bg-muted">
          <div className="font-medium">Browse repositories</div>
          <div className="text-xs text-muted-foreground">View and create repos for your user or orgs</div>
        </Link>
        <Link href="/orgs" className="rounded-md border p-4 hover:bg-muted">
          <div className="font-medium">Manage organizations</div>
          <div className="text-xs text-muted-foreground">Create orgs and manage members & roles</div>
        </Link>
        <Link href="/settings" className="rounded-md border p-4 hover:bg-muted">
          <div className="font-medium">Security settings</div>
          <div className="text-xs text-muted-foreground">2FA, PATs, and SSH keys for CLI access</div>
        </Link>
      </section>
    </main>
  );
}
