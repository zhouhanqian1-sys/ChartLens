const data = window.DEMO_DATA;
const {caseLabel, highestRatio, CLASSIFICATION, modelOutputLabel, featureCell} = window.ChartLensClient;
const timeline = window.DemoTimeline;
const byId = (id) => document.getElementById(id);
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
const option = (value, label, selected = false) =>
  `<option value="${esc(value)}"${selected ? " selected" : ""}>${esc(label)}</option>`;
const dateFull = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
function dateLabel(date) {
  const stamp = Date.parse(String(date ?? "").slice(0, 10) + "T00:00:00Z");
  if (!Number.isFinite(stamp)) return "Undated";
  const clock = /[T ](\d{2}:\d{2})/.exec(date)?.[1];
  return dateFull.format(stamp) + (clock ? " · " + clock : "");
}
// Calendar date plus where it falls in the pregnancy ("36w6d", "2 d postpartum").
const pregnancyTiming = (date) => timeline.timing(current, date);
const when = (date) => {
  const timing = pregnancyTiming(date);
  return dateLabel(date) + (timing ? " · " + timing : "");
};
const mrn = caseLabel;
// A blood pressure reading at or above 140/90 is shown in red. This is the only
// value the tool marks as abnormal; the cut-off is the one already drawn on the chart.
const isRaised = (record) => record?.name === "Blood pressure" && (record.measurements ?? []).some(({ label, value }) =>
  (label === "Systolic" && value >= 140) || (label === "Diastolic" && value >= 90));
const raisedClass = (record) => isRaised(record) ? " raised" : "";
function recordTypeCell(record) {
  const kind = `<span class="kind">${hit(record.kind)}</span>`;
  if (record.kind === "Medication" && ["Prescribing", "Dispensing"].includes(record.medicationSubtype)) {
    return `${kind}<small>(${hit(record.medicationSubtype)})</small>`;
  }
  return kind;
}
const sentences = typeof Intl.Segmenter === "function" ? new Intl.Segmenter("en", { granularity: "sentence" }) : null;

/* ---------- Assessment form definition ----------
   The wording of each definition is a study decision. Edit it here; the form,
   the validation and the results file all follow this list. "brief" is always
   shown under the question; "definition" (optional) is the full text behind
   the information icon. */
const JUDGMENTS = [
  ["Present", "Present", "The chart documents findings that meet the definition."],
  ["Absent", "Absent", "The chart has the information needed, and it does not meet the definition."],
  ["Insufficient evidence", "Cannot tell", "The information needed is missing or contradictory."],
];
const OUTCOMES = [
  {
    name: "HDP", column: "hdp", title: "Hypertensive disorder of pregnancy (HDP)",
    brief: "New hypertension after 20 weeks, preeclampsia, eclampsia or HELLP syndrome.",
    definition: "New hypertension after 20 weeks (systolic ≥140 or diastolic ≥90 mmHg on two occasions at least 4 hours apart), preeclampsia, eclampsia, HELLP syndrome, or preeclampsia superimposed on chronic hypertension. Chronic hypertension on its own is not HDP; tick the box below instead.",
    followUp: {
      name: "hdp_type", label: "Which type?", options: [
        "Gestational hypertension", "Preeclampsia without severe features", "Preeclampsia with severe features",
        "Eclampsia or HELLP syndrome", "Preeclampsia superimposed on chronic hypertension", "Type not clear from the chart",
      ],
    },
    checkbox: { name: "chronic_htn", label: "Chronic hypertension is documented (before pregnancy or before 20 weeks)" },
  },
  {
    name: "GDM", column: "gdm", title: "Gestational diabetes (GDM)",
    brief: "Diabetes first diagnosed in this pregnancy.",
    definition: "Diabetes first diagnosed in this pregnancy: an abnormal oral glucose tolerance test, or a documented clinician diagnosis of gestational diabetes. One abnormal 1-hour screen without confirmation is not enough. Diabetes that existed before pregnancy is not GDM.",
  },
  {
    name: "SGA", column: "sga", title: "Small for gestational age (SGA)",
    brief: "Birth weight below the 10th percentile for gestational age and sex.",
  },
  {
    name: "Other APO", column: "other_apo", title: "Another adverse pregnancy outcome",
    brief: "Any other adverse outcome, such as preterm birth before 37 weeks, stillbirth or placental abruption.",
    followUp: { name: "other_apo_detail", label: "Which outcome? (optional)", text: true },
  },
];
const OUTCOME_NAMES = OUTCOMES.map(({ name }) => name);
const OVERALL = "Overall APO";
const CONFIDENCE = ["Low", "Moderate", "High"];

const tabs = Array.from(document.querySelectorAll(".entry[data-tab]"));
const panel = byId("chart-panel");
const search = byId("chart-search");
const order = byId("time-order");
const form = byId("assessment");
const exportResults = byId("export-results");
const progress = data.cases.map(() => ({fields: {}, overallManual: false, editing: false, timing: null}));
const pageSize = 12;
const leadLimit = 6;
const rosterPageSize = 100;
let rosterPage = 0;

let caseIndex;
let renderedCaseIndex;
let current;
let tab;
let noteId;
let recordId;
let type;
let selectedLead;
let allLeads;
let recordPage;
let chartText;
let unsaved = false;
const openTabs = [];
let activeView = "home";
const tickNow = () => performance.now();

/* ---------- Chart: model classification, key measurements, model details ---------- */

// Escaped text with every occurrence of the current chart search marked.
function hit(text) {
  text = String(text ?? "");
  const query = search.value.trim().toLowerCase();
  if (!query) return esc(text);
  const lower = text.toLowerCase();
  let html = "";
  let cursor = 0;
  for (let at = lower.indexOf(query); at >= 0; at = lower.indexOf(query, cursor)) {
    html += `${esc(text.slice(cursor, at))}<mark class="hit">${esc(text.slice(at, at + query.length))}</mark>`;
    cursor = at + query.length;
  }
  return html + esc(text.slice(cursor));
}

