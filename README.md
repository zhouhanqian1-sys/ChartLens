# ChartLens

ChartLens is a chart-review workspace for adverse pregnancy outcomes. A reviewer can follow one pregnancy across visits, open the chart entries behind a finding, and record an outcome assessment next to the evidence.

![Four views of fictional case SYN-001 in ChartLens. The reviewer inspects key measurements, follows the blood pressure trend, opens the admission note, and records an outcome and confidence level.](assets/review-walkthrough.gif)

## Clinician guide

Follow **SYN-001**, a fictional pregnancy, from opening the case to exporting a completed review. The numbered markers on the full desktop workspace correspond to the five sections below. The chart is on the left and the assessment stays on the right while you review the evidence.

![Complete ChartLens workspace for SYN-001. Markers identify the case tabs (1), pregnancy summary and key measurements (2), model evidence (3), full patient chart (4), and outcome assessment (5).](assets/workspace-map.png)

[1 · Open a case](#1-open-a-case) · [2 · Review the summary](#2-review-the-summary) · [3 · Trace the evidence](#3-trace-the-evidence) · [4 · Explore the full chart](#4-explore-the-full-chart) · [5 · Submit and export](#5-submit-and-export)

### 1. Open a case

In **Demo cases**, select **Start review** beside **SYN-001**. The case opens in its own ChartLens tab and its review clock starts. Use the tabs at the top to move between cases or return to the list. Leaving a case for another ChartLens tab pauses its clock. If you step away from the computer, select **Pause** in the assessment panel.

![Initial case list showing two fictional cases and a Start review button for each.](assets/open-case-list.png)

### 2. Review the summary

Read **Pregnancy summary** for gestational age and delivery date. SYN-001 delivered at **37 weeks, 2 days on April 16**. Use that date to place the key measurements in context. The highest recorded blood pressure, **152/92 mmHg**, was measured the day before delivery.

![Pregnancy summary and four key measurement cards for blood pressure, urine protein/creatinine, glucose screening, and birth weight.](assets/summary-and-measurements.png)

Select **View record** on the urine protein/creatinine card. The source window shows the April 15 result of **0.42 mg/mg**, the previous day's **0.26 mg/mg**, and the recorded time and specimen. Select **Close** to return to the case.

<img src="assets/source-lab.png" width="600" alt="Urine protein/creatinine source window showing the specimen, final status, trend and both dated readings.">

### 3. Trace the evidence

The **Illustrative model classification** panel groups findings by source. For SYN-001, start with the **Preeclampsia** card under **Evidence in clinical notes**. The adjacent column links to structured evidence such as diagnoses, procedures and medication records.

![Evidence panel with a preeclampsia passage on the left and links to dated labetalol records on the right.](assets/evidence-panel.png)

Select **View in note** and read the surrounding passage. The April 15 admission note documents *preeclampsia without severe features*. That wording supplies the subtype for the assessment.

<img src="assets/admission-note.png" width="660" alt="Admission note opened from the evidence card, with the matched word Preeclampsia highlighted in its original sentence.">

To inspect the **APO likely** label, select **Close**, then **Model details**. The demo score is **0.82**. The input table identifies the note mentions and coded events the illustrative model counted, including two labetalol records. Use the source chart to make your own judgment.

<img src="assets/model-details.png" width="600" alt="Illustrative model score, uncertainty and input table for SYN-001.">

### 4. Explore the full chart

**Timeline.** In **Full patient chart**, open **Timeline → Trends** and choose **Blood pressure** under **Measurement**. The blue and orange lines show systolic and diastolic readings. The vertical marker locates delivery. Select **Show all 59 readings** to inspect individual observations.

![Systolic and diastolic blood pressure across pregnancy and postpartum, with the delivery marker on the same time axis.](assets/blood-pressure.png)

Switch to **All records** and select the week of **April 14**. The columns now show individual days. Select a populated cell to list records for that day and category. Use **Filters** to narrow the date range or category.

![Daily counts for encounters, vitals, labs, diagnoses, medications, procedures, newborn records and notes during delivery week.](assets/delivery-week.png)

**Notes.** Select **Notes**, search for `overnight`, and open **Labor and delivery admission** from the matching notes. Your search term appears in blue. Model-matched terms appear in yellow, so you can read both in the context of the full note.

![Notes view with two search results, the selected admission note, and separate highlighting for the search term and model evidence.](assets/search-notes.png)

**Structured records.** Select **Labs, vitals & other records**. Replace the search with `protein/creatinine`, set **Show** to **Lab**, and choose **Newest first**. Selecting the April 15 result opens its source fields above the table. Clear the search and select **All record types** to return to the complete list.

![Filtered lab records ordered newest first, with the April 15 result selected and its source fields visible above the table.](assets/search-records.png)

### 5. Submit and export

In **Step 2: Fill in your assessment**, choose **Present**, **Absent**, or **Cannot tell** for each outcome. In this example, the reviewer selects **Present** for hypertensive disorder of pregnancy, then chooses **Preeclampsia without severe features** in the subtype menu. If you choose **Cannot tell**, you can note what information is missing. Check the suggested overall judgment, adjust it if needed, select your confidence, and optionally record the evidence for your decision.

<img src="assets/outcome-form.png" width="620" alt="Completed example assessment with the HDP subtype, overall judgment, confidence, supporting note and Submit assessment button.">

Select **Submit assessment** to stop the case clock, then **Back to patient list**. Check that SYN-001 is marked **Done** and select **Download results (CSV)** to export the latest submitted review for each completed case. To revise a submitted case, open **View**, select **Change my answers**, and finish with **Save changes**.

![Case list after submission, with SYN-001 marked Done, an overall judgment of Present, and Download results (CSV) enabled.](assets/submitted-review.png)

## Run the demo locally

Download the repository with **Code → Download ZIP**, unzip it, and open `demo/index.html` in a browser. Both patient charts and the model scores are fictional. The demo runs offline. Download any completed reviews you want to keep before refreshing or closing the tab.
