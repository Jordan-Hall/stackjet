"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { api } from "@/lib/api";
import { useAuth } from "@/lib";

export default function LoginPage() {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const { refresh } = useAuth();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ identifier, password, totp_code: totpCode || undefined, recovery_code: recoveryCode || undefined }),
      });
  await refresh();
  router.push("/app");
    } catch (e: any) {
      setError(e.message);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Sign in</CardTitle>
          <CardDescription>Use your username or email</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={submit}>
            <div className="space-y-2">
              <Label htmlFor="id">Username or Email</Label>
              <Input id="id" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pw">Password</Label>
              <Input id="pw" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="totp">TOTP (if enabled)</Label>
                <Input id="totp" placeholder="123456" value={totpCode} onChange={(e) => setTotpCode(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="recovery">Recovery code</Label>
                <Input id="recovery" placeholder="abcdef1234" value={recoveryCode} onChange={(e) => setRecoveryCode(e.target.value)} />
              </div>
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <div className="flex items-center justify-between">
              <Button type="submit">Sign in</Button>
              <Button type="button" variant="secondary" onClick={() => router.push("/register")}>Create account</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
