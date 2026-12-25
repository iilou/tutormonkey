import "server-only";

import { sql } from "@/lib/database";

export async function findEmail(identifier: string) {
  const isEmail = identifier.includes("@");
  if (isEmail) {
    return identifier;
  }
  const rows = await sql`
    select users.email
    from public.profiles
    join neon_auth."user" as users on users.id = profiles.user_id
    where profiles.username = lower(${identifier})
  `;
  const firstRow = rows[0];
  if (!firstRow) {
    return null;
  }
  return firstRow.email as string;
}

export async function isUsernameTaken(username: string) {
  const rows = await sql`select 1 from public.profiles where username = ${username}`;
  return rows.length > 0;
}

export async function isEmailTaken(email: string) {
  const rows = await sql`select 1 from neon_auth."user" where email = lower(${email})`;
  return rows.length > 0;
}

export async function createProfile(userId: string, username: string) {
  try {
    await sql`
      insert into public.profiles (user_id, username)
      values (${userId}, ${username})
      on conflict (user_id) do update set username = excluded.username
      where profiles.username is null
    `;
  } catch {
    await sql`insert into public.profiles (user_id) values (${userId}) on conflict (user_id) do nothing`;
  }
}
