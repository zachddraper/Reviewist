/* global document, location, window */
// The sample app for e2e/feedback-template.test.ts: a page with its own fixed tab bar, a Pay
// now button, and a review route (#review), using the built `reviewist/feedback/react` the way
// an app would. Bundled by the test with esbuild.
import { createElement as h, StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { FeedbackInbox, FeedbackProvider, FeedbackReview, useFeedback } from "reviewist/feedback/react";

function OwnButton() {
  const { open } = useFeedback();
  return h("button", { id: "own", type: "button", onClick: () => open("mine") }, "Help");
}

function App() {
  const [route, setRoute] = useState(location.hash);
  useEffect(() => {
    const on = () => setRoute(location.hash);
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const params = new URLSearchParams(location.search);
  const theme = params.get("mode") ? { mode: params.get("mode") } : undefined;
  return h(
    FeedbackProvider,
    { enabled: params.get("off") === null, appVersion: "2.4.1", offset: { bottom: 0 }, avoid: ["nav.tabs"], theme },
    h("header", null, h("h1", null, "Sample app"), h(OwnButton)),
    route === "#review"
      ? h("main", { style: { height: "calc(100vh - 220px)", padding: "0 16px" } }, h(FeedbackReview, params.get("claude") ? { claude: params.get("claude") } : {}))
      : route === "#inbox"
        ? h("main", { style: { height: "calc(100vh - 220px)", padding: "0 16px" } }, h(FeedbackInbox))
        : h("main", null, h("p", null, "Checkout"), h("input", { id: "card", placeholder: "Card" }), h("button", { id: "pay", type: "button" }, "Pay now")),
    h("nav", { className: "tabs" }, "Home · Orders · Search · Account"),
  );
}

createRoot(document.getElementById("root")).render(h(StrictMode, null, h(App)));
window.ready = true;
