import { connection } from "next/server";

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
    <main>
      <h1>TutorMonkey</h1>
      <p>{apiHealthy ? "API is healthy." : "API is unavailable."}</p>
    </main>
  );
}
