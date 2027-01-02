# Next.js example

A small Next.js 16 app for trying Reviewist. All data is made up.

    npm run build        # once, in the Reviewist folder: the example uses its build
    npm install
    npm run dev          # runs reviewist dev -- next dev

| Page | Shows |
|---|---|
| `/` | Server and client components. The counter keeps its count through a live reload |
| `/sign-in` | Pretend sign-in with a cookie, as a user or as a reviewer. Any name works |
| `/account` | The signed-in user's page; redirects to the sign-in |
| `/review` | The users' reports, for reviewers only, reviewed three ways |
| `/crash` | A page that breaks in the browser |
| `/server-crash` | A page that breaks on the server |
| `/api/switch` | Changes person, for the bar at the top |
| `/api/feedback` | The Report button's route, with made-up people from the pretend sign-in |
| `/api/feedback/claude` | Claude's way into the same reports |

## Try sending and reviewing a report
The **Report** button is Reviewist's feedback template: what your app's users would see. The round
**R** badge is Reviewist itself, for your own notes while developing.

The bar at the top of every page says who you are and switches person in one click: **Sam**, a user,
or **Rae**, a reviewer.

1. Press **Sam (user)**, then **Report**. Write something and send it.
2. Press **Rae (reviewer)**. The Review page opens: open the report, send one reply as **Internal
   note** and one as **Visible to the user**, and set a status.
3. See the same report in the two other ways, linked at the top of the page: a page of the app's
   own design, and a table read straight from the app's own store.
4. Press **Sam (user)**, then **Report** and **My reports**. The visible reply and the new status are
   there, and the internal note isn't.

## Try it with Claude Code
With the example running, and a report sent as **Sam**:

1. In any folder, run these two lines. Use the port your example shows:

       claude mcp add --transport http example-reports http://localhost:3000/api/feedback/claude
       claude mcp login example-reports

2. Your browser opens the example. If it asks you to sign in, type **Rae** in the new tab and press
   **Sign in as a reviewer**, then go back and press **Continue**. Press **Allow**.
3. Start `claude` in that folder and ask: "Go through the new reports in example-reports, and draft
   an answer to each."
4. It asks you before it sends an answer. Say yes, then press **Sam (user)**: the answer is under
   **My reports**, from "Claude, for Rae", with an **AI** tag.
5. When you're done, press **Disconnect** at the top of the review page as **Rae**, then run
   `claude mcp remove example-reports`.

Stopping the dev server also forgets Claude's sign-in, so you'd run `claude mcp login` again.

Reports stay in memory until the dev server stops. The code to copy is in `src/app/review/`,
`src/components/` and `src/lib/`; the guide is
[Reviewing the reports your users send](../../docs/reviewing-reports.md).
