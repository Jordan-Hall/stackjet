"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { api, useAuth } from "@/lib";
import { CopyButton } from "@/components/ui/copy-button";

export default function ReposPage() {
  const { user } = useAuth();
  const [repos, setRepos] = useState<any[]>([]);
  const [name, setName] = useState("");
  const [orgs, setOrgs] = useState<any[]>([]);
  const [owner, setOwner] = useState<string>("");

  const load = async () => {
    const data = await api<{ repos: any[] }>("/api/repos");
    setRepos(data.repos);
    const o = await api<{ orgs: any[] }>("/api/orgs");
    setOrgs(o.orgs);
    if (!owner && user) setOwner(user.username);
  };
  useEffect(() => { load(); }, []);

  const create = async () => {
    if (!name || !owner) return;
    await api("/api/repos", { method: "POST", body: JSON.stringify({ name, owner }) });
    setName("");
    await load();
  };

  const baseUrl = (typeof window !== 'undefined' ? window.location.origin : (process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000'));
  const fresh = `# create remote repo above, then:\nSTACKJET clone ${baseUrl}/${owner || '<owner>'}/${name || 'my-repo'} --token <PAT> --user <your-user>`;
  const existing = `# in existing project root\nSTACKJET login --url ${baseUrl} --token <PAT> --user <your-user>\nSTACKJET snapshot\nSTACKJET remote push`;
  const pull = `STACKJET clone ${baseUrl}/${owner || '<owner>'}/${name || 'repo'} --token <PAT> --user <your-user>`;

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">Repositories</h1>
      <Card>
        <CardHeader><CardTitle>Create repository</CardTitle></CardHeader>
        <CardContent className="flex flex-wrap gap-2 items-center">
          <select className="border rounded px-2 py-1 text-sm" value={owner} onChange={(e) => setOwner(e.target.value)}>
            <option value="" disabled>owner</option>
            {user && <option value={user.username}>{user.username}</option>}
            {orgs.map((o) => (
              <option key={o.id} value={o.slug}>{o.slug}</option>
            ))}
          </select>
          <span className="text-muted-foreground">/</span>
            <Input placeholder="repo-name" value={name} onChange={(e) => setName(e.target.value)} className="w-48" />
          <Button onClick={create} disabled={!name || !owner}>Create</Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>CLI help</CardTitle></CardHeader>
        <CardContent className="grid md:grid-cols-3 gap-4 text-xs font-mono">
          <Snippet title="New (empty)" code={fresh} />
          <Snippet title="Existing project" code={existing} />
          <Snippet title="Clone (pull)" code={pull} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Your repositories</CardTitle></CardHeader>
        <CardContent>
          <ul className="text-sm">
            {repos.map((r) => (
              <li key={r.id} className="flex justify-between border-b py-2">
                <Link href={`/repos/${r.owner_slug}/${r.name}`} className="underline">{r.owner_slug}/{r.name}</Link>
                <span className="text-muted-foreground">{r.visibility}</span>
              </li>
            ))}
            {repos.length === 0 && <li className="text-muted-foreground">(none yet)</li>}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

function Snippet({ title, code }: { title: string; code: string }) {
  return (
    <div className="space-y-1">
      <p className="font-medium flex items-center justify-between">
        <span>{title}</span>
        <CopyButton value={code} />
      </p>
      <pre className="bg-muted rounded p-2 overflow-auto whitespace-pre-wrap"><code>{code}</code></pre>
    </div>
  );
}
