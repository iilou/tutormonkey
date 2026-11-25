import Link from "next/link";
import { connection } from "next/server";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { fetchServerApi } from "@/lib/api/server";
import { getVerifiedSession } from "@/lib/auth";

async function checkApiHealth(): Promise<boolean> {
  try {
    const health = await fetchServerApi<{ status: string }>("/health");
    return health.status === "ok";
  } catch {
    return false;
  }
}

export default async function HomePage() {
  await connection();
  const [session, apiHealthy] = await Promise.all([getVerifiedSession(), checkApiHealth()]);

  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">TutorMonkey</h1>
      <Link
        href={session ? "/dashboard" : "/sign-in"}
        prefetch={false}
        className="inline-flex min-h-9 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground"
      >
        {session ? "Dashboard" : "Sign in"}
      </Link>
      <Alert variant={apiHealthy ? "success" : "destructive"}>
        <AlertDescription>
          {apiHealthy ? "API is healthy." : "API is unavailable."}
        </AlertDescription>
      </Alert>
    </div>
  );
}
