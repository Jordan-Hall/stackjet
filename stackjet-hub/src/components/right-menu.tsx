"use client";
import Link from "next/link";
import { useAuth } from "@/lib";

export default function RightMenu() {
  const { user, logout } = useAuth();
    if (!user) return <Link href="/login">Sign in</Link>;
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="text-muted-foreground">{user.username}</span>
        <Link href="/settings">Settings</Link>
      <button onClick={logout} className="text-red-600">Logout</button>
    </div>
  );
}
