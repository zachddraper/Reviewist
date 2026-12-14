/** The full inbox's page: a shell for the React screen in client/page/. */
export function inboxPage(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>Inbox · Reviewist</title>
<style>
:root { color-scheme: light dark; --bg: #f6f6f4; --panel: #fff; --line: #e2e2de; --muted: #6b6b70; --faint: #9a9aa0; --text: #1d1d22;
  --accent: #1d1d22; --chip: #efefec; --sel: #f0f0ed; --warn: #9a5b00; --warn-bg: #fff4e5; --bad: #c62828; --split: #4a4a50; }
@media (prefers-color-scheme: dark) {
  :root { --bg: #18181a; --panel: #1f1f22; --line: #2e2e33; --muted: #9a9aa2; --faint: #6e6e76; --text: #ececef; --accent: #ececef;
    --chip: #2c2c31; --sel: #26262b; --warn: #f5c26b; --warn-bg: #3a2c12; --bad: #ff8a80; --split: #c0c0c6; }
}
* { box-sizing: border-box; }
body { margin: 0; font: 14px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; background: var(--bg); color: var(--text); }
button, select, input, textarea { font: inherit; color: inherit; }
header { display: flex; align-items: center; gap: 16px; padding: 14px 20px 8px; }
h1 { font-size: 20px; margin: 0; }
header input[type=search] { flex: 1; max-width: 420px; padding: 7px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--panel); }
.check { display: flex; align-items: center; gap: 6px; color: var(--muted); }
.tabs { display: flex; gap: 2px; padding: 2px; border-radius: 9px; background: var(--line); }
.tab { display: flex; align-items: baseline; gap: 6px; border: 0; border-radius: 7px; padding: 6px 14px; background: none; color: var(--muted); cursor: pointer; font: inherit; font-size: 13px; font-weight: 500; }
.tab .count { font-size: 12px; opacity: .8; font-variant-numeric: tabular-nums; }
.tab.on { background: var(--panel); color: inherit; font-weight: 600; box-shadow: 0 1px 2px rgba(0,0,0,.1); }
.filters { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 4px 20px 12px; }
select { padding: 6px 8px; border: 1px solid var(--line); border-radius: 8px; background: var(--panel); }
.count { color: var(--muted); margin-left: 4px; }
button { border: 1px solid var(--line); background: var(--panel); border-radius: 8px; padding: 6px 12px; cursor: pointer; }
button:disabled { opacity: .45; cursor: default; }
button.primary { background: var(--accent); color: var(--bg); border-color: var(--accent); }
button.danger { color: var(--bad); margin-left: auto; }
/* The list card on the left and the open note filling the rest, each scrolling on its own (decision 0016). */
main { display: grid; grid-template-columns: 1fr; gap: 16px; padding: 0 20px 20px; align-items: start; }
main.with-detail { grid-template-columns: minmax(340px, 420px) minmax(0, 1fr); align-items: stretch; height: calc(100vh - 72px); min-height: 420px; }
.list-card { background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 16px; display: flex; flex-direction: column; gap: 12px; min-height: 0; }
.list-card input[type=search] { width: 100%; padding: 9px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); }
.chips-row { display: flex; flex-wrap: wrap; gap: 8px; }
.filter-chip { border-radius: 999px; padding: 5px 12px; background: var(--bg); font-weight: 500; font-size: 13px; }
.filter-chip .n { color: var(--muted); font-weight: 400; margin-left: 2px; }
.filter-chip.on { background: var(--accent); color: var(--bg); border-color: var(--accent); }
.filter-chip.on .n { color: inherit; opacity: .75; }
.list-card .filters { padding: 0; gap: 6px; }
.list-card .filters select { padding: 3px 6px; font-size: 12px; color: var(--muted); border-radius: 6px; background: var(--panel); }
.list-card .chosen { padding: 0; }
.list-card button.danger { margin-left: 0; align-self: flex-start; }
.note-list { flex: 1; min-height: 0; overflow: auto; margin: 0 -6px; padding: 0 6px; }
.group h3 { margin: 10px 0 6px; font-size: 11px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: var(--muted); }
.note-row { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 8px; cursor: pointer; }
.note-row:hover, .note-row:focus-visible { background: var(--sel); outline: none; }
.note-row.selected { background: var(--sel); box-shadow: inset 3px 0 var(--accent); }
.note-row input { width: 14px; height: 14px; margin: 0; flex: none; accent-color: var(--accent); cursor: pointer; }
.note-row .what { flex: 1; min-width: 0; display: grid; }
.note-row .title { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.note-row .sub { color: var(--muted); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.note-row.unreadable .title { color: var(--bad); }
.pill { flex: none; border-radius: 6px; padding: 2px 8px; font-size: 12px; font-weight: 500; white-space: nowrap; background: color-mix(in srgb, currentColor 16%, transparent); }
.pill.s-new { color: #3b82f6; }
.pill.s-in-progress { color: #d97706; }
.pill.s-ready-to-check { color: #16a34a; }
.pill.s-won-t-do, .pill.s-closed { color: var(--muted); }
.pill.outdated { color: var(--warn); }
.pill.bad { color: var(--bad); }
.callout { border-radius: 8px; padding: 10px 12px; background: color-mix(in srgb, #3b82f6 12%, transparent); display: grid; gap: 4px; }
.callout-head { color: #3b82f6; font-size: 12px; font-weight: 500; }
.callout-head:empty { display: none; }
.action-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.action-bar > .actions { display: contents; }
.empty-detail { display: grid; place-items: center; color: var(--muted); }
.table-wrap { background: var(--panel); border: 1px solid var(--line); border-radius: 12px; overflow: auto; }
table { width: 100%; border-collapse: collapse; }
th { text-align: left; font-weight: 600; border-bottom: 1px solid var(--line); padding: 0; white-space: nowrap; }
th button { border: 0; background: none; padding: 9px 10px; width: 100%; text-align: left; font-weight: 600; border-radius: 0; }
td { padding: 8px 10px; border-bottom: 1px solid var(--line); vertical-align: top; }
tbody tr { cursor: pointer; }
tbody tr:hover, tbody tr:focus-visible { background: var(--chip); outline: none; }
tbody tr.selected { background: var(--chip); box-shadow: inset 3px 0 var(--accent); }
td.id { white-space: nowrap; color: var(--muted); font-variant-numeric: tabular-nums; }
td.title { min-width: 220px; }
.chip { display: inline-block; border-radius: 999px; padding: 1px 8px; font-size: 12px; font-weight: 600; background: var(--chip); white-space: nowrap; margin-right: 4px; }
td.title .chip.outdated { margin-left: 6px; }
.chip.s-new { background: #e8f0fe; color: #1a4fb4; }
.chip.s-in-progress { background: #fff4e5; color: #8a5300; }
.chip.s-ready-to-check { background: #e6f6ea; color: #1d6b34; }
.chip.s-closed { background: var(--chip); color: var(--muted); }
.chip.s-won-t-do { background: var(--chip); color: var(--muted); }
.chip.outdated { background: var(--warn-bg); color: var(--warn); font-weight: 500; }
.chip.bad { background: #fde7e7; color: #b00020; }
tr.unreadable td { color: var(--bad); }
.empty { padding: 24px; color: var(--muted); margin: 0; }
.error { color: var(--bad); padding: 6px 0; }
.banner { margin: 0 20px 12px; }
.update { margin: 0 20px 12px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 8px 8px 8px 14px; }
.update.warn { background: var(--warn-bg); color: var(--warn); }
.update-row { display: flex; align-items: center; gap: 10px; flex: 1 1 100%; }
.update .spacer { flex: 1; }
.update .dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--muted); }
.update .dot.info { background: #0070f3; }
.update .dot.ok { background: #16a34a; }
.update .dot.warn { background: var(--warn); }
.update .close { margin-left: auto; font-size: 16px; line-height: 1; padding: 4px 8px; }
.update-notes { flex: 1 1 100%; border-top: 1px solid var(--line); padding: 8px 0 2px; }
.update-notes pre { margin: 0 0 6px; white-space: pre-wrap; overflow-wrap: anywhere; font: 13px/1.5 inherit; font-family: inherit; max-height: 220px; overflow: auto; }
.update-notes a { color: inherit; font-size: 13px; }
.update .error { flex: 1 1 100%; padding: 0; }
.muted { color: var(--muted); }
.detail { background: var(--panel); border: 1px solid var(--line); border-radius: 12px; min-height: 0; overflow: auto; padding: 16px 20px 20px; }
.detail .detail-head { display: flex; align-items: flex-start; gap: 12px; }
.detail .detail-head .what { flex: 1; min-width: 0; }
.detail .detail-head .sub { color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
.detail .detail-head .icon { border: 0; font-size: 20px; line-height: 1; padding: 0 6px; background: none; color: var(--muted); }
.detail-body { display: grid; gap: 14px; }
.detail h2 { font-size: 16px; margin: 0; }
.detail h3 { font-size: 13px; margin: 0 0 6px; color: var(--muted); font-weight: 600; text-transform: uppercase; letter-spacing: .03em; }
.detail dl { display: grid; grid-template-columns: auto 1fr; gap: 3px 12px; margin: 0; }
.detail dt { color: var(--muted); }
.detail dd { margin: 0; overflow-wrap: anywhere; }
.detail .text { white-space: pre-wrap; overflow-wrap: anywhere; margin: 0; }
.detail img { max-width: 100%; max-height: 60vh; border-radius: 8px; border: 1px solid var(--line); display: block; cursor: zoom-in; }
.detail pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: 12px/1.45 ui-monospace, Menlo, Consolas, monospace;
  background: var(--bg); border-radius: 8px; padding: 8px 10px; }
.detail details summary { cursor: pointer; color: var(--muted); margin-bottom: 6px; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.reply { border-left: 3px solid var(--line); padding: 2px 0 2px 10px; margin-bottom: 8px; }
.reply .by { color: var(--muted); font-size: 12px; }
.reply .body { white-space: pre-wrap; overflow-wrap: anywhere; }
.reply .added { display: grid; gap: 6px; margin-top: 6px; }
.reply .added img { max-height: 240px; }
.reply .added pre { margin: 0; }
textarea { width: 100%; min-height: 70px; padding: 8px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); margin: 4px 0 8px; resize: vertical; }
th.pick, td.pick { width: 34px; padding: 10px 0 0 12px; }
th.pick { padding-top: 0; vertical-align: middle; }
td.pick input, th.pick input { width: 16px; height: 16px; margin: 0; accent-color: var(--accent); cursor: pointer; }
.chosen { display: flex; align-items: center; gap: 8px; padding-left: 12px; flex-wrap: wrap; }
button.plain { border-color: transparent; background: none; color: var(--muted); }
.split { position: relative; display: inline-flex; }
.split > button:first-child { border-top-right-radius: 0; border-bottom-right-radius: 0; }
.split > button.more { border-top-left-radius: 0; border-bottom-left-radius: 0; padding: 6px 9px; border-left-color: var(--split); }
.menu { position: absolute; top: calc(100% + 6px); left: 0; z-index: 10; min-width: 252px; padding: 6px; border-radius: 12px;
  background: var(--panel); border: 1px solid var(--line); box-shadow: 0 8px 24px -4px rgba(0,0,0,.12); display: grid; }
.menu .item { display: flex; justify-content: space-between; gap: 24px; border: 0; background: none; border-radius: 6px; padding: 8px; text-align: left; }
.menu .item:hover, .menu .item.on { background: var(--chip); }
.menu .item .muted { font-size: 13px; }
.menu hr { border: 0; border-top: 1px solid var(--line); margin: 0; }
.chip.r-working { background: #e8f0fe; color: #1a4fb4; }
.chip.r-waiting { background: #fff4e5; color: #8a5300; }
.chip.r-finished { background: #e6f6ea; color: #1d6b34; }
.chip.r-failed { background: #fde7e7; color: #b00020; }
.chip.r-stopped { background: var(--chip); color: var(--muted); }
.sessions { display: grid; gap: 8px; }
.session { display: grid; gap: 6px; border: 1px solid var(--line); border-radius: 8px; padding: 10px 12px; }
.session-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.session-head .muted { font-size: 13px; }
.activity { color: var(--muted); font: 12px/1.45 ui-monospace, Menlo, Consolas, monospace; overflow-wrap: anywhere; }
pre.log { margin: 0; max-height: 260px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; font: 12px/1.45 ui-monospace, Menlo, Consolas, monospace;
  background: var(--bg); border-radius: 8px; padding: 8px 10px; }
table.runs td { vertical-align: middle; }
table.runs th { padding: 9px 10px; }
table.runs td.id { white-space: normal; }
table.runs td.id a { color: inherit; }
table.runs td.activity { max-width: 360px; }
table.runs .actions { flex-wrap: nowrap; justify-content: flex-end; }
tbody tr.static { cursor: default; }
tbody tr.static:hover { background: none; }
.backdrop { position: fixed; inset: 0; background: rgba(0,0,0,.28); display: grid; place-items: center; padding: 16px; z-index: 20; }
.dialog { width: min(420px, 100%); max-height: calc(100vh - 32px); overflow: auto; background: var(--panel); border: 1px solid var(--line); border-radius: 12px;
  box-shadow: 0 16px 40px -8px rgba(0,0,0,.16); }
.dialog .detail-head { display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; border-bottom: 1px solid var(--line); }
.dialog .detail-head .icon { border: 0; font-size: 20px; line-height: 1; padding: 2px 8px; }
.dialog-body { display: grid; gap: 14px; padding: 14px 14px 16px; }
.field { display: grid; gap: 4px; }
.field > span { font-size: 13px; font-weight: 600; }
.field input { padding: 7px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--panel); }
.field small { font-size: 12px; }
.dialog.wide { width: min(640px, 100%); }
textarea.issue-body { min-height: 260px; resize: vertical; padding: 8px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--panel);
  font: 12px/1.5 ui-monospace, Menlo, Consolas, monospace; }
.field input.readonly { color: var(--muted); }
.field small.bad { color: var(--bad); }
a.button { display: inline-block; border: 1px solid var(--line); background: var(--panel); border-radius: 8px; padding: 6px 12px; color: inherit; text-decoration: none; }
input.mono { font-family: ui-monospace, Menlo, Consolas, monospace; }
.tabs.seg { justify-self: start; }
.checks { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.checks li { display: flex; gap: 8px; }
.checks li.ok b { color: #1d6b34; }
.checks li.bad { color: var(--bad); }
.checks li.unknown { color: var(--warn); }
.check-row { display: flex; align-items: center; gap: 8px; }
.check-row input { width: 16px; height: 16px; margin: 0; accent-color: var(--accent); }
@media (max-width: 900px) { main.with-detail { grid-template-columns: 1fr; height: auto; } .note-list { max-height: 50vh; } }
</style>
</head>
<body>
<div id="root"></div>
<script src="/inbox.js"></script>
</body>
</html>
`;
}
