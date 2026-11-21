# ChartLens

ChartLens is a chart-review workspace for adverse pregnancy outcomes. A reviewer can follow one pregnancy across visits, open the chart entries behind a finding, and record an outcome assessment next to the evidence.

![Four views of fictional case SYN-001 in ChartLens. The reviewer inspects key measurements, follows the blood pressure trend, opens the admission note, and records an outcome and confidence level.](assets/review-walkthrough.gif)

## Follow a pregnancy through delivery

In fictional case **SYN-001**, systolic blood pressure peaks at **152 mmHg** on April 15, one day before delivery. **Trends** plots the readings from prenatal care through postpartum follow-up. The vertical marker locates delivery on the same axis.

![Systolic and diastolic blood pressure across pregnancy and postpartum, with delivery marked on the time axis.](assets/blood-pressure.png)

In **All records**, opening the delivery week shows which days have vitals, labs, medications, and notes to review.

![ChartLens daily record counts for the delivery week, grouped by source with April 16 marked as the delivery day.](assets/delivery-week.png)

## Inspect what the model found

The illustrative model flags this case as **APO likely**. **Model details** shows the source items the model used, including a preeclampsia mention in a note and two labetalol records.

<img src="assets/model-details.png" width="660" alt="ChartLens model details for SYN-001, showing the illustrative score, uncertainty, and a table of inputs found in the chart.">

From the evidence panel, **View in note** opens the April 15 admission note with “Preeclampsia” highlighted. The surrounding text gives the reviewer the documented subtype and clinical context.

<img src="assets/admission-note.png" width="660" alt="The admission note opens with Preeclampsia highlighted in the sentence documenting preeclampsia without severe features.">

## Check a measurement against its source

The summary shows a peak urine protein/creatinine ratio of **0.42 mg/mg**. Opening the measurement reveals both results in this chart, including **0.26 mg/mg** the previous day. The detail view keeps the recorded time, specimen, and source next to the trend.

<img src="assets/source-lab.png" width="660" alt="The urine protein/creatinine source record shows a random urine specimen, a final result, and two dated readings of 0.26 and 0.42 mg/mg.">

## Document the outcome and export the review

In the walkthrough, the reviewer marks hypertensive disorder of pregnancy as **Present**, selects **Preeclampsia without severe features**, and records confidence. On submission, the case list shows the overall judgment and enables **Download results (CSV)** for completed reviews.

![The ChartLens case list after submission. SYN-001 is marked Done with an overall answer of Present, and the CSV download is available.](assets/submitted-review.png)

## Run the demo locally

Download the repository with **Code → Download ZIP**, unzip it, and open `demo/index.html` in a browser. Both patient charts and the model scores are fictional. The demo runs offline and keeps assessments in the current tab until refresh or close.
