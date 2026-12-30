"use strict";

const { installCommands, catalog, evalBenchmark, scenarios, scorecard } = window.SKILLS_SITE_DATA;
const { evals, meta, activation, overhead } = evalBenchmark;
const byId = id => document.getElementById(id);

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function icon(id) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS(svg.namespaceURI, "use");
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", "#" + id);
  svg.append(use);
  return svg;
}

// Follow the system until the visitor chooses a theme.
applyTheme();
systemTheme.addEventListener("change", applyTheme);
byId("theme").addEventListener("click", () => {
  preference = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme();
  try { localStorage.setItem("color-scheme", preference); } catch {}
});

const header = document.querySelector("header");
const menu = byId("menu");
function updateHeader() {
  header.classList.toggle("raised", scrollY > 6);
}
updateHeader();
window.addEventListener("scroll", updateHeader, { passive: true });
function closeMenu() {
  menu.setAttribute("aria-expanded", "false");
}
menu.addEventListener("click", () => {
  const opening = menu.getAttribute("aria-expanded") !== "true";
  menu.setAttribute("aria-expanded", opening);
  if (opening) byId("links").querySelector("a").focus();
});
document.addEventListener("click", event => {
  if (!menu.contains(event.target)) closeMenu();
});
document.addEventListener("focusin", event => {
  if (!header.contains(event.target)) closeMenu();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
    closeMenu();
    menu.focus();
  }
});
matchMedia("(max-width: 850px)").addEventListener("change", closeMenu);

for (const dialog of document.querySelectorAll("dialog")) {
  dialog.querySelector(".dialog-heading button").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
  });
}

const method = byId("method");
const bundle = byId("package");
const install = byId("install");
bundle.replaceChildren(...Array.from(byId("skill").options, option => option.cloneNode(true)));
function updateCommand() {
  const entry = installCommands[method.value];
  bundle.hidden = method.value !== "npx";
  const suffix = !bundle.hidden && bundle.value ? "/skills/" + bundle.value : "";
  install.querySelector("code").textContent = entry.code + suffix;
  byId("install-note").textContent = entry.note.replaceAll("`", "");
  install.querySelector("[role=status]").textContent = "";
  install.querySelector(".command use").setAttribute("href", "#copy");
}
byId("more").addEventListener("click", () => {
  updateCommand();
  install.showModal();
});
method.addEventListener("change", updateCommand);
bundle.addEventListener("change", updateCommand);

for (const row of document.querySelectorAll(".command")) {
  const button = row.querySelector("button");
  const code = row.querySelector("code");
  const status = row.querySelector("[role=status]");
  const symbol = button.querySelector("use");
  let reset;
  button.addEventListener("click", async () => {
    clearTimeout(reset);
    try {
      await navigator.clipboard.writeText(code.textContent);
      status.textContent = "Copied!";
      symbol.setAttribute("href", "#check");
    } catch {
      const selection = getSelection();
      selection.selectAllChildren(code);
      status.textContent = "Select and copy the command";
    }
    reset = setTimeout(() => {
      status.textContent = "";
      symbol.setAttribute("href", "#copy");
    }, 2100);
  });
}

// Benchmark summary and drill-down.
function bar(value, total, tag = "div") {
  const fill = element(tag);
  fill.style.width = (100 * value / total) + "%";
  return fill;
}

for (const [label, passed, rate] of [
  ["Without skill", meta.baselinePassed, meta.baselineRate],
  ["With dotnet skill", meta.skillPassed, meta.skillRate]
]) {
  const metric = element("div", null, "metric");
  const track = element("div", null, "track");
  track.append(bar(passed, meta.totalExpectations));
  metric.append(element("span", label), element("strong", `${passed}/${meta.totalExpectations} (${rate}%)`), track);
  byId("totals").append(metric);
}

byId("methodology").textContent =
  `On ${meta.date}, we ran a single blind comparison with ${overhead.deterministicCount} automated checks and ${overhead.llmRubricCount} checks graded by a model. ` +
  `The skill activated correctly on ${activation.passed} of ${activation.total} trigger queries. ` +
  `Average time rose from ${overhead.avgBaselineDurationSec}s to ${overhead.avgSkillDurationSec}s and average output from ${overhead.avgBaselineOutputTokens} to ${overhead.avgSkillOutputTokens} tokens. ` +
  `The skill itself added about ${overhead.skillContextTokens} context tokens.`;

const task = byId("task");
const outcome = byId("outcome");
const report = byId("report");
for (const item of evals) {
  task.add(new Option(item.label, item.scenarioId));
  const button = element("button", item.label);
  button.setAttribute("aria-haspopup", "dialog");
  const bars = element("span", null, "task-bars");
  bars.append(bar(item.baseline, item.total, "i"), bar(item.skill, item.total, "i"));
  const score = element("span", null, "score");
  score.append(`${item.baseline}/${item.total}`, icon("arrow"), element("strong", `${item.skill}/${item.total}`));
  button.append(bars, score, icon("external"));
  button.addEventListener("click", () => openReport(item.scenarioId));
  byId("tasks").append(button);
}

