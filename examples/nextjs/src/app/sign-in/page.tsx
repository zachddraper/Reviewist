import { cookies } from "next/headers";
import { redirect } from "next/navigation";

/** Pretend sign-in: any name works. It sets a cookie and redirects, like a real one. */
async function signIn(data: FormData) {
  "use server";
  const name = String(data.get("name") ?? "").trim().slice(0, 40) || "Sample user";
  (await cookies()).set("example-session", name, { httpOnly: true, sameSite: "lax", path: "/" });
  redirect("/account");
}

export default function SignInPage() {
  return (
    <form action={signIn} className="card">
      <h1>Sign in</h1>
      <input name="name" aria-label="Name" placeholder="Any name" /> <button type="submit">Sign in</button>
    </form>
  );
}
