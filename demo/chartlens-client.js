// Helpers for the standalone ChartLens demo.
(() => {
  function caseLabel(item) {
    return item.mrn;
  }

  // Display cutoffs from the Advisor's demonstration.
  const CLASSIFICATION = {likelyFrom: 0.8, unlikelyUpTo: 0.2};

  function modelOutputLabel(episode) {
    const score = episode.probability;
    if (!Number.isFinite(score)) return "Not available";
    if (score >= CLASSIFICATION.likelyFrom) return "APO likely";
    if (score <= CLASSIFICATION.unlikelyUpTo) return "APO unlikely";
    return "Uncertain";
  }

  function highestRatio(records) {
    if (!records.length) return {record: null, note: ""};
    const number = record => record.measurements?.[0]?.value;
    if (records.some(record => !Number.isFinite(number(record)))) {
      return {record: null, note: "Results recorded; an exact numeric maximum is unavailable."};
    }
    const units = new Set(records.map(record => String(record.measurements[0].unit ?? "").trim().toLowerCase()));
    if (records.length > 1 && (units.size !== 1 || /^(|ni|un|ot|unknown|other)$/.test([...units][0]))) {
      return {record: null, note: "Units differ or are unavailable."};
    }
    return {record: records.reduce((a, b) => number(a) >= number(b) ? a : b), note: ""};
  }

  function featureCell(value) {
    if (!value) return "No";
    return value > 1 ? `Yes, ${value} times` : "Yes";
  }

  window.ChartLensClient = {caseLabel, CLASSIFICATION, modelOutputLabel, highestRatio, featureCell};
})();
