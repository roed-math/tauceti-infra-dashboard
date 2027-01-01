/* data/evals.json: the analyses (one per pull request, at a given head), written by the review session.
   infra-prs.json: the project's tracker data, refreshed about every 10 minutes; data/tracker.json is the copy
   from the last publish, used when the live file cannot be read. Everything about merge status is worked out
   here from the tracker data, so a merged pull request leaves the page by itself. */
(function () {
  "use strict";
  var LIVE = "https://raw.githubusercontent.com/TauCetiProject/TauCetiWebsite/tracker-live/infra-prs.json";
  var ME = ["roed-math", "roed314"], STALL_DAYS = 2;
  var REF = /\b((?:kim-em\/)?(?:TauCeti[A-Za-z]*|bubble))#(\d+)\b/g;

  function el(tag, cls, kids) {
    var e = document.createElement(tag); if (cls) e.className = cls;
    [].concat(kids == null ? [] : kids).forEach(function (k) { e.append(k); });
    return e;
  }
  function link(url, text) {
    var a = el("a", "", text); a.href = /^https:\/\//.test(url) ? url : "#"; return a;
  }
  function refUrl(repo, n) {
    repo = repo.replace(/^kim-em\//, "");
    return "https://github.com/" + (repo === "bubble" ? "kim-em" : "TauCetiProject") + "/" + repo + "/pull/" + n;
  }
  // Plain text with `code` and Repo#123 references; nothing else is interpreted.
  function rich(text) {
    var out = [];
    String(text || "").split(/(`[^`]+`)/).forEach(function (part) {
      if (/^`[^`]+`$/.test(part)) { out.push(el("code", "", part.slice(1, -1))); return; }
      var last = 0, m; REF.lastIndex = 0;
      while ((m = REF.exec(part))) { out.push(part.slice(last, m.index), link(refUrl(m[1], m[2]), m[0])); last = m.index + m[0].length; }
      out.push(part.slice(last));
    });
    return out;
  }
  function days(since) { return (Date.now() - Date.parse(since)) / 864e5; }
  function ago(since) {
    var d = days(since);
    return d < 1 / 24 ? "under an hour" : d < 1 ? Math.round(d * 24) + " h" : d < 1.5 ? "1 day" : Math.round(d) + " days";
  }
  function mine(p) { return ME.indexOf(p.author) >= 0; }
  function others(list) { return (list || []).filter(function (x) { return ME.indexOf(x) < 0; }); }
  function waits(p) { var t = p.turn || {}; return t.since || p.pushed || p.created; }

  // What stands between this pull request and a merge: [kind, text]
  function blockers(p, e, t) {
    var b = [], ci = p.ci || {}, turn = p.turn || {};
    if (p.draft) b.push(["warn", "Still a draft"]);
    if (p.conflict) b.push(["bad", "Merge conflict"]);
    if (ci.state === "failing") b.push(["bad", "Failing check: " + (ci.failing || []).join(", ")]);
    else if (ci.state === "awaiting_approval") b.push(["warn", "CI waits for a maintainer to let it run"]);
    else if (ci.state && ci.state !== "green") b.push(["warn", "CI: " + ci.state.replace(/_/g, " ")]);
    (p.stacked_on || []).filter(function (r) { return t.open[r]; }).forEach(function (r) { b.push(["warn", "Stacked on " + r]); });
    if (e) {
      (e.depends_on || []).forEach(function (d) {
        if (t.merged[d.ref] || (p.stacked_on || []).indexOf(d.ref) >= 0) return;
        b.push(["warn", "Depends on " + d.ref]);
      });
      var n = (e.open_issues || []).filter(function (i) { return i.blocking; }).length;
      if (n) b.push(["bad", n + " unaddressed blocking issue" + (n > 1 ? "s" : "")]);
    }
    others(turn.changes_requested_by).forEach(function (w) { b.push(["bad", w + " has requested changes"]); });
    if ((turn.changes_requested_by || []).some(function (w) { return ME.indexOf(w) >= 0; }))
      b.push(["warn", "Your account’s earlier change request still stands"]);
    return b;
  }

  function analysis(e) {
    var d = el("details", "", el("summary", "", "Upsides and downsides"));
    d.append(el("p", "", rich(e.judgement)));
    if (e.upsides.length) d.append(el("h4", "", "Upsides"), el("ul", "", e.upsides.map(function (u) { return el("li", "", rich(u)); })));
    d.append(el("h4", "", "Downsides"));
    d.append(e.downsides.length ? el("ul", "", e.downsides.map(function (x) {
      var li = el("li", "", [el("span", "weight " + x.weight, x.weight[0].toUpperCase() + x.weight.slice(1) + ": ")].concat(rich(x.text)));
      if (x.fix) li.append(el("span", "fix", ["To reduce it: "].concat(rich(x.fix))));
      return li;
    })) : el("p", "small", "None that matter."));
    if (e.depends_on.length) d.append(el("h4", "", "Must come first"), el("ul", "", e.depends_on.map(function (x) { return el("li", "", rich(x.ref + ": " + x.why)); })));
    if (e.limits) d.append(el("h4", "", "Not checked"), el("p", "", rich(e.limits)));
    d.append(el("p", "small", "Analysis by " + e.by + " at " + (e.judged_head || e.head).slice(0, 9) + "."));
    return d;
  }
  function issues(e) {
    if (!e.open_issues.length) return null;
    var d = el("details", "", el("summary", "", "Unaddressed review points (" + e.open_issues.length + ")"));
    d.append(el("ul", "", e.open_issues.slice().sort(function (a, b) { return b.blocking - a.blocking; }).map(function (i) {
      return el("li", "", [el("span", "weight " + (i.blocking ? "serious" : "minor"), i.blocking ? "Blocking: " : "Not blocking: ")]
        .concat(rich(i.text), [" ("], i.url ? [link(i.url, i.who)] : [i.who], [")"]));
    })));
    return d;
  }
  function card(p, e, tags) {
    var a = el("article"); a.id = p.id.replace(/[^A-Za-z0-9]+/g, "-");
    a.append(el("h3", "", link(p.url, p.title)));
    a.append(el("p", "meta", [link(p.url, p.id), " by " + p.author + ", opened " + ago(p.created) + " ago"].concat(e && e.review_url ? [", ", link(e.review_url, "Claude’s review")] : [])));
    if (e) a.append(el("p", "what", rich(e.what)));
    a.append(el("ul", "tags", tags.map(function (t) { return el("li", t[0], t[1]); })));
    if (e) { a.append(analysis(e)); var i = issues(e); if (i) a.append(i); }
    else a.append(el("p", "small", "No analysis yet."));
    return a;
  }
  var WORTH = { "yes": ["good", "Good idea"], "yes, with changes": ["warn", "Good idea with changes"], "unclear": ["warn", "Unclear whether it is worth it"], "no": ["bad", "Not worth it as it stands"] };

  function render(evals, tr, live) {
    var t = { open: {}, merged: {} };
    tr.prs.forEach(function (p) { t.open[p.id] = p; });
    (tr.resolved || []).forEach(function (r) { if (r.outcome === "merged") t.merged[r.id] = r; });
    var S = { ready: [], not: [], own: [], stalled: [], moved: [] }, inReview = 0;
    tr.prs.forEach(function (p) {
      var e = evals.prs[p.id], turn = p.turn || {}, fresh = e && e.head === p.head, tags = e ? [WORTH[e.worth_it]] : [];
      if (((p.ci || {}).approval || []).length) tags.push(["", "Needs a maintainer’s approval for: " + p.ci.approval.join(", ")]);
      if (p.decision === "REVIEW_REQUIRED") tags.push(["", "GitHub still requires a code owner’s approval"]);
      var b = blockers(p, fresh ? e : null, t);
      if (mine(p)) {
        var ok = others(turn.approved_by);
        if (ok.length) {
          tags = tags.concat([["good", "Approved by " + ok.join(", ")]], others(turn.stale_approval).length ? [["warn", "Changed since the approval"]] : [], b.length ? b : [["good", "Nothing else in the way"]]);
          if (e && !fresh) tags.push(["warn", "Changed since the analysis"]);
          S.own.push([p, e, tags, b.length]);
        } else if (turn.who !== "author" && days(waits(p)) >= STALL_DAYS) {
          tags = [["warn", "Waiting " + ago(waits(p)) + (turn.on && turn.on.length ? " for " + turn.on.join(", ") : " with no reviewer")]].concat(tags, b);
          S.stalled.push([p, e, tags, waits(p)]);
        } else inReview++;
        return;
      }
      if (!e || e.verdict !== "pass") { inReview++; return; }
      if (!fresh) { S.moved.push([p, e]); return; }
      if (b.length) S.not.push([p, e, tags.concat(b), b.length]);
      else S.ready.push([p, e, tags.concat([["good", "Ready to merge"]]), 0]);
    });
    var rank = { "yes": 0, "yes, with changes": 1, "unclear": 2, "no": 3 };
    function order(x, y) { return (x[1] ? rank[x[1].worth_it] : 4) - (y[1] ? rank[y[1].worth_it] : 4) || x[3] - y[3] || (x[0].created < y[0].created ? -1 : 1); }
    S.ready.sort(order); S.not.sort(order); S.own.sort(function (x, y) { return x[3] - y[3]; }); S.stalled.sort(function (x, y) { return x[3] < y[3] ? -1 : 1; });
    var main = document.getElementById("main"), toc = document.getElementById("toc"); main.textContent = ""; toc.textContent = "";
    [["ready", "Ready to merge", "Passed review at the current head, with no conflict, green CI and nothing open that blocks.", "None right now."],
     ["not", "Passed review, not ready yet", "The code passed review; the tags say what is left.", "None right now."],
     ["own", "Your PRs approved by someone else", "Approved on GitHub by a person other than you.", "None right now."],
     ["stalled", "Your PRs that need a reviewer", "No approval, and waiting on someone else for " + STALL_DAYS + " days or more. Claude’s own review does not count as an answer.", "None right now."]
    ].forEach(function (s) {
      toc.append(el("a", "", [el("b", "", String(S[s[0]].length)), " " + s[1]])); toc.lastChild.href = "#" + s[0];
      var sec = el("section", "", [el("h2", "", s[1]), el("p", "lede", s[2])]); sec.id = s[0];
      if (S[s[0]].length) S[s[0]].forEach(function (x) { sec.append(card(x[0], x[1], x[2])); }); else sec.append(el("p", "empty", s[3]));
      main.append(sec);
    });
    if (S.moved.length) {
      var m = el("section", "", [el("h2", "", "Passed earlier, changed since"), el("p", "lede", "A follow-up review is due or running.")]);
      S.moved.forEach(function (x) { m.append(el("div", "row", [link(x[0].url, x[0].id + ": " + x[0].title), el("span", "small", x[0].author)])); });
      main.append(m);
    }
    document.getElementById("status").textContent = tr.prs.length + " open infrastructure PRs; " + inReview + " are still in review and not listed. Merge status " +
      (live ? "" : "(saved copy, the live data could not be read) ") + "from " + ago(tr.generated_at) + " ago; analyses updated " + ago(evals.updated) + " ago.";
    if (location.hash) { var h = document.getElementById(location.hash.slice(1)); if (h) h.scrollIntoView(); }
  }
  function get(u) { return fetch(u, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(u + ": HTTP " + r.status); return r.json(); }); }
  Promise.all([get("data/evals.json"), get(LIVE).then(function (d) { return [d, true]; }, function () { return get("data/tracker.json").then(function (d) { return [d, false]; }); })])
    .then(function (r) { render(r[0], r[1][0], r[1][1]); })
    .catch(function (e) { document.getElementById("status").textContent = "The data could not be loaded: " + e.message; });
})();
