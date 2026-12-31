# CareDesk EMR — Stage 3

## Run
Extract the ZIP and open `index.html` in a modern browser.

## Stage 2 features
- OPD patient registration with a **manually entered OPD receipt number**
- Receipt number is required and must be unique (case-insensitive)
- Patient profiles and separate OPD visit records
- Existing-patient matching by normalized phone number, with confirmation
- Local browser storage using `localStorage`
- Search by exact receipt number
- Patient list search by receipt, name or phone
- Patient detail view and printable OPD receipt
- Dashboard counts and today's paid OPD collection
- Responsive sidebar keeps every navigation icon visible on narrow screens

## Data model
Each patient has a stable internal patient ID. Each OPD visit has its own unique visit ID and the OPD receipt number typed by the operator. A returning patient can have multiple OPD visits, each with a different receipt number.

## Important safety limitation
This is a local prototype, not production-ready clinical software. Records are stored in browser localStorage, which is not encrypted, is tied to that browser profile/device, and is not automatically backed up or synchronized. Do not enter real patient information. Before clinical use, implement authenticated access, encryption, secure server-side storage, backups, audit logging, and appropriate privacy/security review.

## Test checklist
1. Register a fictional patient and manually enter an OPD receipt number.
2. Try saving without a receipt number; the form should reject it.
3. Try reusing an existing receipt number; the app should reject the duplicate.
4. Search using the manually entered receipt number.
5. Open the patient record and print the receipt.
6. Test the sidebar at a narrow/mobile width; all navigation icons should remain visible.
7. Refresh the page and confirm fictional test records remain in the same browser.

## Stage 3 — Endoscopy management
- Endoscopy reports are linked to an existing OPD visit using its receipt number.
- Patient details are loaded from the linked OPD visit before saving.
- Multiple endoscopy reports can be saved for one OPD visit.
- Captures procedure date, type, endoscopist, indication, findings, impression, recommendations and notes.
- Search by receipt number, patient name, procedure, date, endoscopist or impression.
- Print an endoscopy report from the endoscopy records list.

### Stage 3 test checklist
1. Create a fictional OPD visit with a receipt number.
2. Open Endoscopy and load that receipt number.
3. Save a report with procedure date, type and findings.
4. Save another report for the same receipt number.
5. Search for the records and print each report.
6. Refresh the page and confirm saved reports remain available.


## Stage 4 — Prescriptions and medicine catalogue
- Create prescriptions for an existing OPD visit using the exact receipt number.
- Load patient details before saving; each prescription stores patient ID, visit ID and receipt number.
- Add multiple medicine rows with dosage, frequency, duration and instructions.
- Save diagnosis/clinical notes, doctor, prescription date and advice/follow-up.
- Search and print saved prescriptions.
- Maintain a reusable medicine catalogue with name, strength, dosage form and notes; remove entries without changing existing prescriptions.
- Patient records display linked prescription history and allow printing.

### Stage 4 test checklist
1. Add fictional medicines to the catalogue and confirm duplicate name/strength entries are rejected.
2. Create a prescription using an existing OPD receipt number and add multiple medicine rows.
3. Try saving without loading a valid OPD visit; it should not save.
4. Search the prescription by receipt, patient or medicine and print it.
5. Open the linked patient record and confirm prescription history appears.
6. Refresh the page and confirm the catalogue and prescriptions remain available.
7. Remove a medicine from the catalogue and confirm previously saved prescriptions remain unchanged.

## Stage 5 — Reports and printing
- Reports & Printing includes OPD registrations, endoscopy register and prescription register.
- Date range and text search filters apply across the three report lists.
- Summary cards show matching OPD visit count, paid OPD collection, endoscopy count and prescription count.
- Each report row uses the existing browser print workflows: OPD opens the patient record and uses Print receipt; endoscopy and prescriptions use their existing print layouts.
- Printing opens the browser print dialog; users can print or select Save as PDF.

### Stage 5 test checklist
1. Add fictional OPD, endoscopy and prescription records.
2. Open Reports & Printing and confirm all three report registers show the saved records.
3. Filter by from/to dates and confirm records outside the range disappear.
4. Search by receipt number or patient name and confirm matching records remain across modules.
5. Confirm the paid OPD collection only sums visits marked Paid.
6. Use each row's print action and confirm the same browser print dialog used by existing receipt printing opens.
7. Clear filters and confirm all records return.
