# Next.js example

A small Next.js 16 app for trying Reviewist. All data is made up.

    npm run build        # once, in the Reviewist folder: the example uses its build
    npm install
    npm run dev          # runs reviewist dev -- next dev

The **Report** button (bottom left) is Reviewist's feedback template. Reports stay in memory
until the dev server stops. To see them in the notes panel's **Live** window, run
`reviewist setup` here in a terminal and give `http://localhost:3000/api/feedback` as the live
address (the example's own address, if it runs on another port). Setup makes the reviewer key
and writes it to `.env.local`; restart `npm run dev` if the Live window says it isn't set up.

| Page | Shows |
|---|---|
| `/` | Server and client components. The counter keeps its count through a live reload |
| `/account` | Pretend sign-in with a cookie and redirects. Any name works |
| `/crash` | A page that breaks in the browser |
| `/server-crash` | A page that breaks on the server |
| `/api/feedback` | The Report button's route, with made-up people from the pretend sign-in |
