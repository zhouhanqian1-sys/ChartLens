(() => {
  const DAY = 86_400_000;
  const PAGE_SIZE = 8;
  const lanes = [
    "Encounter", "Vitals", "Lab", "Diagnosis", "Problem / context",
    "Medication", "Procedure", "Newborn", "Clinical note", "Other",
  ];
  const trendColors = ["#1F5FA8", "#C77A1E", "#1D8A7A", "#7750a1"];
  // Dashed reference lines drawn on a trend, keyed by its measurement name.
  const referenceLines = { "Blood pressure · mmHg": [140, 90] };
  const states = new Map();
  const trendObservers = new WeakMap();
  // Dates always carry the year; only the narrow matrix columns split it onto its own line.
  const fullDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const monthDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const fmt = (day) => fullDate.format(day * DAY);
  const iso = (day) => new Date(day * DAY).toISOString().slice(0, 10);
  const dayOf = (date) => Date.parse(String(date ?? "").slice(0, 10) + "T00:00:00Z") / DAY;
  const monday = (day) => day - ((day + 3) % 7 + 7) % 7;
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
  const option = (value, label, selected) =>
    '<option value="' + escape(value) + '"' + (selected ? " selected" : "") + ">" + escape(label) + "</option>";
  const countLabel = (count, singular) => count.toLocaleString("en-US") + " " + singular + (count === 1 ? "" : "s");
  const defaults = () => ({ range: "all", from: "", to: "", lane: "", week: null, day: null, page: 0 });

  // Where a calendar day falls in the pregnancy, from the delivery date and
  // the gestational age at delivery ("37 weeks, 2 days").
  function pregnancyOf(demoCase) {
    const delivery = dayOf(demoCase?.deliveryDate);
    const parts = /^\s*(\d{1,2})\s*(?:weeks?|w)(?:,?\s*([0-6])\s*(?:days?|d))?\s*$/i.exec(demoCase?.gestation ?? "");
    return { delivery, atDelivery: parts ? Number(parts[1]) * 7 + Number(parts[2] ?? 0) : NaN };
  }
  function timingOfDay(demoCase, day, brief = false) {
    const { delivery, atDelivery } = pregnancyOf(demoCase);
    if (!Number.isFinite(day) || !Number.isFinite(delivery)) return "";
    if (day > delivery) return brief ? "+" + (day - delivery) + "d" : (day - delivery) + " d postpartum";
    const age = atDelivery - (delivery - day);
    if (!Number.isFinite(age)) return day === delivery ? "delivery day" : "";
    if (age < 0) return brief ? "" : "before pregnancy";
    const weeks = Math.floor(age / 7) + "w";
    return brief ? weeks : weeks + (age % 7) + "d" + (day === delivery ? " · delivery day" : "");
  }
  const timing = (demoCase, date) => timingOfDay(demoCase, dayOf(date));

  function entriesOf(records, notes) {
    return records.map((record) => ({
      ...record, title: record.name ?? record.label, lane: lanes.includes(record.kind) ? record.kind : "Other",
      day: dayOf(record.date), tab: "structured",
    })).concat(notes.map((note) => ({
      ...note, lane: "Clinical note", day: dayOf(note.date), tab: "notes",
    })));
  }

  function overview(entries, first, last, delivery, state, shownLanes, demoCase) {
    const isDaily = state.week !== null;
    const step = isDaily ? 1 : 7;
    const start = isDaily ? Math.max(first, state.week) : monday(first);
    const end = isDaily ? Math.min(last, state.week + 6) : last;
    const periods = Array.from({ length: Math.max(0, Math.floor((end - start) / step) + 1) }, (_, i) => start + i * step);
    const counts = new Map();
    for (const entry of entries) {
      const period = isDaily ? entry.day : monday(entry.day);
      const key = period + "|" + entry.lane;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    const periodAction = isDaily ? "day" : "week";
    const periodName = (day) => (isDaily ? "" : "Week of ") + fmt(day);
    const isDelivery = (day) => delivery >= first && delivery <= last &&
      day === (isDaily ? delivery : monday(delivery));
    const classFor = (day) => isDelivery(day) ? ' class="tl-delivery"' : "";
    const selectedFor = (day) => isDaily ? String(state.day === day) : "false";
    const attr = (day) => ' data-tl-action="' + periodAction + '" data-tl-date="' + iso(day) + '"';
    const head = periods.map((day, index) => {
      const showTick = isDaily || index % 4 === 0 || isDelivery(day);
      const stage = timingOfDay(demoCase, day, !isDaily);
      const label = periodName(day) + (stage ? " · " + stage : "") + (isDelivery(day) ? " · Delivery " + fmt(delivery) : "");
      return '<th scope="col"' + classFor(day) + '><button type="button"' + attr(day) +
        ' aria-label="' + escape(label) + '" title="' + escape(label) + '" aria-pressed="' + selectedFor(day) +
        '">' + (showTick ? monthDay.format(day * DAY) + "<small>" + new Date(day * DAY).getUTCFullYear() + "</small>" +
          (stage ? "<small>" + escape(stage.replace(" · delivery day", "")) + "</small>" : "") :
          '<span class="tl-tick" aria-hidden="true"></span>') + '</button></th>';
    }).join("");
    const rows = shownLanes.map((lane) => '<tr><th scope="row">' + escape(lane) + '</th>' +
      periods.map((day) => {
        const count = counts.get(day + "|" + lane) ?? 0;
        const density = count >= 25 ? "high" : count >= 8 ? "mid" : "low";
        const label = lane + " · " + periodName(day) + " · " + countLabel(count, "record");
        return "<td" + classFor(day) + ">" + (count ? '<button type="button"' + attr(day) +
          ' data-tl-lane="' + escape(lane) + '" data-density="' + density + '" aria-label="' + escape(label) +
          '" title="' + escape(label) + '" aria-pressed="' + selectedFor(day) + '">' + count + '</button>' : "·") + "</td>";
      }).join("") + "</tr>").join("");

    const title = isDaily ? "Records by day" : "Records by week";
    const help = "Each number is how many records were entered that " + (isDaily ? "day" : "week") +
      ". Select a number to list them below.";
    return '<div class="tl-section-head"><h3 tabindex="-1" data-tl-focus="overview">' + title + '</h3>' +
      (isDaily ? '<button type="button" class="tl-link" data-tl-action="weeks">← All weeks</button>' : "") +
      '</div><p class="tl-muted tl-help">' + help + '</p><div class="tl-scroller" role="region" aria-label="' + title + ' by category" tabindex="0">' +
      '<table class="tl-matrix" style="--tl-periods:' + periods.length + '"><thead><tr><th scope="col">Category</th>' +
      head + '</tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function trendsOf(entries) {
    const trends = new Map();
    for (const entry of entries) {
      if (!entry.series || !Number.isFinite(entry.day)) continue;
      const byUnit = new Map();
      for (const measurement of entry.measurements ?? []) {
        if (!Number.isFinite(measurement.value)) continue;
        if (!byUnit.has(measurement.unit)) byUnit.set(measurement.unit, []);
        byUnit.get(measurement.unit).push(measurement);
      }
      for (const [unit, measurements] of byUnit) {
        const key = entry.series + (unit ? " · " + unit : "");
        if (!trends.has(key)) trends.set(key, { readings: [], labels: new Set() });
        const trend = trends.get(key);
        trend.readings.push({ entry, measurements });
        measurements.forEach(({ label }) => trend.labels.add(label));
      }
    }
    return trends;
  }

  // Escaped text with every occurrence of the chart search marked.
  let query = "";
  function hit(text) {
    text = String(text ?? "");
    if (!query) return escape(text);
    const lower = text.toLowerCase();
    let html = "";
    let cursor = 0;
    for (let at = lower.indexOf(query); at >= 0; at = lower.indexOf(query, cursor)) {
      html += escape(text.slice(cursor, at)) + '<mark class="hit">' + escape(text.slice(at, at + query.length)) + "</mark>";
      cursor = at + query.length;
    }
    return html + escape(text.slice(cursor));
  }

  const isRaised = (entry) => entry.title === "Blood pressure" && (entry.measurements ?? []).some(({ label, value }) =>
    (label === "Systolic" && value >= 140) || (label === "Diastolic" && value >= 90));

  function sourceList(items, page, header, demoCase) {
    const lastPage = Math.max(0, Math.ceil(items.length / PAGE_SIZE) - 1);
    page = Math.max(0, Math.min(page, lastPage));
    const from = page * PAGE_SIZE;
    const to = Math.min(items.length, from + PAGE_SIZE);
    const rows = items.slice(from, to).map(({ entry, measurements }) => {
      const value = measurements ? measurements.map(({ label, value, unit }) =>
        label + " " + value + (unit ? " " + unit : "")).join(" · ") : entry.value;
      const clock = /[T ](\d{2}:\d{2}(?::\d{2})?)/.exec(entry.date)?.[1];
      return '<li><time datetime="' + escape(entry.date) + '" title="' + escape(entry.date) + '">' +
        fmt(entry.day) + (clock ? " · " + clock : "") + '<small>' + escape(timingOfDay(demoCase, entry.day)) + '</small></time><div class="tl-source">' +
        '<button type="button" class="tl-link" data-tl-action="source" data-tl-tab="' + entry.tab +
        '" data-tl-id="' + escape(entry.id) + '">' + hit(entry.title) + '</button><span>' + escape(entry.lane) +
        '</span></div><span class="tl-value' + (isRaised(entry) ? " raised" : "") + '">' + hit(value) + '</span></li>';
    }).join("");
    return '<div class="tl-section-head"><h3 tabindex="-1" data-tl-focus="records">' + escape(header) + '</h3>' +
      (items.length ? '<span class="tl-muted">' + (from + 1) + '–' + to + ' of ' + items.length.toLocaleString("en-US") + '</span>' : "") +
      '</div>' + (rows ? '<ul class="tl-source-list">' + rows + '</ul>' :
        '<p class="tl-muted">No dated records match this view.</p>') +
      (lastPage ? '<div class="tl-paging"><button type="button" data-tl-action="page" data-tl-step="-1"' +
        (page === 0 ? " disabled" : "") + '>Previous</button><button type="button" data-tl-action="page" data-tl-step="1"' +
        (page === lastPage ? " disabled" : "") + '>Next</button></div>' : "");
  }

  function paintTrend(canvas, trend, marks) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const width = canvas.clientWidth || 620;
    const height = 146;
    const scale = window.devicePixelRatio || 1;
    canvas.width = width * scale;
    canvas.height = height * scale;
    ctx.scale(scale, scale);
    const left = 45, right = width - 11, top = 10, bottom = height - 22;
    const points = trend.readings.flatMap(({ entry, measurements }) => {
      const stamp = entry.date.replace(" ", "T");
      const time = /^\d{4}-\d{2}-\d{2}$/.test(stamp) ? entry.day * DAY :
        Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/.test(stamp) ? stamp : stamp + "Z");
      return measurements.map(({ label, value }) => ({ label, value, id: entry.id, time: Number.isFinite(time) ? time : entry.day * DAY }));
    }).sort((a, b) => a.time - b.time);
    const start = points[0].time, end = points.at(-1).time;
    const references = marks.references ?? [];
    const low = points.reduce((min, point) => Math.min(min, point.value), Math.min(...references));
    const high = points.reduce((max, point) => Math.max(max, point.value), Math.max(...references));
    const pad = high === low ? Math.max(Math.abs(low) * 0.06, 0.05) : (high - low) * 0.08;
    const y = (value) => bottom - (value - low + pad) / (high - low + 2 * pad) * (bottom - top);
    const x = (time) => start === end ? (right + left) / 2 : left + (time - start) / (end - start) * (right - left);

    ctx.font = "11px system-ui, sans-serif";
    ctx.fillStyle = "#4A5D73";
    ctx.strokeStyle = "#e2e8f0";
    for (const value of (high === low ? [low] : [low, (low + high) / 2, high])) {
      const position = y(value);
      ctx.beginPath();
      ctx.moveTo(left, position);
      ctx.lineTo(right, position);
      ctx.stroke();
      ctx.textAlign = "right";
      ctx.fillText(String(Number(value.toPrecision(4))), left - 6, position + 4);
    }
    ctx.save();
    ctx.setLineDash([4, 3]);
    for (const value of references) {
      ctx.strokeStyle = "#9aa9b9";
      ctx.beginPath();
      ctx.moveTo(left, y(value));
      ctx.lineTo(right, y(value));
      ctx.stroke();
      ctx.textAlign = "left";
      ctx.fillStyle = "#4A5D73";
      ctx.fillText(String(value), left + 3, y(value) - 3);
    }
    if (Number.isFinite(marks.delivery) && marks.delivery >= start && marks.delivery <= end && start !== end) {
      ctx.strokeStyle = ctx.fillStyle = "#A8326B";
      ctx.beginPath();
      ctx.moveTo(x(marks.delivery), top);
      ctx.lineTo(x(marks.delivery), bottom);
      ctx.stroke();
      const nearRight = x(marks.delivery) > right - 60;
      ctx.textAlign = nearRight ? "right" : "left";
      ctx.fillText("Delivery", x(marks.delivery) + (nearRight ? -4 : 4), top + 9);
    }
    ctx.restore();
    ctx.fillStyle = "#4A5D73";
    const edge = (time) => {
      const day = Math.floor(time / DAY);
      const stage = marks.stage(day);
      return fmt(day) + (stage ? " (" + stage + ")" : "");
    };
    const startLabel = edge(start);
    const endLabel = edge(end);
    ctx.textAlign = "left";
    ctx.fillText(startLabel, left, height - 5);
    if (endLabel !== startLabel) {
      ctx.textAlign = "right";
      ctx.fillText(endLabel, right, height - 5);
    }
    [...trend.labels].forEach((label, i) => {
      const channel = points.filter((point) => point.label === label);
      ctx.strokeStyle = ctx.fillStyle = trendColors[i % trendColors.length];
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      channel.forEach(({ time, value }, index) => {
        if (index === 0) ctx.moveTo(x(time), y(value));
        else ctx.lineTo(x(time), y(value));
      });
      ctx.stroke();
      for (const { time, value, id } of channel) {
        ctx.beginPath();
        ctx.arc(x(time), y(value), 2.2, 0, Math.PI * 2);
        ctx.fill();
        if (id !== marks.selected) continue;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(x(time), y(value), 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 1.25;
      }
    });
  }

  function deliveryStampOf(demoCase) {
    const record = demoCase.records.find(({ name, date }) => name === "Delivery" && date);
    if (record?.date.length > 10) {
      const stamp = record.date.replace(" ", "T");
      return Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/.test(stamp) ? stamp : stamp + "Z");
    }
    // A release with only a delivery day has no exact time to mark on a trend.
    return window.DEMO_DATA ? dayOf(demoCase.deliveryDate) * DAY + DAY / 2 : NaN;
  }
  const legendOf = (trend, key) => [...trend.labels].map((label, i) =>
    '<span><i style="--swatch:' + trendColors[i % trendColors.length] + '"></i>' + escape(label) + '</span>').join("") +
    (referenceLines[key] ? '<span>Dashed lines: ' + referenceLines[key].join(" and ") + '</span>' : "");

  // One measurement drawn on its own canvas, outside the timeline (used by the
  // record detail panel). Returns the legend markup, or "" if nothing to draw.
  function series(canvas, demoCase, records, selected) {
    const [key, trend] = trendsOf(entriesOf(records, [])).entries().next().value ?? [];
    if (!trend) return "";
    paintTrend(canvas, trend, {
      delivery: deliveryStampOf(demoCase), references: referenceLines[key], selected,
      stage: (day) => timingOfDay(demoCase, day),
    });
    return legendOf(trend, key);
  }

  function mountTrend(container, canvas, trend, marks) {
    if (!canvas) return;
    paintTrend(canvas, trend, marks);
    if (typeof window.ResizeObserver !== "function") return;
    let width = canvas.clientWidth;
    const observer = new window.ResizeObserver(() => {
      if (!canvas.isConnected) {
        observer.disconnect();
        if (trendObservers.get(container) === observer) trendObservers.delete(container);
      } else if (canvas.clientWidth !== width) {
        width = canvas.clientWidth;
        paintTrend(canvas, trend, marks);
      }
    });
    observer.observe(canvas);
    trendObservers.set(container, observer);
  }

  function render(container, demoCase, chart, openSource) {
    const caseKey = demoCase.episodeId;
    query = chart.query ?? "";
    const entries = entriesOf(chart.records, chart.notes);
    const dated = entries.filter(({ day }) => Number.isFinite(day));
    const known = [...demoCase.records, ...demoCase.notes].map(({ date }) => dayOf(date)).filter(Number.isFinite);
    const delivery = dayOf(demoCase.deliveryDate);
    if (Number.isFinite(delivery)) known.push(delivery);
    const admission = dayOf(demoCase.admissionDate);
    const discharge = dayOf(demoCase.dischargeDate);
    const hasAdmission = Number.isFinite(admission) && Number.isFinite(discharge) && admission <= discharge;
    if (hasAdmission) known.push(admission, discharge);
    const caseFirst = known.reduce((a, b) => Math.min(a, b), Infinity);
    const caseLast = known.reduce((a, b) => Math.max(a, b), -Infinity);
    const membership = JSON.stringify(entries.map(({ id, tab }) => tab + ":" + id).sort());
    const state = states.get(caseKey) ?? { ...defaults(), view: "trends", trend: "", filters: false, readings: false };
    if (state.membership !== undefined && membership !== state.membership) {
      Object.assign(state, defaults());
    }
    const deliveryStamp = deliveryStampOf(demoCase);
    if (state.order !== chart.order) state.page = 0;
    state.membership = membership;
    state.order = chart.order;
    states.set(caseKey, state);
    const factor = chart.order === "Newest first" ? -1 : 1;
    dated.sort((a, b) => factor * (a.date.localeCompare(b.date) || a.id.localeCompare(b.id)));
    const shownLanes = lanes.filter((lane) => dated.some((entry) => entry.lane === lane));

    function draw(focus) {
      trendObservers.get(container)?.disconnect();
      trendObservers.delete(container);
      const first = state.range === "admission" ? admission : state.range === "custom" ? dayOf(state.from) : caseFirst;
      const last = state.range === "admission" ? discharge : state.range === "custom" ? dayOf(state.to) : caseLast;
      const inRange = dated.filter(({ day, lane }) => day >= first && day <= last && (!state.lane || lane === state.lane));
      const inPeriod = inRange.filter(({ day }) => (state.week === null || monday(day) === state.week) &&
        (state.day === null || day === state.day));
      const isTrend = state.view === "trends";
      const trendOptions = isTrend ? trendsOf(inPeriod) : new Map();
      const trendKey = trendOptions.has(state.trend) ? state.trend :
        [...trendOptions.keys()].find((key) => key.startsWith("Blood pressure")) ?? trendOptions.keys().next().value;
      const trend = trendOptions.get(trendKey);
      const undated = entries.length - dated.length;
      const deliveryInside = delivery >= first && delivery <= last &&
        (state.week === null || monday(delivery) === state.week);
      const total = countLabel(inPeriod.length, "dated item") +
        (inPeriod.length !== dated.length ? " of " + dated.length.toLocaleString("en-US") : "");
      const periodLabel = state.day !== null ? fmt(state.day) : state.week !== null ? "Week of " + fmt(state.week) : "Records";
      const toggle = (view, label) => '<button type="button" data-tl-action="view" data-tl-view="' + view +
        '" data-tl-focus="' + view + '-toggle" aria-pressed="' + String(state.view === view) + '">' + label + '</button>';

      const limits = Number.isFinite(caseFirst) ? ' min="' + iso(caseFirst) + '" max="' + iso(caseLast) + '"' : "";
      const custom = state.range === "custom" ? '<form class="tl-dates"><label>From <input name="from" type="date" required' +
        limits + ' value="' + escape(state.from) + '"></label><label>To <input name="to" type="date" required' +
        limits + ' value="' + escape(state.to) + '"></label><button type="submit">Apply dates</button></form>' : "";
      const undatedLink = undated ? '<span> · ' + undated + ' without a date (see the other tabs)</span>' : "";
      const filtered = state.range !== "all" || Boolean(state.lane) || state.week !== null;
      const filters = !state.filters ? "" :
        '<div class="tl-controls"><label>Date range <select data-tl-control="range" data-tl-focus="range">' +
        option("all", "All dates", state.range === "all") +
        (hasAdmission ? option("admission", "Delivery admission", state.range === "admission") : "") +
        (limits ? option("custom", "Custom dates", state.range === "custom") : "") +
        '</select></label><label>Category <select data-tl-control="lane" data-tl-focus="lane">' +
        option("", "All categories", !state.lane) +
        shownLanes.map((lane) => option(lane, lane, state.lane === lane)).join("") +
        '</select></label><button type="button" data-tl-action="reset" data-tl-focus="reset">Reset filters</button></div>' + custom +
        '<div class="tl-summary"><span role="status">' + total + undatedLink + '</span>' +
        (Number.isFinite(delivery) ? '<button type="button" class="tl-delivery-label" data-tl-action="delivery">' +
          'Delivery ' + fmt(delivery) + (deliveryInside ? "" : " · Jump to date") + '</button>' : "") + '</div>';
      const readings = !trend ? "" : '<button type="button" class="tl-link tl-more" data-tl-action="readings" data-tl-focus="readings" aria-expanded="' +
        String(state.readings) + '">' + (state.readings ? "Hide readings" : "Show all " + trend.readings.length + " readings") + '</button>' +
        (state.readings ? sourceList(trend.readings, state.page, "Readings", demoCase) : "");
      container.innerHTML = '<section class="tl-view" aria-label="Clinical timeline"><div class="tl-section-head">' +
        '<div class="tl-switch" role="group" aria-label="Timeline view">' +
        toggle("trends", "Trends") + toggle("overview", "All records") + '</div>' +
        '<button type="button" class="tl-filter-toggle" data-tl-action="filters" data-tl-focus="filters" aria-expanded="' +
        String(state.filters) + '">Filters' + (filtered ? " · on" : "") + '</button></div>' + filters +
        (isTrend ? (state.week !== null ? '<div class="tl-section-head"><span class="tl-muted">' + escape(periodLabel) +
            '</span><button type="button" class="tl-link" data-tl-action="weeks">← Clear date selection</button></div>' : "") +
          (trend ? '<label class="tl-trend-control">Measurement <select data-tl-control="trend" data-tl-focus="trend">' +
            [...trendOptions.keys()].map((key) => option(key, key, key === trendKey)).join("") + '</select></label>' +
            '<figure class="tl-figure"><figcaption>' + legendOf(trend, trendKey) + '</figcaption><canvas role="img" aria-label="' +
            escape(trendKey + " over time.") + '"></canvas></figure>' + readings :
            '<p class="tl-muted">No numeric readings match this view.</p>') :
          (dated.length ? overview(inRange, first, last, delivery, state, state.lane ? [state.lane] : shownLanes, demoCase) : "") +
          sourceList(inPeriod.map((entry) => ({ entry })), state.page, periodLabel, demoCase)) +
        "</section>";

      const root = container.querySelector(".tl-view");
      if (trend) mountTrend(container, root.querySelector("canvas"), trend, {
        delivery: deliveryStamp, references: referenceLines[trendKey], stage: (day) => timingOfDay(demoCase, day),
      });
      if (focus) root.querySelector('[data-tl-focus="' + focus + '"]')?.focus({ preventScroll: true });

      root.addEventListener("click", (event) => {
        const button = event.target.closest("[data-tl-action]");
        if (!button) return;
        const { tlAction, tlView, tlDate, tlLane, tlTab, tlId, tlStep } = button.dataset;
        if (tlAction === "source") return openSource(tlTab, tlId);
        if (tlAction === "page") {
          state.page += Number(tlStep);
          return draw("records");
        }
        state.page = 0;
        if (tlAction === "view") {
          state.view = tlView;
          return draw(tlView + "-toggle");
        }
        if (tlAction === "filters" || tlAction === "readings") {
          state[tlAction] = !state[tlAction];
          return draw(tlAction);
        }
        if (tlAction === "reset") {
          Object.assign(state, defaults());
          return draw("reset");
        }
        if (tlAction === "weeks") {
          state.week = state.day = null;
        } else if (tlAction === "delivery") {
          Object.assign(state, defaults(), { week: monday(delivery), day: delivery });
        } else if (tlAction === "week") {
          state.week = dayOf(tlDate);
          state.day = null;
        } else if (tlAction === "day") {
          const day = dayOf(tlDate);
          state.day = state.day === day && !tlLane ? null : day;
        }
        if (tlLane) state.lane = tlLane;
        draw("overview");
      });
      root.addEventListener("change", (event) => {
        const control = event.target.dataset.tlControl;
        if (!control) return;
        state[control] = event.target.value;
        state.page = 0;
        if (control === "range") {
          state.week = state.day = null;
          if (state.range === "custom" && Number.isFinite(caseFirst)) {
            state.from ||= iso(caseFirst);
            state.to ||= iso(caseLast);
          }
        }
        draw(control);
      });
      root.addEventListener("submit", (event) => {
        if (!event.target.matches(".tl-dates")) return;
        event.preventDefault();
        const { from, to } = event.target.elements;
        to.setCustomValidity(from.value > to.value ? "End date must follow the start date." : "");
        if (!to.reportValidity()) {
          to.setCustomValidity("");
          return;
        }
        Object.assign(state, { from: from.value, to: to.value, week: null, day: null, page: 0 });
        draw("overview");
      });
    }
    draw();
  }

  window.DemoTimeline = { render, timing, series };
})();
