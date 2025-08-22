"use client";
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { api } from "@/lib/api";

export default function OrgsPage() {
  const [orgs, setOrgs] = useState<any[]>([]);
  const [name, setName] = useState("");

  const load = async () => {
    const data = await api<{ orgs: any[] }>("/api/orgs");
    setOrgs(data.orgs);
  };
  useEffect(() => { load(); }, []);

  const create = async () => {
    const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);
    await api("/api/orgs", { method: "POST", body: JSON.stringify({ name, slug }) });
    setName("");
    await load();
  };

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">Organizations</h1>
      <Card>
        <CardHeader><CardTitle>Create organization</CardTitle></CardHeader>
        <CardContent className="flex gap-2">
          <Input placeholder="Org name" value={name} onChange={(e) => setName(e.target.value)} />
          <Button onClick={create}>Create</Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Your orgs</CardTitle></CardHeader>
        <CardContent>
          <ul className="text-sm">
            {orgs.map((o) => (
              <li key={o.org_id} className="flex justify-between border-b py-2">
                <Link className="underline" href={`/orgs/${o.org_slug}`}>{o.org_name}</Link>
                <span className="text-muted-foreground">{o.org_slug}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
