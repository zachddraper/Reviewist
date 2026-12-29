import { cookies } from "next/headers";
import { people, type Role } from "@/lib/session";

/** Switches between the two made-up people in one click. For trying the example only. */
export async function POST(request: Request) {
  const role: Role = (await request.formData()).get("as") === "reviewer" ? "reviewer" : "user";
  const jar = await cookies();
  const options = { httpOnly: true, sameSite: "lax", path: "/" } as const;
  jar.set("example-session", people[role], options);
  if (role === "reviewer") jar.set("example-reviewer", "yes", options);
  else jar.delete("example-reviewer");
  return new Response(null, { status: 303, headers: { location: role === "reviewer" ? "/review" : "/" } });
}
