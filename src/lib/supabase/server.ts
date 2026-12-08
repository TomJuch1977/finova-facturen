import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

// Supabase-client voor Server Components, Server Functions en Route Handlers.
// Werkt altijd namens de ingelogde gebruiker, dus Row Level Security geldt.
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Aangeroepen vanuit een Server Component: cookies worden dan
            // ververst door de proxy.
          }
        },
      },
    },
  );
}
