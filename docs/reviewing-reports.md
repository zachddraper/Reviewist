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

Reports are never picked up by an agent on their own. If you keep them as GitHub issues, you can
start your own GitHub workflow or agent on an issue you choose.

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
The [Next.js example](../examples/nextjs/README.md) has all three ways on the same reports.
