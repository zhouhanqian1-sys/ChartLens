const milestones = {
  prenatal: {
    type: "Vital sign",
    date: "Apr 14, 2025",
    title: "Blood pressure",
    value: "148/96 mmHg",
    name: "Prenatal visit flowsheet",
    context: "Two elevated readings at the prenatal visit led to a triage referral for observation.",
  },
  delivery: {
    type: "Procedure",
    date: "Apr 16, 2025",
    title: "Delivery",
    value: "Vaginal delivery",
    name: "Delivery record",
    context: "Delivery occurred at 37 weeks and 2 days. The newborn record documents a birth weight of 2,840 g.",
  },
  postpartum: {
    type: "Clinical note",
    date: "Apr 18, 2025",
    title: "Discharge summary",
    value: "Postpartum follow-up",
    name: "Postpartum discharge summary",
    context: "The discharge plan documents home blood pressure checks and a follow-up visit.",
  },
};

const card = document.getElementById("evidence-card");
const buttons = [...document.querySelectorAll("[data-milestone]")];
const evidence = Object.keys(milestones.prenatal).map((field) => [
  field, document.getElementById("source-" + field),
]);

for (const button of buttons) {
  button.addEventListener("click", () => {
    if (button.getAttribute("aria-pressed") === "true") return;
    for (const milestone of buttons) milestone.setAttribute("aria-pressed", String(milestone === button));
    const selected = milestones[button.dataset.milestone];
    for (const [field, element] of evidence) element.textContent = selected[field];
    card.classList.remove("changed");
    requestAnimationFrame(() => requestAnimationFrame(() => card.classList.add("changed")));
  });
}
