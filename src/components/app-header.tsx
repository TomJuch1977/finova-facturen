import { SignOutButton } from "@/components/sign-out-button";

export function AppHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
      <div>
        <p className="text-lg font-semibold">{title}</p>
        {subtitle && <p className="text-sm text-slate-600">{subtitle}</p>}
      </div>
      <SignOutButton />
    </header>
  );
}