function matchedText(text, matches, prefix = "mention", plain = esc) {
  const sorted = matches.map(({ lead, index }) => ({
    lead, index, start: Number.isInteger(lead.start) && text.slice(lead.start, lead.end) === lead.match
      ? lead.start : text.indexOf(lead.match),
  }))
    .filter(({ start }) => start >= 0).sort((a, b) => a.start - b.start);
  let html = "";
  let cursor = 0;
  for (const { lead, index, start } of sorted) {
    if (start < cursor) continue;
    const marker = index === null ? "" : ` id="${prefix}-${index}" tabindex="-1"`;
    const active = index !== null && index === selectedLead ? ' class="target"' : "";
    html += `${plain(text.slice(cursor, start))}<mark${marker}${active}>${plain(lead.match)}</mark>`;
    cursor = start + lead.match.length;
  }
  return html + plain(text.slice(cursor));
}

function renderKeyMeasurements() {
  const measured = (test) => current.records.filter((record) => record.measurements?.length && test(record.name));
  const value = (record, label) => record.measurements.find((item) => item.label === label)?.value;
  const top = (records, score) => records.reduce((best, record) => !best || score(record) > score(best) ? record : best, null);
  const tiles = [];

  const pressures = measured((name) => name === "Blood pressure");
  const highest = top(pressures, (record) => value(record, "Systolic") * 1000 + value(record, "Diastolic"));
  const raised = pressures.filter((record) => value(record, "Systolic") >= 140 || value(record, "Diastolic") >= 90).length;
  tiles.push(["HDP", "Highest blood pressure", highest, highest?.value,
    highest && `${when(highest.date)}. ${raised} of ${pressures.length} readings at or above 140/90.`]);

  const proteins = current.records.filter(record => record.name === "Urine protein/creatinine ratio");
  const {record: protein, note: ratioNote} = highestRatio(proteins);
  tiles.push(["HDP", "Highest urine protein/creatinine", protein, protein?.value,
    protein && `${when(protein.date)}. ${proteins.length} ${proteins.length === 1 ? "result" : "results"} in chart.`,
    ratioNote]);

  const latest = (test) => ({record: measured(test).at(-1), note: ""});
  const {record: glucose, note: glucoseNote} = latest(name => /\b(?:glucose (?:challenge|tolerance)|OGTT)\b/i.test(name));
  tiles.push(["GDM", "Glucose screening", glucose, glucose?.value || "Result unavailable",
    glucose && `${glucose.name}, ${when(glucose.date)}. ${glucoseNote}`.trim(), glucoseNote]);

  const {record: weight, note: weightNote} = latest(name => name === "Birth weight");
  const percentile = weight?.fields["Percentile for gestational age"];
  tiles.push(["SGA", "Birth weight", weight, weight?.value || "Result unavailable",
    weight && ((percentile ? `${percentile} percentile for gestational age.` : "Percentile not recorded.") + " " + weightNote).trim(),
    weightNote]);

  byId("keys").innerHTML = tiles.map(([tag, name, record, shown, detail, unavailable]) => {
    const head = `<span class="key-name">${esc(name)} <span class="tag">${tag}</span></span>`;
    return record
      ? `<button type="button" class="key" data-key-record="${esc(record.id)}">${head}
          <span class="key-value${raisedClass(record)}">${esc(shown)}</span><small>${esc(detail)}</small>
          <span class="key-link">View record <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 6h7M6.5 3l3 3-3 3"/></svg></span></button>`
      : `<div class="key">${head}<span class="key-value none">${unavailable || "Not found in this chart"}</span></div>`;
  }).join("");
}

function renderEvidence() {
  const noteLeads = current.leads ?? [];
  const structuredLeads = current.structuredLeads ?? [];
  const count = noteLeads.length + structuredLeads.length;
  const visible = (leads) => allLeads || count <= leadLimit ? leads : leads.slice(0, leadLimit / 2);
  const notes = visible(noteLeads).map((lead, index) => {
    const note = current.notes.find((item) => item.id === lead.noteId);
    const paragraph = note.paragraphs.find((item) => item.id === lead.paragraphId);
    const sentence = sentences && Array.from(sentences.segment(paragraph.text))
      .find(({segment, index}) => Number.isInteger(lead.start) ? index <= lead.start && lead.start < index + segment.length
        : segment.includes(lead.match));
    const excerpt = (sentence?.segment || paragraph.text).trim();
    return `<article class="lead">
      <strong class="lead-title">${esc(lead.concept)}</strong>
      <p class="meta">${esc(note.title)} · ${when(note.date)}</p>
      <p class="excerpt">“${matchedText(excerpt, [{ lead, index: null }])}”</p>
      <button class="text-button" type="button" data-lead="${index}" aria-label="View ${esc(lead.concept)} in the note">View in note</button>
    </article>`;
  });
  const structured = visible(structuredLeads).map((lead) => {
    const records = lead.recordIds.map((id) => current.records.find((record) => record.id === id));
    const buttons = records.map((record) =>
      `<button class="text-button" type="button" data-evidence-record="${esc(record.id)}">${records.length === 1 ? "View record" : `${when(record.date)} · ${esc(record.value || record.name)}`}</button>`);
    return `<article class="lead">
      <strong class="lead-title">${esc(lead.concept)}</strong>
      <p class="meta">${esc(lead.domain)} · recorded ${records.length === 1 ? "once" : records.length + " times"}</p>
      ${records.length === 1 ? `<p class="excerpt">${when(records[0].date)} · ${esc(records[0].value)}</p>${buttons[0]}` :
      `<details open><summary>${records.length} records</summary><div>${buttons.join("")}</div></details>`}
    </article>`;
  });
  const groups = [["Evidence in clinical notes", notes], ["Evidence in diagnoses, medications and procedures", structured]]
    .filter(([, cards]) => cards.length);
  byId("leads").innerHTML = groups.length
    ? groups.map(([label, cards]) => `<div class="evidence-group"><h3>${label}</h3>${cards.join("")}</div>`).join("")
    : `<p class="meta">None of the items the demo model looks for were found in this chart.</p>`;
  byId("model-class").textContent = modelOutputLabel(current);
  const toggle = byId("toggle-leads");
  toggle.hidden = count <= leadLimit;
  toggle.textContent = allLeads ? "Show fewer" : `Show all ${count}`;
  toggle.setAttribute("aria-expanded", String(allLeads));
}

