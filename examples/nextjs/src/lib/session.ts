import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export type Person = { id: string; name: string; reviewer: boolean };

/** The two made-up people the switch at the top of every page changes between. */
export const people = { user: "Sam", reviewer: "Rae" } as const;
export type Role = keyof typeof people;

/**
 * Who is signed in: the pretend sign-in's name, or a guest. Made-up people only. A real app asks
 * its own sign-in here, and never takes `reviewer` from something the browser can set, as this
 * example's cookie is.
 */
export async function person(): Promise<Person> {
  const jar = await cookies();
  const name = jar.get("example-session")?.value;
  if (!name) return { id: "guest", name: "Guest", reviewer: false };
  return { id: `user:${name}`, name, reviewer: jar.get("example-reviewer")?.value === "yes" };
}

/** For pages only reviewers may open: anyone else goes to the sign-in page. */
export async function requireReviewer(): Promise<Person> {
  const p = await person();
  if (!p.reviewer) redirect("/sign-in");
  return p;
}
