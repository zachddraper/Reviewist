# Reviewing the reports your users send

With the feedback package in your app, your users send reports with the Report button. The reports
stay in your app, where you chose to keep them. You also choose how to review them. There are three
ways, and one is enough.

| | You get | Pick it when |
|---|---|---|
| **1. Ready-made page** | Our review page inside your app | You want to start now |
| **2. Your own design** | The same actions as code, for a page you design | It should look like the rest of your app |
| **3. Your own system** | The reports in your database or as GitHub issues | Your team already works there |

All three need the route from the [README](../README.md#feedback-from-live-apps): `feedbackHandler`
with your `store` and `identify`. Reviewers are the people for whom your `identify` returns
`reviewer: true`. Take that from your own sign-in, on the server, never from something the browser
can set.

## 1. Ready-made page
Put this on a page only reviewers can open, inside your `FeedbackProvider`:

```tsx
"use client";
import { FeedbackReview } from "reviewist/feedback/react";

export default function Page() {
  return <FeedbackReview />;
}
```

It lists every report with search and status filters. Open one to see its screenshot, page and
device, reply to the user, or change its status.

## 2. Your own design
Build your own page and call the same tools from it, in the browser:

```ts
import { createFeedback } from "reviewist/feedback";
const feedback = createFeedback({ endpoint: "/api/feedback" });

const reports = await feedback.all();                          // every report
const report = await feedback.get(id);                         // one, with its replies
await feedback.reply(id, "Fixed today", { visibility: "public" });
await feedback.reply(id, "Same cause as 12", { visibility: "internal" });
await feedback.setStatus(id, "Closed");
```

A **public** reply shows to the user. An **internal** one shows only to reviewers. The server checks
on every call that the person is a reviewer, so a user who calls these tools still sees only their
own reports.

## 3. Your own system
Read the reports straight from where you keep them. Nothing of ours is needed on the page.

- **Your own database** (your `FeedbackStore`): query your table, or call your store from your
  server. `readReport` from `reviewist/feedback/server` brings a report saved by an older version
  up to date.
- **GitHub issues** (`githubIssuesStore`): each report is an issue with the label `feedback`. A
  comment you write on GitHub is internal, so use way 1 or 2 to answer the user. On a public
  repository, anyone can read the issues.

A status your code writes to your store shows to the user the next time they look:

```ts
await store.setStatus(id, "Closed");
```

Reports are never picked up by an agent on their own. You can ask Claude to go through them with you
([Let Claude help](#let-claude-help)), or, if you keep them as GitHub issues, start your own GitHub
workflow or agent on an issue you choose.

## Let Claude help
Claude can go through the reports with you, whichever way you picked above. You say "go through the
new reports", and it reads them, leaves internal notes, answers users and sets statuses as you.
It's off until you add it.

**Before you add it:** the reports Claude reads, with names and screenshots, go to Anthropic. Tell
your users if your privacy notice should say so.

### Add it to your app
1. **One small table** keeps Claude's sign-ins. Apps that keep reports as GitHub issues need it too.
   Only scrambled copies are saved, so nobody can get in with what's in it. For Postgres:

```sql
create table claude_access (
  key text primary key,
  value text not null,
  expires timestamptz not null
);
```

```ts
import type { AccessStore } from "reviewist/feedback/connector";

const access: AccessStore = {
  async save(key, value, expires) {
    await query("delete from claude_access where expires < now()", []);
    await query("insert into claude_access (key, value, expires) values ($1, $2, $3) on conflict (key) do update set value = excluded.value, expires = excluded.expires",
      [key, value, expires]);
  },
  async read(key) {
    const rows = await query("select value from claude_access where key = $1", [key]);
    return rows[0]?.value;
  },
  async take(key) {
    const rows = await query("delete from claude_access where key = $1 returning value", [key]);
    return rows[0]?.value;
  },
};
```

   With another database, keep `take` one step: of two requests at once, only one may get the row.

2. **One route**, at its own address and everything under it. In Next.js that's
   `app/api/feedback/claude/[[...path]]/route.ts`:

```ts
import { claudeConnector } from "reviewist/feedback/connector";

const connector = claudeConnector({
  store,                 // the same store as the feedback route
  identify,              // the same identify
  person: findPerson,    // looks a person up by id: { id, name, reviewer } or null
  access,                // the table above
  signIn: "/sign-in",    // your sign-in page
});
export const GET = connector;
export const POST = connector;
```

   `person` gets an id that `identify` gave, and says who that is **now**. Claude's requests carry
   no browser sign-in, so this is asked every time: take away someone's reviewer rights, and their
   Claude stops at once.

3. **For Claude Code, one more file**, so signing in from the command line works the first time:
   `app/.well-known/oauth-protected-resource/api/feedback/claude/route.ts`, which is that name and
   then your connector's own path. It answers with the same connector:

```ts
export { connector as GET } from "@/lib/claude"; // wherever you made the connector
```

### Connect Claude Code
Run this in your project's folder, with your app's address:

```
claude mcp add --transport http reports https://my-app.example/api/feedback/claude
claude mcp login reports
```

Your browser opens your app. Sign in as a reviewer if you aren't, check who is asking, and press
**Allow**. Then open Claude Code and ask it to go through the new reports. It sees your code there
too, so it can look for the cause. An app running on your own computer works the same way, at its
`http://localhost` address.

Each pass lasts an hour and renews itself. After 30 days without use, you sign in again.

### What Claude can and can't do
| It can | The user sees it |
|---|---|
| List and read reports, with their screenshots | No |
| Add an internal note | No |
| Reply to the user, as "Claude, for Rae" with an **AI** tag | Yes |
| Set a status | Yes, as in [What the user sees](#what-the-user-sees) |

It can't send new reports, delete anything, or see anything else in your app.

- **Claude Code asks you before every reply to a user**, also in auto mode. Read the words before
  you say yes: users write the reports, and one could try to talk Claude into something.
- In the Claude app, its own prompt does the asking, and **Always allow** turns that off.
- To rule replies out altogether, add `replyToUsers: false`. Claude then leaves drafts as internal
  notes for you to send.

### Cut it off
Tell the ready-made review page where the connector is. While a reviewer has Claude connected, the
page says so and has **Disconnect**, which ends all of their Claude connections at once:

```tsx
<FeedbackReview claude="/api/feedback/claude" />
```

Taking away the person's reviewer rights ends them too. On a review page of your own design, have
your button send this:

```ts
await fetch("/api/feedback/claude/connection", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ action: "disconnect" }),
});
```

To remove it for everyone, delete the route and the table.

### If Claude can't connect
Your server's log says when the connector's address looks wrong. That happens behind a proxy that
hides the address people use. Give the full address then:
`address: "https://my-app.example/api/feedback/claude"`.

## What the user sees
Under **My reports**, a user sees their own reports, your public replies and one of the statuses
below. It's the same for a reviewer who sends a report: their internal replies show only where they
review.

| Your status | The user sees |
|---|---|
| New | New |
| In progress | Being looked at |
| Ready to check, Closed | Fixed |
| Won't do | Won't do |

## Try it
The [Next.js example](../examples/nextjs/README.md) has all three ways on the same reports, and the
connector for Claude.