function openModelDetails() {
  const model = data.model;
  const {features = [], concepts = {}, kind = ""} = model ?? {};
  const input = current.input ?? {};
  const probability = model ? current.probability : null;
  const uncertainty = current.uncertainty;
  const coinFlip = Math.LN2;
  const scale = (fraction, low, high) => `<div class="scale" aria-hidden="true">${Number.isFinite(fraction) ? `<i style="left:${(Math.max(0, Math.min(1, fraction)) * 100).toFixed(1)}%"></i>` : ""}</div>
    <div class="scale-ends"><span>${low}</span><span>${high}</span></div>`;
  const rows = features.map((feature) => {
    const concept = concepts[feature] ?? {label: feature, domain: "", code: feature};
    const value = input[feature];
    return `<tr><td>${esc(concept.label)}</td><td>${esc(concept.domain)}</td>
      <td class="${value ? "found" : "not-found"}">${esc(featureCell(value))}</td>
      <td><code>${esc(concept.code)}</code></td></tr>`;
  }).join("");
  const description = kind ? ` (${esc(kind.toLowerCase())})` : "";
  const items = features.length && !model?.partial ? `looks for ${features.length} items in every chart and ` : "";
  const estimate = Number.isFinite(probability);
  const entropy = Number.isFinite(uncertainty);
  detailBody.innerHTML = `<header class="detail-head"><div><h2 id="detail-title">Model details</h2>
    <p class="meta">${esc(mrn(current))} · classified as ${esc(modelOutputLabel(current))}</p></div>
    <button type="button" class="button" data-detail="close">Close</button></header><div class="model-details">
    <p>The illustrative model${description} ${items}assigns a score to each fictional case.
      Review the source records to make your own assessment.</p>
    <dl class="model-numbers">
      <div><dt>Model estimate</dt><dd><b>${estimate ? probability.toFixed(2) : "Not available"}</b>
        ${estimate ? `<span class="meta">about ${Math.round(probability * 100)} in 100</span>` : ""}
        ${scale(probability, "0 · APO unlikely", "1 · APO likely")}
        <p class="meta">Illustrative score for the fictional case.
          Classified as “APO likely” at ${CLASSIFICATION.likelyFrom.toFixed(2)} or above, “APO unlikely” at ${CLASSIFICATION.unlikelyUpTo.toFixed(2)} or below, and “Uncertain” in between.</p></dd></div>
      <div><dt>Model uncertainty</dt><dd><b>${entropy ? uncertainty.toFixed(2) : "Not available"}</b>
        <span class="meta">on a scale of 0 to ${coinFlip.toFixed(2)}</span>
        ${scale(entropy ? uncertainty / coinFlip : null, "0 · lowest entropy", `${coinFlip.toFixed(2)} · highest entropy`)}
        <p class="meta">Binary entropy is highest when the model score is close to 0.5.</p></dd></div>
    </dl>
    <h3>What the model looked for</h3>
    <div class="table-wrap"><table><thead><tr><th scope="col">Item</th><th scope="col">Where it looks</th>
      <th scope="col">Found in this chart</th><th scope="col">Code</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="4">Model input values are unavailable for this episode.</td></tr>'}</tbody></table></div>
    <p class="meta">The model counts occurrences. Use the chart to check dates, context and whether a note rules out a condition.</p></div>`;
  detail.showModal();
}

// Opens a patient from the list. Choosing a patient is the explicit start:
// a new review starts its clock, a paused one resumes, a submitted one is shown as is.
function openCase(index) {
  const chart = data.cases[index];
  if (!chart) return;
  if (caseIndex !== index) pauseCurrent();
  caseIndex = index;
  current = chart;
  byId("patient").textContent = mrn(current);
  if (!openTabs.includes(index)) openTabs.push(index);
  const item = progress[index];
  if (!item.timing) {
    item.timing = {
      startTick: tickNow(), startedAt: new Date().toISOString(),
      interruptionStartTick: null, interruptionMs: 0, submitTick: null, submittedAt: null, revisedAt: null,
    };
  } else if (!item.timing.submittedAt && item.timing.interruptionStartTick !== null) {
    item.timing.interruptionMs += Math.max(0, tickNow() - item.timing.interruptionStartTick);
    item.timing.interruptionStartTick = null;
  }
  showView("review");
  renderAssessment();
  renderChart();
  window.scrollTo(0, 0);
}

function pauseCurrent() {
  const timing = progress[caseIndex]?.timing;
  if (isReviewing(timing)) {
    timing.interruptionStartTick = tickNow();
  }
}

function showView(view) {
  activeView = view;
  byId("home").hidden = view !== "home";
  byId("review").hidden = view !== "review";
  if (view !== "review") {
    pauseCurrent();
    window.scrollTo(0, 0);
  }
  renderProgress();
}

