"use client";
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { api } from "@/lib/api";
import { useAuth } from "@/lib";
import { QRCodeSVG } from "qrcode.react";
import { useToast } from "@/components/ui/toast";

export default function SettingsPage() {
  const { user } = useAuth();
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">Settings</h1>
      <TwoFactorCard />
      <TokensCard />
      <SshKeysCard />
    </div>
  );
}

function TwoFactorCard() {
  const [secret, setSecret] = useState<string | null>(null);
  const [otpauth, setOtpauth] = useState<string | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [status, setStatus] = useState<string>("");

  const { show } = useToast();
  const initiate = async () => {
    const data = await api<{ secret: string; otpauth: string }>("/api/auth/2fa/initiate", { method: "POST" });
    setSecret(data.secret);
    setOtpauth(data.otpauth);
    setStatus("Scan the code and enter the 6-digit code to verify.");
    show({ title: "2FA initiated", description: "Scan the QR with your authenticator app." });
  };
  const verify = async () => {
    const data = await api<{ recovery_codes: string[] }>("/api/auth/2fa/verify", { method: "POST", body: JSON.stringify({ code: verifyCode }) });
    setRecoveryCodes(data.recovery_codes);
    setStatus("Two-factor enabled.");
    show({ title: "Two-factor enabled", description: "Save your recovery codes now." });
  };
  const disable = async () => {
    await api("/api/auth/2fa/disable", { method: "POST" });
    setSecret(null); setOtpauth(null); setRecoveryCodes(null); setVerifyCode("");
    setStatus("Two-factor disabled.");
    show({ title: "Two-factor disabled" });
  };
  const reset = async () => {
    const code = prompt("Enter a recovery code to reset 2FA (this will disable TOTP)") || "";
    if (!code) return;
    try {
      await api("/api/auth/2fa/reset", { method: "POST", body: JSON.stringify({ recovery_code: code }) });
      setStatus("Two-factor reset via recovery code.");
      show({ title: "Two-factor reset" });
    } catch (e: any) {
      show({ title: "Reset failed", description: String(e?.message || e), variant: "destructive" });
    }
  };
  const regen = async () => {
    const data = await api<{ recovery_codes: string[] }>("/api/auth/2fa/recovery", { method: "POST" });
    setRecoveryCodes(data.recovery_codes);
    setStatus("Recovery codes regenerated.");
    show({ title: "Recovery codes regenerated" });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Two-factor authentication</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {!secret && !recoveryCodes && (
          <Button onClick={initiate}>Enable two-factor</Button>
        )}
        {secret && (
          <div className="space-y-2">
            {otpauth && (
              <div className="flex flex-col items-start gap-2">
                <QRCodeSVG value={otpauth} size={160} includeMargin />
                <p className="text-xs text-muted-foreground break-all">If you can't scan, use secret: <span className="font-mono">{secret}</span></p>
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="code">Enter code</Label>
              <Input id="code" value={verifyCode} onChange={(e) => setVerifyCode(e.target.value)} placeholder="123456" />
              <Button onClick={verify}>Verify</Button>
            </div>
          </div>
        )}
        {recoveryCodes && (
          <div className="space-y-2">
            <p className="text-sm">Save these recovery codes in a safe place:</p>
            <ul className="text-sm grid grid-cols-2 gap-2">
              {recoveryCodes.map((c) => (
                <li key={c} className="font-mono px-2 py-1 rounded border bg-muted">{c}</li>
              ))}
            </ul>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={regen}>Regenerate</Button>
              <Button variant="secondary" onClick={disable}>Disable</Button>
              <Button variant="secondary" onClick={reset}>Reset with recovery</Button>
            </div>
          </div>
        )}
        {status && <p className="text-sm text-muted-foreground">{status}</p>}
      </CardContent>
    </Card>
  );
}

function TokensCard() {
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState("repo:rw");
  const [tokens, setTokens] = useState<any[]>([]);
  const { show } = useToast();
  const [showToken, setShowToken] = useState<string | null>(null);
  const load = async () => {
    const data = await api<{ tokens: any[] }>("/api/pats");
    setTokens(data.tokens);
  };
  useEffect(() => { load(); }, []);
  const create = async () => {
    const data = await api<{ token: string }>("/api/pats", { method: "POST", body: JSON.stringify({ name, scopes }) });
    setShowToken(data.token);
    await load();
    show({ title: "Token created", description: "Copy the token now — it won't be shown again." });
  };
  const remove = async (id: number) => {
    await api(`/api/pats?id=${id}`, { method: "DELETE" });
    await load();
    show({ title: "Token deleted" });
  };
  return (
    <Card>
      <CardHeader><CardTitle>Personal access tokens</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <div className="flex gap-2">
          <Input placeholder="Token name" value={name} onChange={(e) => setName(e.target.value)} />
          <Input placeholder="scopes" value={scopes} onChange={(e) => setScopes(e.target.value)} />
          <Button onClick={create}>Create</Button>
        </div>
        {showToken && <p className="text-sm">New token: <span className="font-mono break-all">{showToken}</span></p>}
        <ul className="text-sm">
          {tokens.map((t) => (
            <li key={t.id} className="flex items-center justify-between border-b py-2">
              <div className="flex flex-col">
                <span>{t.name}</span>
                <span className="text-muted-foreground">{t.scopes}</span>
              </div>
              <Button variant="secondary" onClick={() => remove(t.id)}>Delete</Button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function SshKeysCard() {
  const [title, setTitle] = useState("");
  const [key, setKey] = useState("");
  const [keys, setKeys] = useState<any[]>([]);
  const { show } = useToast();
  const load = async () => {
    const data = await api<{ keys: any[] }>("/api/ssh-keys");
    setKeys(data.keys);
  };
  useEffect(() => { load(); }, []);
  const add = async () => {
    await api("/api/ssh-keys", { method: "POST", body: JSON.stringify({ title, key }) });
    setTitle(""); setKey("");
    await load();
    show({ title: "SSH key added" });
  };
  const remove = async (id: number) => {
    await api(`/api/ssh-keys?id=${id}`, { method: "DELETE" });
    await load();
    show({ title: "SSH key removed" });
  };
  return (
    <Card>
      <CardHeader><CardTitle>SSH Keys</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-2">
          <Label htmlFor="title">Title</Label>
          <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <Label htmlFor="key">Public key</Label>
          <Input id="key" value={key} onChange={(e) => setKey(e.target.value)} placeholder="ssh-ed25519 AAAA..." />
          <Button onClick={add}>Add key</Button>
        </div>
        <ul className="text-sm">
          {keys.map((k) => (
            <li key={k.id} className="flex items-center justify-between border-b py-2">
              <div className="flex flex-col">
                <span>{k.name || k.title}</span>
                <span className="text-muted-foreground">{k.fingerprint}</span>
              </div>
              <Button variant="secondary" onClick={() => remove(k.id)}>Delete</Button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
