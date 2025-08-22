"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useToast } from "@/components/ui/toast";

type Member = { user_id: number; username: string; name?: string | null; role: "owner" | "admin" | "member"; created_at: string };

export default function OrgMembersPage() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug as string;
  const { show } = useToast();
  const [members, setMembers] = useState<Member[]>([]);
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<Member["role"]>("member");

  const load = async () => {
    const data = await api<{ members: Member[] }>(`/api/orgs/${slug}/members`);
    setMembers(data.members);
  };
  useEffect(() => { if (slug) load(); }, [slug]);

  const addOrUpdate = async () => {
    await api(`/api/orgs/${slug}/members`, { method: "POST", body: JSON.stringify({ username, role }) });
    setUsername(""); setRole("member");
    await load();
    show({ title: "Membership updated" });
  };
  const remove = async (u: string) => {
    await api(`/api/orgs/${slug}/members?username=${encodeURIComponent(u)}`, { method: "DELETE" });
    await load();
    show({ title: "Member removed" });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-baseline gap-2">
        <h1 className="text-xl font-semibold">Organization: {slug}</h1>
        <Link className="text-sm underline text-muted-foreground" href={{ pathname: "/orgs" } as any}>Back to orgs</Link>
      </div>
      <Card>
        <CardHeader><CardTitle>Members</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-2 items-center">
            <Input placeholder="username" value={username} onChange={(e) => setUsername(e.target.value)} />
            <select className="border rounded px-2 py-1 text-sm" value={role} onChange={(e) => setRole(e.target.value as any)}>
              <option value="member">member</option>
              <option value="admin">admin</option>
              <option value="owner">owner</option>
            </select>
            <Button onClick={addOrUpdate}>Add / Update</Button>
          </div>
          <ul className="text-sm">
            {members.map(m => (
              <li key={m.user_id} className="flex items-center justify-between border-b py-2">
                <div className="flex flex-col">
                  <span>{m.username}{m.name ? ` (${m.name})` : ''}</span>
                  <span className="text-muted-foreground">role: {m.role}</span>
                </div>
                <Button variant="secondary" onClick={() => remove(m.username)}>Remove</Button>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