// The row of tabs under the header: the patient list, then one tab per opened patient.
function renderTabs() {
  const tab = (current_, main, close = "") => `<span class="tab"${current_ ? ' aria-current="page"' : ""}>${main}${close}</span>`;
  byId("tabbar").innerHTML = tab(activeView === "home",
    `<button type="button" class="tab-main" data-view-tab="home">Demo cases</button>`) +
    openTabs.map((index) => {
      const item = data.cases[index];
      return tab(activeView === "review" && index === caseIndex,
        `<button type="button" class="tab-main" data-view-tab="${index}">${esc(mrn(item))} <small class="meta">${caseStatus(progress[index])}</small></button>`,
        `<button type="button" class="tab-close" data-close-tab="${index}" aria-label="Close ${esc(mrn(item))}" title="Close this tab. The patient stays in the list.">×</button>`);
    }).join("");
}

function closeTab(index) {
  openTabs.splice(openTabs.indexOf(index), 1);
  if (activeView === "review" && index === caseIndex) showView("home");
  else renderTabs();
}

function renderChart() {
  if (renderedCaseIndex === caseIndex) return;
  renderedCaseIndex = caseIndex;
  noteId = null;
  recordId = null;
  type = "all";
  selectedLead = null;
  allLeads = false;
  recordPage = 0;
  search.value = "";
  const facts = [
    ["Age at delivery", current.maternalAge],
    ["Gestational age at delivery", current.gestation],
    ["Gravida / parity", current.gravidaParity],
    ["Delivery date", dateLabel(current.deliveryDate)],
    ["Discharge date", current.dischargeDate && dateLabel(current.dischargeDate)],
  ];
  byId("case-facts").innerHTML = facts.map(([name, value]) =>
    `<div><dt>${esc(name)}</dt><dd>${esc(value || "—")}</dd></div>`).join("");
  chartText = new Map([
    ...current.records.map((record) => [record.id, [record.name, record.kind, record.medicationSubtype, record.date, record.value, ...Object.values(record.fields)]]),
    ...current.notes.map((note) => [note.id, [note.title, note.date, ...note.paragraphs.map(({ text }) => text)]]),
  ].map(([id, values]) => [id, values.join("\n").toLowerCase()]));
  renderKeyMeasurements();
  renderEvidence();
  byId("count-notes").textContent = `(${current.notes.length})`;
  byId("count-records").textContent = `(${current.records.length})`;
  tab = null;
  showTab("timeline");
}

/* ---------- Chart: tabs ---------- */

function filteredChart() {
  const query = search.value.trim().toLowerCase();
  const descending = order.value === "Newest first";
  const filter = (items) => items.filter((item) => chartText.get(item.id).includes(query))
    .sort((a, b) => !a.date ? Number(Boolean(b.date)) : !b.date ? -1 :
      (descending ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)));
  return { records: filter(current.records), notes: filter(current.notes), order: order.value, query };
}

function renderNotes(notes) {
  if (!notes.length) {
    panel.innerHTML = '<p class="meta">No notes match this search.</p>';
    return;
  }
  const note = notes.find((item) => item.id === noteId) || notes[0];
  const noteLeads = current.leads ?? [];
  const related = noteLeads.map((lead, index) => ({ lead, index })).filter(({ lead }) => lead.noteId === note.id);
  const active = noteLeads[selectedLead];
  const searching = Boolean(search.value.trim());
  const position = notes.indexOf(note) + 1;
  panel.innerHTML = `<div class="notes-layout">
    <nav class="note-list" aria-label="All notes">
      <h3>${searching ? `${notes.length} of ${current.notes.length} notes match` : `All ${notes.length} notes`}</h3>
      ${notes.map((item) => `<button type="button" class="note-choice" data-note="${esc(item.id)}" aria-current="${item.id === note.id}">
      <span>${hit(item.title)}</span><small>${when(item.date)}${noteLeads.some((lead) => lead.noteId === item.id) ? " · has model evidence" : ""}</small></button>`).join("")}
    </nav>
    <div class="note-view">
      <div class="toolbar"><h3 id="note-heading" tabindex="-1">${hit(note.title)}</h3><span class="meta">Note ${position} of ${notes.length}</span></div>
      <p class="meta">${when(note.date)}${note.source ? " · " + esc(note.source) : ""}${related.length ? " · matched words are in yellow" : ""}${searching ? " · your search is in blue" : ""}</p>
      ${active && active.noteId === note.id ? `<p class="jump-context" role="status">Showing the match for <strong>${esc(active.concept)}</strong>.</p>` : ""}
      <article class="note" aria-label="Full note text">${note.paragraphs.map((paragraph) =>
        `<p>${matchedText(paragraph.text, related.filter(({ lead }) => lead.paragraphId === paragraph.id), "mention", hit)}</p>`).join("")}</article>
    </div></div>`;
}

function renderStructured(allRecords) {
  const kinds = [...new Set(current.records.map((record) => record.kind))].sort();
  const records = allRecords.filter((record) => type === "all" || record.kind === type);
  const selected = records.find((record) => record.id === recordId);
  const lastPage = Math.max(0, Math.ceil(records.length / pageSize) - 1);
  recordPage = Math.min(recordPage, lastPage);
  const first = recordPage * pageSize;
  const rows = records.slice(first, first + pageSize);
  panel.innerHTML = `<div class="toolbar"><h3>Labs, vitals and other records</h3><label class="field">Show
    <select id="type-select">${option("all", "All record types", type === "all")}
      ${kinds.map((kind) => option(kind, kind, kind === type)).join("")}</select></label></div>
    ${selected ? `<section class="source-detail" aria-labelledby="record-heading">
      <h3 id="record-heading" tabindex="-1">${hit(selected.name)}</h3>
      <p class="meta">${esc(selected.kind)} · ${when(selected.date)} · ${esc(selected.source || selected.id)}</p>
      ${selected.value ? `<p class="excerpt"><strong>${hit(selected.value)}</strong></p>` : ""}
      <dl class="fields">${Object.entries(selected.fields).map(([label, value]) =>
        `<dt>${esc(label)}</dt><dd>${hit(value)}</dd>`).join("")}</dl></section>` : ""}
    ${rows.length ? `<div class="table-wrap"><table class="records" aria-label="Chart records"><thead><tr>
      <th scope="col">Date</th><th scope="col">Type</th><th scope="col">Record</th><th scope="col">Value</th></tr></thead>
      <tbody>${rows.map((record) => `<tr${record.id === selected?.id ? ' class="active"' : ""}>
        <td>${dateLabel(record.date)}<small>${esc(pregnancyTiming(record.date))}</small></td><td>${recordTypeCell(record)}</td><td><button type="button"
          class="record-link" data-record="${esc(record.id)}">${hit(record.name)}</button></td><td class="${raisedClass(record).trim()}">${hit(record.value)}</td></tr>`).join("")}
      </tbody></table></div><div class="table-nav">
        <button type="button" id="prev-records" class="button" data-page="-1"${recordPage === 0 ? " disabled" : ""}>Previous</button>
        <span class="meta">${first + 1}–${first + rows.length} of ${records.length} records</span>
        <button type="button" id="next-records" class="button" data-page="1"${recordPage === lastPage ? " disabled" : ""}>Next</button>
      </div>` : '<p class="meta">No records match this view.</p>'}`;
}

