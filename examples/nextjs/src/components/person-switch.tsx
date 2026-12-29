import { people, person } from "@/lib/session";

/** Who you are now, and a button for each made-up person. A plain form, so the whole page reloads as them. */
export async function PersonSwitch() {
  const { name, reviewer } = await person();
  return (
    <form action="/api/switch" method="post" className="switch" aria-label="Try the app as">
      <span>You are <strong>{name}</strong>{reviewer ? ", a reviewer" : ", a user"}</span>
      <button name="as" value="user" aria-pressed={!reviewer && name === people.user}>{people.user} (user)</button>
      <button name="as" value="reviewer" aria-pressed={reviewer && name === people.reviewer}>{people.reviewer} (reviewer)</button>
    </form>
  );
}
