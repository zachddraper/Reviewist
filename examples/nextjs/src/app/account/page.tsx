import { cookies } from "next/headers";
import { redirect } from "next/navigation";

async function signOut() {
  "use server";
  const jar = await cookies();
  jar.delete("example-session");
  jar.delete("example-reviewer");
  redirect("/sign-in");
}

export default async function AccountPage() {
  const name = (await cookies()).get("example-session")?.value;
  return (
    <form action={signOut} className="card">
      <h1>Account</h1>
      <p data-testid="signed-in">Signed in as {name}</p>
      <button type="submit">Sign out</button>
    </form>
  );
}