// Opens one part of the chart in place, or closes it when next is null.
function showTab(next) {
  const changed = next !== tab;
  tab = next;
  for (const button of tabs) button.setAttribute("aria-expanded", String(button.dataset.tab === tab));
  byId("chart-open").hidden = !tab;
  if (!tab) return;
  const chart = filteredChart();
  const count = chart.records.length + chart.notes.length;
  const total = current.records.length + current.notes.length;
  byId("chart-count").textContent = search.value.trim() ? `${count} of ${total} notes and records match` : "";
  if (tab === "notes") renderNotes(chart.notes);
  else if (tab === "structured") renderStructured(chart.records);
  else timeline.render(panel, current, chart, openDetail);
  if (changed) panel.scrollTop = 0;
}

function focusDestination(id, block = "nearest") {
  requestAnimationFrame(() => {
    const destination = byId(id);
    if (!destination) return;
    destination.focus({ preventScroll: true });
    destination.scrollIntoView({ block });
  });
}

function openSource(view, id, leadIndex = null) {
  if (!chartText.get(id)?.includes(search.value.trim().toLowerCase())) search.value = "";
  if (view === "notes") {
    noteId = id;
    selectedLead = leadIndex;
    showTab(view);
    focusDestination(leadIndex === null ? "note-heading" : `mention-${leadIndex}`, "center");
  } else {
    if (view !== tab) type = "all";
    recordId = id;
    const index = filteredChart().records.filter((record) => type === "all" || record.kind === type)
      .findIndex((record) => record.id === id);
    recordPage = Math.max(0, Math.floor(index / pageSize));
    showTab(view);
    focusDestination("record-heading", "center");
  }
}

/* ---------- Detail panel: one record or note, shown over the chart ---------- */

const detail = byId("detail");
const detailBody = byId("detail-body");

function openDetail(view, id, leadIndex = null) {
  const head = (title, meta) => `<header class="detail-head"><div><h2 id="detail-title">${esc(title)}</h2>
    <p class="meta">${meta}</p></div><button type="button" class="button" data-detail="close">Close</button></header>`;
  if (view === "notes") {
    const note = current.notes.find((item) => item.id === id);
    const related = (current.leads ?? []).map((lead, index) => ({ lead, index })).filter(({ lead }) => lead.noteId === id);
    const active = current.leads?.[leadIndex];
    const saved = selectedLead;
    selectedLead = leadIndex;
    detailBody.innerHTML = head(note.title, `Clinical note · ${when(note.date)}${note.source ? " · " + esc(note.source) : ""}`) +
      (active ? `<p class="jump-context">Showing the match for <strong>${esc(active.concept)}</strong>.</p>` : "") +
      `<article class="note" aria-label="Full note text">${note.paragraphs.map((paragraph) =>
        `<p>${matchedText(paragraph.text, related.filter(({ lead }) => lead.paragraphId === paragraph.id), "detail-mention")}</p>`).join("")}</article>`;
    selectedLead = saved;
  } else {
    const record = current.records.find((item) => item.id === id);
    const descending = order.value === "Newest first";
    const related = current.records.filter((item) => item.name === record.name && item.kind === record.kind)
      .sort((x, y) => (descending ? -1 : 1) * (x.date ?? "").localeCompare(y.date ?? ""));
    const plotted = Boolean(record.measurements?.length) && related.filter(item =>
      item.measurements?.length && Number.isFinite(Date.parse(item.date))).length > 1;
    detailBody.innerHTML = head(record.name, `${esc(record.kind)} · ${when(record.date)} · ${esc(record.source || record.id)}`) +
      (record.value ? `<p class="detail-value${raisedClass(record)}">${esc(record.value)}</p>` : "") +
      (Object.keys(record.fields).length ? `<dl class="fields">${Object.entries(record.fields).map(([label, value]) =>
        `<dt>${esc(label)}</dt><dd>${esc(value)}</dd>`).join("")}</dl>` : "") +
      (related.length > 1 ? `<section><h3>${esc(record.name)}: all ${related.length} ${plotted ? "readings" : "records"} in this chart</h3>
        ${plotted ? `<div class="tl-view"><figure class="tl-figure"><figcaption id="detail-legend"></figcaption>
          <canvas id="detail-trend" role="img" aria-label="${esc(record.name)} over time. Exact readings below."></canvas></figure></div>` : ""}
        <div class="detail-list"><table class="records"><thead><tr><th scope="col">Date</th><th scope="col">Value</th><th scope="col">Recorded in</th></tr></thead>
          <tbody>${related.map((item) => `<tr${item.id === id ? ' class="active" id="detail-current"' : ""}>
            <td>${dateLabel(item.date)}<small>${esc(pregnancyTiming(item.date))}</small></td>
            <td><button type="button" class="record-link${raisedClass(item)}" data-detail-record="${esc(item.id)}">${esc(item.value || item.name)}</button></td>
            <td>${esc(item.fields.Setting || item.source || "")}</td></tr>`).join("")}</tbody></table></div></section>` : "");
    if (!detail.open) detail.showModal();
    if (plotted) byId("detail-legend").innerHTML = timeline.series(byId("detail-trend"), current, related, id);
  }
  if (!detail.open) detail.showModal();
  (byId(`detail-mention-${leadIndex}`) ?? byId("detail-current"))?.scrollIntoView({ block: "center" });
}

