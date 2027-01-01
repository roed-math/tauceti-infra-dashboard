# Tau Ceti infrastructure: merge decisions

A personal dashboard for [roed-math](https://github.com/roed-math):
**https://roed-math.github.io/tauceti-infra-dashboard/**

It lists open pull requests on [Tau Ceti](https://taucetiproject.org)'s infrastructure that have passed review, what
still stands in the way of merging each one, and an analysis of its upsides and downsides. It also lists roed-math's
own pull requests that someone else has approved, and those that have waited two days or more for a reviewer.

- `data/evals.json`: the analyses, written by Claude after reviewing each pull request and published by the
  session that coordinates the reviews. An entry is removed when its pull request is merged or closed.
- `data/tracker.json`: a copy of the project's [tracker data](https://taucetiproject.org/infra.html), used only when
  the live data cannot be read.
- `app.js` combines the two in the browser, so merge status is at most about ten minutes old.
