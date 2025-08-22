import { ReactNode } from "react";
import Link from "next/link";
import RightMenu from "../../components/right-menu";
import AuthGate from "@/components/auth-gate";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b">
        <div className="container mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-6">
               <Link href="/app" className="font-semibold">StackJet Hub</Link>
            <nav className="text-sm text-muted-foreground flex gap-4">
                 <Link href="/repos">Repos</Link>
                 <Link href="/orgs">Orgs</Link>
                 <Link href="/settings">Settings</Link>
            </nav>
          </div>
          <RightMenu />
        </div>
      </header>
  <main className="container mx-auto px-4 py-6"><AuthGate>{children}</AuthGate></main>
    </div>
  );
}

// RightMenu is a client component imported from components