detail.addEventListener("click", (event) => {
  if (event.target === detail) return detail.close();
  const row = event.target.closest("[data-detail-record]");
  if (row) return openDetail("structured", row.dataset.detailRecord);
  if (event.target.closest("[data-detail]")) detail.close();
});

/* ---------- Review time ---------- */

function isReviewing(timing) {
  return Boolean(timing && !timing.submittedAt && timing.interruptionStartTick === null);
}

function reviewDurations(timing, tick = tickNow()) {
  if (!timing) return null;
  const elapsed = (timing.submitTick ?? tick) - timing.startTick;
  const interruption = timing.interruptionMs + (timing.interruptionStartTick === null ? 0 : tick - timing.interruptionStartTick);
  return { elapsed, interruption, adjusted: elapsed - interruption };
}

function formatDuration(milliseconds) {
  const seconds = Math.floor(milliseconds / 1000);
  return [Math.floor(seconds / 60), seconds % 60].map((value) => String(value).padStart(2, "0")).join(":");
}

function updateTimingDisplay() {
  const durations = reviewDurations(progress[caseIndex]?.timing);
  const display = durations ? formatDuration(durations.adjusted) : "00:00";
  const output = byId("timer-adjusted");
  if (output.textContent !== display) output.textContent = display;
}

function caseStatus({ timing }) {
  if (timing?.submittedAt) return "Done";
  if (timing?.interruptionStartTick != null) return "Paused";
  return timing ? "In progress" : "Not started";
}

function renderTiming(timing) {
  const status = caseStatus({ timing });
  const running = status === "In progress";
  const paused = status === "Paused";
  const chartVisible = running || status === "Done";
  byId("chart-content").hidden = !chartVisible;
  byId("chart-lock").hidden = chartVisible;
  form.hidden = !chartVisible;
  for (const button of document.querySelectorAll("[data-action]")) {
    button.hidden = button.dataset.action === "pause" ? !running : !paused;
  }
  byId("timer-state").textContent = paused ? "Paused at" : status === "Done" ? "Review time recorded" : "Review time";
  byId("timer-help").textContent = running ? "Interrupted? Press Pause so the break is not counted."
    : paused ? "Press Resume to return to the chart." : "";
  if (!running && !paused) byId("timer-help").textContent = "";
  byId("timer-help").hidden = status === "Done";
  updateTimingDisplay();
}

// Progress bar, the status of the open patient, and the patient list on the first page.
function renderProgress() {
  const completed = progress.filter((item) => item.timing?.submittedAt).length;
  const total = data.cases.length;
  const bar = byId("progress");
  bar.setAttribute("aria-valuemax", total);
  bar.setAttribute("aria-valuenow", completed);
  byId("progress-fill").style.width = `${total ? (completed / total) * 100 : 0}%`;
  byId("progress-text").textContent = `${completed} of ${total} cases reviewed`;
  const counts = { "In progress": 0, Paused: 0, "Not started": 0 };
  progress.forEach((item) => { const status = caseStatus(item); if (status in counts) counts[status] += 1; });
  byId("progress-breakdown").textContent = Object.entries(counts).filter(([, n]) => n)
    .map(([status, n]) => `${n} ${status.toLowerCase()}`).join(" · ");
  exportResults.disabled = completed === 0;
  renderTabs();
  if (caseIndex !== undefined) {
    const status = byId("case-status");
    status.textContent = caseStatus(progress[caseIndex]);
    status.dataset.status = status.textContent;
  }
  if (activeView !== "home") return;
  const first = rosterPage * rosterPageSize;
  const end = Math.min(first + rosterPageSize, total);
  byId("patient-pages").hidden = total <= rosterPageSize;
  byId("previous-patients").disabled = first === 0;
  byId("more-patients").disabled = end === total;
  byId("patient-range").textContent = `${first + 1}–${end} of ${total} episodes`;
  byId("patient-rows").innerHTML = data.cases.slice(first, end).map((item, offset) => {
    const index = first + offset;
    const { timing, fields, editing } = progress[index];
    const status = caseStatus(progress[index]);
    const durations = reviewDurations(timing);
    const answer = JUDGMENTS.find(([value]) => value === fields[OVERALL])?.[1];
    const action = status === "Not started" ? "Start review" : status === "Done" ? "View" : "Resume";
    return `<tr><td>${esc(mrn(item))}</td><td><span class="status" data-status="${status}">${status}</span></td>
      <td>${durations ? formatDuration(durations.adjusted) : "—"}</td><td>${editing ? "Editing" : status === "Done" && answer ? esc(answer) : "—"}</td>
      <td><button type="button" class="button${status === "Done" ? "" : " primary"}" data-open="${index}"
        aria-label="${action}: ${esc(mrn(item))}">${action}</button></td></tr>`;
  }).join("");
}

/* ---------- Assessment ---------- */

const choices = (name, options) => `<div class="choices">${options.map(([value, label, tip]) =>
  `<label><input type="radio" name="${esc(name)}" value="${esc(value)}" required><span>${esc(label)}</span>${
    tip ? `<span class="tip" role="tooltip">${esc(tip)}</span>` : ""}</label>`).join("")}</div>`;