function codeExample(label, example, lines) {
  const section = element("section");
  const code = element("code");
  example.code.split("\n").forEach((line, index) => {
    code.append(element("span", line, lines.includes(index + 1) ? "highlight" : ""));
  });
  const pre = element("pre");
  pre.tabIndex = 0;
  pre.setAttribute("aria-label", label + " code");
  pre.append(code);
  const notes = element("ul");
  for (const note of example.callouts) notes.append(element("li", note));
  section.append(element("h3", label), element("strong", example.file), pre, notes);
  return section;
}

function showTask() {
  const comparison = byId("comparison");
  comparison.replaceChildren();
  const item = evals.find(entry => entry.scenarioId === task.value);
  if (item) {
    const example = scenarios.find(entry => entry.id === task.value);
    const details = element("details");
    const diff = element("div", null, "diff");
    diff.append(
      codeExample("Without skill", example.baseline, example.baseline.warnLines),
      codeExample("With dotnet skill", example.skill, example.skill.passLines)
    );
    details.append(
      element("summary", "Illustrative code comparison"),
      element("h3", example.title),
      element("p", example.summary),
      element("strong", "Example prompt"),
      element("p", example.prompt),
      diff
    );
    comparison.append(
      element("p", `Without the skill, ${item.baseline} of ${item.total} checks passed in ${item.baselineSec}s (${item.baselineTokens} output tokens). With the skill, ${item.skill} passed in ${item.skillSec}s (${item.skillTokens} output tokens).`),
      details
    );
  }
  showChecks();
}

function showChecks() {
  const matches = scorecard.filter(row => {
    if (task.value && row.scenarioId !== task.value) return false;
    switch (outcome.value) {
      case "wins": return row.skill && !row.baseline;
      case "both": return row.skill && row.baseline;
      case "gaps": return !row.skill;
      default: return true;
    }
  });
  byId("check-count").textContent = matches.length ? `Graded checks (${matches.length})` : "No checks match these filters.";
  byId("checks").replaceChildren(...matches.map(row => {
    const details = element("details");
    const summary = element("summary");
    const rule = element("span");
    const grader = row.grader === "llm-rubric" ? "Model rubric" : "Automated";
    rule.append(element("small", row.evalLabel + " · " + grader), row.rule);
    const status = passed => element("b", passed ? "Pass" : "Miss", passed ? "" : "miss");
    const score = element("span", null, "score");
    score.append(status(row.baseline), icon("arrow"), status(row.skill));
    score.setAttribute("role", "img");
    score.setAttribute("aria-label", `Without skill ${row.baseline ? "pass" : "miss"}, with skill ${row.skill ? "pass" : "miss"}`);
    summary.append(rule, score);
    details.append(summary, element("p", row.evidence));
    return details;
  }));
}

function openReport(id) {
  task.value = id;
  outcome.value = "all";
  showTask();
  report.showModal();
  report.scrollTop = 0;
}
task.addEventListener("change", showTask);
outcome.addEventListener("change", showChecks);
byId("all-checks").addEventListener("click", () => openReport(""));

// Reference catalog
const search = byId("search");
const skill = byId("skill");
const expand = byId("expand");
const pageSize = 6;
function showCatalog(expanded = false) {
  const query = search.value.toLowerCase().trim();
  const matches = catalog.filter(item =>
    (!skill.value || item.skill === skill.value) &&
    [item.name, item.skill, item.scope].some(value => value.toLowerCase().includes(query))
  );
  const files = expanded ? matches : matches.slice(0, pageSize);
  byId("count").textContent = files.length ? `${files.length} of ${matches.length} files` : "No matching files";
  byId("files").replaceChildren(...files.map(item => {
    const li = element("li");
    const link = element("a");
    const view = item.name.endsWith("/") ? "tree" : "blob";
    link.href = `https://github.com/TimyVillarmia/skills/${view}/main/${item.path}`;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.append(item.skill, element("strong", item.name), element("span", item.scope), icon("external"));
    li.append(link);
    return li;
  }));
  expand.hidden = matches.length <= pageSize;
  expand.setAttribute("aria-expanded", expanded);
  expand.textContent = expanded ? "Show fewer files" : `Show all ${matches.length} files`;
}
expand.addEventListener("click", () => {
  const expanded = expand.getAttribute("aria-expanded") === "true";
  showCatalog(!expanded);
  if (expanded) byId("catalog").scrollIntoView();
});
search.addEventListener("input", () => showCatalog());
skill.addEventListener("change", () => showCatalog());
for (const link of document.querySelectorAll('a[href="#catalog"]')) {
  link.addEventListener("click", () => {
    skill.value = link.dataset.skill || "";
    search.value = "";
    showCatalog();
  });
}
showCatalog();
