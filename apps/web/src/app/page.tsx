import Link from "next/link";
import { connection } from "next/server";

import { Alert, AlertDescription } from "@/components/ui/alert";

async function checkApiHealth(): Promise<boolean> {
  const apiUrl = process.env.TUTORMONKEY_API_URL;

  try {
    const response = await fetch(new URL("/health", apiUrl), {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(2000),
    });
    return response.ok && (await response.json()).status === "ok";
  } catch {
    return false;
  }
}

export default async function HomePage() {
  await connection();
  const apiHealthy = await checkApiHealth();

  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">TutorMonkey</h1>
      <Link
        href="/sign-in"
        prefetch={false}
        className="inline-flex min-h-9 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground"
      >
        Sign in
      </Link>
      <Alert variant={apiHealthy ? "success" : "destructive"}>
        <AlertDescription>
          {apiHealthy ? "API is healthy." : "API is unavailable."}
        </AlertDescription>
      </Alert>
    </div>
  );
}
