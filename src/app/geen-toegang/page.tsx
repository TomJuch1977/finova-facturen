import { SignOutButton } from "@/components/sign-out-button";

export default function NoAccess() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 p-6">
      <h1 className="text-xl font-semibold">Nog geen toegang</h1>
      <p className="text-sm text-slate-600">
        Je account is nog niet gekoppeld aan een kantoor. Neem contact op met je administratiekantoor.
      </p>
      <SignOutButton />
    </main>
  );
}