byId("assessment-fields").innerHTML = OUTCOMES.map((outcome, index) => {
  const { followUp, checkbox } = outcome;
  return `<fieldset class="item"><legend>${index + 1}. ${esc(outcome.title)}</legend>
    <p class="brief">${esc(outcome.brief)}${outcome.definition ? ` <span class="info" tabindex="0" role="button" aria-label="Full definition of ${esc(outcome.name)}">i<span class="tip" role="tooltip">${esc(outcome.definition)}</span></span>` : ""}</p>
    ${choices(outcome.name, JUDGMENTS)}
    ${followUp ? `<label class="field" data-follows="${esc(outcome.name)}" hidden>${esc(followUp.label)}
      ${followUp.text ? `<input type="text" name="${followUp.name}">` :
      `<select name="${followUp.name}">${option("", "Select a type")}${followUp.options.map((item) => option(item, item)).join("")}</select>`}</label>` : ""}
    ${checkbox ? `<label class="check"><input type="checkbox" name="${checkbox.name}"> <span>${esc(checkbox.label)}</span></label>` : ""}
  </fieldset>`;
}).join("") + `<fieldset class="item summary-item"><legend>${OUTCOMES.length + 1}. Overall: any adverse pregnancy outcome</legend>
    ${choices(OVERALL, JUDGMENTS)}
    <p class="meta" id="overall-hint"></p>
  </fieldset>
  <fieldset class="item"><legend>${OUTCOMES.length + 2}. How confident are you in this assessment?</legend>
    ${choices("Confidence", CONFIDENCE.map((level) => [level, level]))}
  </fieldset>`;

function suggestedOverall(fields) {
  const answers = OUTCOME_NAMES.map((name) => fields[name]);
  if (answers.includes("Present")) return "Present";
  if (!answers.every(Boolean)) return "";
  return answers.every((answer) => answer === "Absent") ? "Absent" : "Insufficient evidence";
}

function fillForm(fields) {
  for (const input of form.elements) {
    if (!input.name) continue;
    if (input.type === "radio") input.checked = fields[input.name] === input.value;
    else if (input.type === "checkbox") input.checked = fields[input.name] === "Yes";
    else input.value = fields[input.name] || "";
  }
}

function syncAssessmentFields() {
  const { fields, overallManual } = progress[caseIndex];
  for (const label of form.querySelectorAll("[data-follows]")) {
    const shown = fields[label.dataset.follows] === "Present";
    label.hidden = !shown;
    const control = label.querySelector("input, select");
    control.required = shown && control.tagName === "SELECT";
  }
  const missing = [...OUTCOME_NAMES, OVERALL].some((name) => fields[name] === "Insufficient evidence");
  byId("missing-label").hidden = !missing;
  byId("overall-hint").textContent = !fields[OVERALL] ? "Filled in for you once you answer 1 to 4. You can change it."
    : overallManual ? "" : "Filled in from your answers above. Change it if you disagree.";
}

// The next patient after this one that has not been submitted, or -1.
function nextUnreviewed() {
  const count = data.cases.length;
  for (let step = 1; step < count; step += 1) {
    const index = (caseIndex + step) % count;
    if (!progress[index].timing?.submittedAt) return index;
  }
  return -1;
}

function renderAssessment() {
  const item = progress[caseIndex];
  const { fields, timing } = item;
  const submitted = Boolean(timing?.submittedAt);
  const editable = isReviewing(timing) || (submitted && item.editing);
  fillForm(fields);
  for (const input of form.elements) if (input.name) input.disabled = !editable;
  byId("submit-assessment").hidden = submitted && !item.editing;
  byId("submit-assessment").textContent = item.editing ? "Save changes" : "Submit assessment";
  const settled = submitted && !item.editing;
  const allDone = nextUnreviewed() === -1;
  byId("submitted-box").hidden = !settled;
  byId("next-patient").hidden = allDone;
  byId("assessment-status").hidden = settled;
  byId("assessment-status").textContent = !submitted ? "Submitting stops the clock for this patient."
    : "You are changing your answers. Your review time stays as first recorded.";
  if (settled) {
    byId("submitted-title").textContent = timing.revisedAt ? "Changes saved" : "Assessment submitted";
    byId("submitted-detail").textContent = `${mrn(current)} is done. Review time recorded: ${formatDuration(reviewDurations(timing).adjusted)}.` +
      (allDone ? " All patients are reviewed. Download your results from the patient list." : "");
  }
  syncAssessmentFields();
  renderTiming(timing);
  renderProgress();
}

form.addEventListener("input", ({ target }) => {
  if (!target.name) return;
  const item = progress[caseIndex];
  item.fields[target.name] = target.type === "checkbox" ? (target.checked ? "Yes" : "") : target.value;
  if (target.name === OVERALL) item.overallManual = true;
  else if (OUTCOME_NAMES.includes(target.name) && !item.overallManual) {
    item.fields[OVERALL] = suggestedOverall(item.fields);
    for (const radio of form.querySelectorAll(`input[name="${OVERALL}"]`)) radio.checked = radio.value === item.fields[OVERALL];
  }
  unsaved = true;
  syncAssessmentFields();
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (form.checkValidity()) submitCase(caseIndex);
});

function submitCase(index) {
  const item = progress[index];
  const {timing} = item;
  if (!timing) return;
  if (timing.submittedAt) {
    if (!item.editing) return;
    item.editing = false;
    timing.revisedAt = new Date().toISOString();
  } else {
    if (!isReviewing(timing)) return;
    timing.submitTick = tickNow();
    timing.submittedAt = new Date().toISOString();
  }
  item.submission = {fields: {...item.fields}, overallManual: item.overallManual};
  unsaved = true;
  renderAssessment();
  focusDestination("submitted-box", "center");
}

