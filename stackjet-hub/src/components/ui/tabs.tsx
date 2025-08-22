import * as React from "react";
import { cva } from "class-variance-authority";
import { cn } from "@/lib/utils";

// Minimal shadcn-like Tabs implementation using native state

interface TabsContextValue {
  value: string;
  setValue: (v: string) => void;
}
const TabsContext = React.createContext<TabsContextValue | null>(null);

export interface TabsProps extends React.HTMLAttributes<HTMLDivElement> {
  defaultValue: string;
}
export function Tabs({ defaultValue, className, children, ...rest }: TabsProps) {
  const [value, setValue] = React.useState(defaultValue);
  return (
    <TabsContext.Provider value={{ value, setValue }}>
      <div className={cn("space-y-4", className)} {...rest}>{children}</div>
    </TabsContext.Provider>
  );
}

export function TabsList({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("inline-flex flex-wrap gap-1 rounded bg-muted p-1", className)} {...rest}>{children}</div>;
}

const triggerVariants = cva(
  "px-3 py-1.5 text-sm font-medium rounded cursor-pointer transition-colors",
  {
    variants: {
      active: {
        true: "bg-background shadow border",
        false: "text-muted-foreground hover:text-foreground"
      }
    },
    defaultVariants: { active: false }
  }
);

export interface TabsTriggerProps extends React.ButtonHTMLAttributes<HTMLButtonElement> { value: string; }
export function TabsTrigger({ value, className, children, ...rest }: TabsTriggerProps) {
  const ctx = React.useContext(TabsContext);
  if (!ctx) throw new Error("TabsTrigger must be used within Tabs");
  const active = ctx.value === value;
  return (
    <button
      type="button"
      onClick={() => ctx.setValue(value)}
      className={cn(triggerVariants({ active }), className)}
      {...rest}
    >
      {children}
    </button>
  );
}

export interface TabsContentProps extends React.HTMLAttributes<HTMLDivElement> { value: string; }
export function TabsContent({ value, className, children, ...rest }: TabsContentProps) {
  const ctx = React.useContext(TabsContext);
  if (!ctx) throw new Error("TabsContent must be used within Tabs");
  if (ctx.value !== value) return null;
  return <div className={cn(className)} {...rest}>{children}</div>;
}
