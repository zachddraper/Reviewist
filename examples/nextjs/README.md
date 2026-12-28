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
| `/api/feedback` | The Report button's route, with made-up people from the pretend sign-in |

## Try sending and reviewing a report
The **Report** button is Reviewist's feedback template: what your app's users would see. The round
**R** badge is Reviewist itself, for your own notes while developing.

1. Press **Report**, write something and send it.
2. Open **Account**, type any name and press **Sign in as a reviewer**.
3. Open **Review**. Reply to the report and set its status.
4. See the same report in the two other ways, linked at the top of the page: a page of the app's
   own design, and a table read straight from the app's own store.
5. Sign out, press **Report** and open **My reports**: your reply and the new status are there.

Reports stay in memory until the dev server stops. The code to copy is in `src/app/review/`,
`src/components/` and `src/lib/`; the guide is
[Reviewing the reports your users send](../../docs/reviewing-reports.md).
