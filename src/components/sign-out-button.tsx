export function SignOutButton() {
  return (
    <form action="/auth/uitloggen" method="post">
      <button type="submit" className="text-sm text-slate-600 underline">
        Uitloggen
      </button>
    </form>
  );
}
