"use client";
import * as React from "react";
import { cn } from "@/lib/utils";

export type Toast = {
  id: string;
  title?: string;
  description?: string;
  variant?: "default" | "destructive";
  duration?: number;
};

type ToastContextType = {
  toasts: Toast[];
  show: (t: Omit<Toast, "id">) => void;
  remove: (id: string) => void;
};

const ToastContext = React.createContext<ToastContextType | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<Toast[]>([]);
  const remove = React.useCallback((id: string) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const show = React.useCallback((t: Omit<Toast, "id">) => {
    const id = Math.random().toString(36).slice(2);
    const toast: Toast = { id, duration: 3000, ...t };
    setToasts((prev) => [...prev, toast]);
    const d = toast.duration ?? 3000;
    if (d > 0) setTimeout(() => remove(id), d);
  }, [remove]);
  return (
    <ToastContext.Provider value={{ toasts, show, remove }}>{children}</ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = React.useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}

export function Toaster() {
  const { toasts, remove } = useToast();
  return (
    <div className="fixed inset-x-0 top-2 z-50 flex flex-col items-center gap-2 px-2">
      {toasts.map((t) => (
        <div key={t.id} className={cn("w-full max-w-sm rounded-md border bg-background/95 backdrop-blur px-4 py-3 shadow-md", t.variant === "destructive" && "border-red-500/40 bg-red-50 text-red-900")}> 
          <div className="flex items-start justify-between gap-4">
            <div>
              {t.title && <div className="font-medium">{t.title}</div>}
              {t.description && <div className="text-sm text-muted-foreground">{t.description}</div>}
            </div>
            <button onClick={() => remove(t.id)} className="text-sm text-muted-foreground hover:text-foreground">✕</button>
          </div>
        </div>
      ))}
    </div>
  );
}
