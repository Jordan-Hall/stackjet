import Link from "next/link";

export default function DashboardPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Dashboard</h1>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-lg border p-4">
          <h2 className="font-medium mb-2">Repositories</h2>
          <p className="text-sm text-muted-foreground">Create or browse repositories</p>
          <div className="mt-3">
            <Link className="underline" href={"/repos" as any}>View repos</Link>
          </div>
        </div>
        <div className="rounded-lg border p-4">
          <h2 className="font-medium mb-2">Settings</h2>
          <p className="text-sm text-muted-foreground">Manage 2FA, tokens, and SSH keys</p>
          <div className="mt-3">
            <Link className="underline" href={"/settings" as any}>Go to settings</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
