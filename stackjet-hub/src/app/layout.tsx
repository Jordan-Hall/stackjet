import "@/app/globals.css";
import { ReactNode } from "react";
import { AuthProvider } from "@/lib";
import { ToastProvider, Toaster } from "@/components/ui/toast";

export const metadata = {
  title: "StackJet Hub",
  description: "A StackJet-powered code hosting UI"
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ToastProvider>
          <AuthProvider>
            {children}
            <Toaster />
          </AuthProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
