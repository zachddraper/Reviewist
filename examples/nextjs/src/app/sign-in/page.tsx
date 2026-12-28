import { cookies } from "next/headers";
import { redirect } from "next/navigation";

/** Pretend sign-in: any name works. It sets a cookie and redirects, like a real one. */
async function signIn(data: FormData) {
  "use server";
  const reviewer = data.get("as") === "reviewer";
  const name = String(data.get("name") ?? "").trim().slice(0, 40) || (reviewer ? "Sample reviewer" : "Sample user");
  const jar = await cookies();
  const options = { httpOnly: true, sameSite: "lax", path: "/" } as const;
  jar.set("example-session", name, options);
  if (reviewer) jar.set("example-reviewer", "yes", options);
  else jar.delete("example-reviewer");
  redirect(reviewer ? "/review" : "/account");
}

export default function SignInPage() {
  return (
    <form action={signIn} className="card">
      <h1>Sign in</h1>
      <p>A reviewer can open Review and answer the reports users send.</p>
      <p><input name="name" aria-label="Name" placeholder="Any name" /></p>
      <button type="submit">Sign in</button> <button type="submit" name="as" value="reviewer">Sign in as a reviewer</button>
    </form>
  );
}
