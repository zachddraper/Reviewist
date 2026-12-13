import { cookies } from "next/headers";
import { redirect } from "next/navigation";

async function signOut() {
  "use server";
  (await cookies()).delete("example-session");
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