byId("edit-answers").addEventListener("click", () => {
  progress[caseIndex].editing = true;
  renderAssessment();
});

const actions = {
  pause() {
    pauseCurrent();
    renderAssessment();
    document.querySelector('#chart-lock [data-action="resume"]').focus();
  },
  resume() {
    openCase(caseIndex);
    focusDestination("patient", "start");
  },
};
document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (button) actions[button.dataset.action]();
});

/* ---------- Results file: answers and timing, one row per submitted case ---------- */

exportResults.addEventListener("click", () => {
  const header = ["reviewer_id", "patient_mrn", ...OUTCOMES.flatMap(({ column, followUp, checkbox }) =>
    [column, ...(followUp ? [followUp.name] : []), ...(checkbox ? [checkbox.name] : [])]),
    "overall_apo", "overall_apo_set_by", "confidence", "missing_information", "reviewer_note",
    "started_at_utc", "first_submitted_at_utc", "last_changed_at_utc", "elapsed_seconds", "paused_seconds", "review_seconds"];
  const rows = [header];
  progress.forEach(({ submission, timing }, index) => {
    if (!submission) return;
    const {fields, overallManual} = submission;
    const { elapsed, interruption, adjusted } = reviewDurations(timing);
    rows.push(["Demo reviewer", data.cases[index].mrn, ...OUTCOMES.flatMap(({ name, followUp, checkbox }) => [
      fields[name], ...(followUp ? [fields[name] === "Present" ? fields[followUp.name] : ""] : []),
      ...(checkbox ? [fields[checkbox.name] === "Yes" ? "Yes" : "No"] : []),
    ]), fields[OVERALL], overallManual ? "reviewer" : "filled from outcomes", fields.Confidence,
    fields.missing_reason, fields.rationale, timing.startedAt, timing.submittedAt, timing.revisedAt,
    ...[elapsed, interruption, adjusted].map((milliseconds) => (milliseconds / 1000).toFixed(3))]);
  });
  if (rows.length === 1) return;
  const csv = rows.map((row) => row.map((cell) => `"${String(cell ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n") + "\r\n";
  downloadResults(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  unsaved = progress.some(({fields, submission, editing}) => editing || (!submission && Object.keys(fields).length > 0));
});

function downloadResults(blob) {
  const url = URL.createObjectURL(blob);
  const download = document.createElement("a");
  download.href = url;
  download.download = "chartlens-demo-results.csv";
  document.body.append(download);
  download.click();
  download.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
window.addEventListener("beforeunload", (event) => {
  if (unsaved) {
    event.preventDefault();
    event.returnValue = true;
  }
});

/* ---------- Navigation ---------- */

byId("patient-rows").addEventListener("click", (event) => {
  const button = event.target.closest("[data-open]");
  if (button) openCase(Number(button.dataset.open));
});
byId("previous-patients").addEventListener("click", () => { rosterPage--; renderProgress(); });
byId("more-patients").addEventListener("click", () => { rosterPage++; renderProgress(); });
byId("tabbar").addEventListener("click", (event) => {
  const close = event.target.closest("[data-close-tab]");
  if (close) return closeTab(Number(close.dataset.closeTab));
  const target = event.target.closest("[data-view-tab]")?.dataset.viewTab;
  if (target === "home") showView("home");
  else if (target !== undefined && !(activeView === "review" && Number(target) === caseIndex)) openCase(Number(target));
});
byId("back-list").addEventListener("click", () => showView("home"));
byId("next-patient").addEventListener("click", () => openCase(nextUnreviewed()));
byId("toggle-leads").addEventListener("click", () => {
  allLeads = !allLeads;
  renderEvidence();
});
byId("open-model").addEventListener("click", openModelDetails);
byId("keys").addEventListener("click", (event) => {
  const key = event.target.closest("[data-key-record]");
  if (key) openDetail("structured", key.dataset.keyRecord);
});
byId("leads").addEventListener("click", (event) => {
  const passage = event.target.closest("[data-lead]");
  if (passage) {
    const index = Number(passage.dataset.lead);
    openDetail("notes", current.leads[index].noteId, index);
  }
  const record = event.target.closest("[data-evidence-record]");
  if (record) openDetail("structured", record.dataset.evidenceRecord);
});
panel.addEventListener("click", (event) => {
  const choice = event.target.closest("[data-note]");
  if (choice) {
    noteId = choice.dataset.note;
    selectedLead = null;
    showTab("notes");
    panel.querySelector('.note-choice[aria-current="true"]')?.focus({ preventScroll: true });
    panel.scrollTop = 0;
  }
  const record = event.target.closest("[data-record]");
  if (record) openSource("structured", record.dataset.record);
  const pager = event.target.closest("[data-page]");
  if (pager) {
    recordPage += Number(pager.dataset.page);
    showTab("structured");
    const replacement = byId(pager.id);
    (replacement.disabled ? byId(pager.id === "next-records" ? "prev-records" : "next-records") : replacement).focus();
  }
});
panel.addEventListener("change", (event) => {
  if (event.target.id === "type-select") {
    type = event.target.value;
    recordPage = 0;
  } else return;
  showTab(tab);
  byId(event.target.id).focus();
});
search.addEventListener("input", () => {
  recordPage = 0;
  showTab(tab);
});
order.addEventListener("change", () => {
  recordPage = 0;
  showTab(tab);
});
for (const button of tabs) {
  button.addEventListener("click", () => showTab(tab === button.dataset.tab ? null : button.dataset.tab));
}

const requestedCase = new URLSearchParams(location.search).get("case");
const initialCase = data.cases.findIndex((_, index) => String(index + 1) === requestedCase);
if (initialCase === -1) showView("home");
else openCase(initialCase);

setInterval(() => {
  if (caseIndex !== undefined) updateTimingDisplay();
}, 250);
