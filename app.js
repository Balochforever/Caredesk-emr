(() => {
  "use strict";
  const STORAGE_KEY = "caredesk_emr_stage2_v1";
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const toast = $("#toast");
  let toastTimer;
  let currentVisitId = null;

  function notify(message) {
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2800);
  }
  function localDate(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  function displayDate(value) {
    if (!value) return "—";
    const d = new Date(`${value}T12:00:00`);
    return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString("en-GB", {day:"2-digit",month:"short",year:"numeric"});
  }
  function money(value) {
    return `₨${Number(value || 0).toLocaleString("en-PK", {maximumFractionDigits:0})}`;
  }
  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  }
  function loadData() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{"patients":[],"visits":[]}');
      if (!Array.isArray(parsed.patients) || !Array.isArray(parsed.visits)) throw new Error("Invalid data");
      if (!Array.isArray(parsed.endoscopies)) parsed.endoscopies = [];
      return parsed;
    } catch (error) {
      console.error("Could not load CareDesk records:", error);
      return {patients: [], visits: [], endoscopies: []};
    }
  }
  let db = loadData();
  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
      return true;
    } catch (error) {
      notify("Could not save data. Browser storage may be full or disabled.");
      console.error(error);
      return false;
    }
  }
  function setView(name, title) {
    $$(".view").forEach(v => v.classList.add("hidden"));
    $(`#${name}View`).classList.remove("hidden");
    $("#pageTitle").textContent = title;
    $$(".nav-item").forEach(a => a.classList.toggle("active", a.dataset.view === name || (name === "detail" && a.dataset.view === "opd")));
    window.scrollTo({top:0, behavior:"instant"});
  }
  function updateDashboard() {
    const today = localDate();
    const todayVisits = db.visits.filter(v => v.date === today);
    $("#patientCount").textContent = db.patients.length;
    $("#visitCount").textContent = db.visits.length;
    $("#todayCount").textContent = todayVisits.length;
    $("#todayRevenue").textContent = money(todayVisits.filter(v => v.payment === "Paid").reduce((sum,v)=>sum+Number(v.fee||0),0));
    renderVisitTable($("#recentTable"), [...db.visits].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,5), true);
  }
  function renderVisitTable(target, visits, compact = false) {
    if (!visits.length) {
      target.innerHTML = `<div class="empty-state"><div class="empty-icon">▤</div><b>No OPD registrations yet</b><p>Register a patient to see their visit here.</p></div>`;
      return;
    }
    target.innerHTML = `<div class="table-wrap"><table class="data-table"><thead><tr><th>Receipt no.</th><th>Patient</th><th>Age / Gender</th><th>Date</th><th>Fee</th><th>Payment</th><th></th></tr></thead><tbody>${visits.map(v => {
      const p = db.patients.find(x => x.id === v.patientId);
      if (!p) return "";
      return `<tr><td><strong class="receipt-text">${escapeHTML(v.receiptNo)}</strong></td><td><b>${escapeHTML(p.name)}</b><small>${escapeHTML(p.phone || "No phone")}</small></td><td>${p.age === "" ? "—" : escapeHTML(p.age)} / ${escapeHTML(p.gender || "—")}</td><td>${displayDate(v.date)}</td><td>${money(v.fee)}</td><td><span class="payment ${v.payment.toLowerCase()}">${escapeHTML(v.payment)}</span></td><td><button class="row-btn" data-open-visit="${escapeHTML(v.id)}">Open</button></td></tr>`;
    }).join("")}</tbody></table></div>`;
    $$("[data-open-visit]", target).forEach(btn => btn.addEventListener("click", () => openVisit(btn.dataset.openVisit)));
    if (compact) target.querySelectorAll("tbody tr").forEach(row => row.classList.add("compact-row"));
  }
  function renderPatientList() {
    const query = ($("#tableSearch")?.value || "").trim().toLowerCase();
    const visits = [...db.visits].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).filter(v => {
      const p = db.patients.find(x=>x.id===v.patientId);
      return p && [v.receiptNo,p.name,p.phone].some(x=>String(x||"").toLowerCase().includes(query));
    });
    renderVisitTable($("#patientsTable"), visits);
  }
  function showOpd() {
    setView("opd","OPD Patients");
    renderPatientList();
    $("#opdForm").reset();
    $("#opdForm [name=fee]").value = "0";
  }
  function registerVisit(form) {
    const data = Object.fromEntries(new FormData(form).entries());
    const name = data.name.trim();
    if (!name) return notify("Enter the patient's name.");
    const receiptNo = data.receiptNo.trim();
    if (!receiptNo) return notify("Enter the OPD receipt number.");
    const duplicateReceipt = db.visits.some(v => String(v.receiptNo).trim().toLowerCase() === receiptNo.toLowerCase());
    if (duplicateReceipt) return notify("This OPD receipt number already exists. Enter a different receipt number.");
    const phone = data.phone.trim();
    let patient = phone ? db.patients.find(p => p.phone && p.phone.replace(/\D/g,"") === phone.replace(/\D/g,"")) : null;
    if (patient) {
      const confirmExisting = window.confirm(`A patient with this phone number already exists: ${patient.name}. Add a new OPD visit to this patient profile?`);
      if (!confirmExisting) return;
    } else {
      patient = {
        id: `PAT-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,
        name, age: data.age, gender: data.gender, phone, address: data.address.trim(),
        createdAt: new Date().toISOString()
      };
      db.patients.push(patient);
    }
    // Keep the profile's latest non-empty demographic details current.
    patient.name = name;
    if (data.age !== "") patient.age = data.age;
    if (data.gender) patient.gender = data.gender;
    if (phone) patient.phone = phone;
    if (data.address.trim()) patient.address = data.address.trim();

    const visit = {
      id: `VIS-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,
      patientId: patient.id,
      receiptNo,
      date: localDate(),
      doctor: data.doctor.trim(),
      fee: Number(data.fee || 0),
      payment: data.payment,
      notes: data.notes.trim(),
      createdAt: new Date().toISOString()
    };
    db.visits.push(visit);
    if (!persist()) return;
    $("#opdForm").reset();
    $("#opdForm [name=fee]").value = "0";
    updateDashboard();
    renderPatientList();
    notify(`Registration saved with receipt ${visit.receiptNo}`);
    openVisit(visit.id);
  }
  function openVisit(visitId) {
    const visit = db.visits.find(v=>v.id===visitId);
    if (!visit) return notify("That OPD visit could not be found.");
    currentVisitId = visitId;
    const p = db.patients.find(x=>x.id===visit.patientId);
    if (!p) return notify("Patient profile is missing.");
    $("#patientDetail").innerHTML = `
      <div class="detail-banner"><div><span class="eyebrow light">OPD RECEIPT</span><h2>${escapeHTML(visit.receiptNo)}</h2><p>Registered ${displayDate(visit.date)}</p></div><span class="detail-status">${escapeHTML(visit.payment)}</span></div>
      <div class="detail-grid">
        <section class="panel detail-card"><div class="panel-heading"><div><h3>Patient information</h3><p>Profile details</p></div></div><dl class="detail-list">
          <div><dt>Patient name</dt><dd>${escapeHTML(p.name)}</dd></div><div><dt>Age</dt><dd>${p.age === "" ? "—" : escapeHTML(p.age)}</dd></div>
          <div><dt>Gender</dt><dd>${escapeHTML(p.gender || "—")}</dd></div><div><dt>Phone</dt><dd>${escapeHTML(p.phone || "—")}</dd></div>
          <div class="full"><dt>Address</dt><dd>${escapeHTML(p.address || "—")}</dd></div>
        </dl></section>
        <section class="panel detail-card"><div class="panel-heading"><div><h3>OPD visit details</h3><p>Visit-specific information</p></div></div><dl class="detail-list">
          <div><dt>Doctor / Consultant</dt><dd>${escapeHTML(visit.doctor || "—")}</dd></div><div><dt>OPD fee</dt><dd>${money(visit.fee)}</dd></div>
          <div><dt>Payment status</dt><dd>${escapeHTML(visit.payment)}</dd></div><div><dt>Registration date</dt><dd>${displayDate(visit.date)}</dd></div>
          <div class="full"><dt>Notes</dt><dd>${escapeHTML(visit.notes || "—")}</dd></div>
        </dl></section>
      </div>
      <section class="panel linked-placeholder"><div class="panel-heading"><div><h3>Linked medical records</h3><p>Records connected to this OPD receipt number.</p></div></div><div class="linked-grid"><div><b>Endoscopy</b>${(db.endoscopies||[]).filter(e=>e.visitId===visit.id || (e.receiptNo||"").toLowerCase()===(visit.receiptNo||"").toLowerCase()).length ? (db.endoscopies||[]).filter(e=>e.visitId===visit.id || (e.receiptNo||"").toLowerCase()===(visit.receiptNo||"").toLowerCase()).sort((a,b)=>(b.procedureDate||"").localeCompare(a.procedureDate||"")).map(e=>'<div class="linked-record"><strong>'+escapeHTML(e.procedureType||"Endoscopy")+'</strong><small>'+displayDate(e.procedureDate)+' · '+escapeHTML(e.doctor||"Endoscopist not recorded")+'</small><p><b>Findings:</b> '+escapeHTML(e.findings||"—")+'</p>'+(e.impression?'<p><b>Impression:</b> '+escapeHTML(e.impression)+'</p>':'')+(e.recommendations?'<p><b>Recommendations:</b> '+escapeHTML(e.recommendations)+'</p>':'')+'<button type="button" class="row-btn" data-print-linked-endo="'+escapeHTML(e.id)+'">Print report</button></div>').join("") : '<span>No endoscopy records linked to this OPD visit yet.</span>'}</div><div><b>Prescriptions</b><span>No prescription records linked yet. Prescription management is planned for Stage 4.</span></div></div></section>`;
    setView("detail","Patient Record");
  }
  document.addEventListener("click",event=>{const button=event.target.closest("[data-print-linked-endo]");if(button){event.preventDefault();printEndoscopy(button.dataset.printLinkedEndo);}});\n  function findByReceipt() {
    const value = $("#receiptSearch").value.trim().toUpperCase();
    if (!value) return notify("Enter an OPD receipt number first.");
    const visit = db.visits.find(v=>v.receiptNo.toUpperCase()===value);
    if (!visit) return notify(`No OPD record found for ${value}.`);
    openVisit(visit.id);
  }
  function printReceipt() {
    const visit = db.visits.find(v=>v.id===currentVisitId);
    if (!visit) return notify("Open a patient record before printing.");
    const p = db.patients.find(x=>x.id===visit.patientId);
    if (!p) return notify("Patient profile is missing.");
    $("#printArea").innerHTML = `<div class="receipt-paper">
      <div class="receipt-head"><div class="receipt-logo">+</div><div><h1>CareDesk Clinic</h1><p>OPD Registration Receipt</p></div></div>
      <div class="receipt-rule"></div><div class="receipt-meta"><div><span>Receipt number</span><b>${escapeHTML(visit.receiptNo)}</b></div><div><span>Date</span><b>${displayDate(visit.date)}</b></div></div>
      <h2>Patient details</h2><div class="receipt-fields"><div><span>Patient name</span><b>${escapeHTML(p.name)}</b></div><div><span>Age / Gender</span><b>${p.age === "" ? "—" : escapeHTML(p.age)} / ${escapeHTML(p.gender || "—")}</b></div><div><span>Phone</span><b>${escapeHTML(p.phone || "—")}</b></div><div><span>Doctor</span><b>${escapeHTML(visit.doctor || "—")}</b></div></div>
      <div class="receipt-total"><span>OPD fee</span><strong>${money(visit.fee)}</strong></div><div class="receipt-meta"><div><span>Payment status</span><b>${escapeHTML(visit.payment)}</b></div></div>
      <p class="receipt-foot">Please keep this receipt number for future visits and record lookup.</p><div class="receipt-sign">Authorized signature: ____________________</div>
    </div>`;
    window.print();
  }

  function showEndoscopy() {
    setView("endoscopy","Endoscopy");
    if (!$("#endoscopyForm [name=procedureDate]").value) $("#endoscopyForm [name=procedureDate]").value = localDate();
    renderEndoscopyTable();
  }
  function findEndoscopyVisit() {
    const receipt = $("#endoReceiptNo").value.trim().toLowerCase();
    const box = $("#endoPatientMatch");
    const visit = db.visits.find(v => String(v.receiptNo).trim().toLowerCase() === receipt);
    if (!receipt || !visit) { box.classList.add("hidden"); notify(receipt ? "No OPD visit found for that receipt number." : "Enter an OPD receipt number."); return null; }
    const patient = db.patients.find(p => p.id === visit.patientId);
    if (!patient) { box.classList.add("hidden"); notify("Patient profile is missing."); return null; }
    box.innerHTML = "<b>Patient:</b> " + escapeHTML(patient.name) + " · " + escapeHTML(patient.age || "Age not recorded") + " · " + escapeHTML(patient.gender || "Gender not recorded") + "<br><b>OPD visit:</b> " + escapeHTML(visit.receiptNo) + " · " + displayDate(visit.date);
    box.classList.remove("hidden");
    return {visit,patient};
  }
  function saveEndoscopy(form) {
    const data = Object.fromEntries(new FormData(form).entries());
    const linked = findEndoscopyVisit();
    if (!linked) return;
    if (!data.procedureDate || !data.procedureType || !data.findings.trim()) return notify("Complete the required procedure date, type and findings.");
    const record = {
      id: "ENDO-" + Date.now() + "-" + Math.random().toString(36).slice(2,7),
      visitId: linked.visit.id, patientId: linked.patient.id, receiptNo: linked.visit.receiptNo,
      procedureDate: data.procedureDate, procedureType: data.procedureType, doctor: data.doctor.trim(),
      indication: data.indication.trim(), findings: data.findings.trim(), impression: data.impression.trim(),
      recommendations: data.recommendations.trim(), notes: data.notes.trim(), createdAt: new Date().toISOString()
    };
    db.endoscopies.push(record);
    if (!persist()) { db.endoscopies.pop(); return; }
    form.reset();
    $("#endoPatientMatch").classList.add("hidden");
    $("#endoscopyForm [name=procedureDate]").value = localDate();
    renderEndoscopyTable();
    notify("Endoscopy report saved for receipt " + record.receiptNo);
  }
  function renderEndoscopyTable() {
    const query = ($("#endoscopySearch")?.value || "").trim().toLowerCase();
    const records = [...(db.endoscopies || [])].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).filter(e => {
      const p = db.patients.find(x=>x.id===e.patientId);
      return [e.receiptNo,p?.name,e.procedureType,e.procedureDate,e.doctor,e.impression].some(x=>String(x||"").toLowerCase().includes(query));
    });
    const target = $("#endoscopyTable");
    if (!records.length) {
      target.innerHTML = '<div class="empty-state"><div class="empty-icon">⌕</div><b>No endoscopy records found</b><p>Save a report linked to an existing OPD receipt number.</p></div>';
      return;
    }
    target.innerHTML = '<div class="table-wrap"><table class="data-table"><thead><tr><th>OPD receipt</th><th>Patient</th><th>Procedure</th><th>Date</th><th>Endoscopist</th><th></th></tr></thead><tbody>' + records.map(e => {
      const p = db.patients.find(x=>x.id===e.patientId);
      return '<tr><td><b class="receipt-text">'+escapeHTML(e.receiptNo)+'</b></td><td><b>'+escapeHTML(p?.name||"Unknown patient")+'</b></td><td>'+escapeHTML(e.procedureType)+'</td><td>'+displayDate(e.procedureDate)+'</td><td>'+escapeHTML(e.doctor||"—")+'</td><td><button class="row-btn" data-print-endo="'+escapeHTML(e.id)+'">Print report</button></td></tr>';
    }).join("") + '</tbody></table></div>';
    $("[data-print-endo]",target).forEach(btn=>btn.addEventListener("click",event=>{event.preventDefault();event.stopPropagation();printEndoscopy(btn.dataset.printEndo);}));
  }
  function printEndoscopy(id) {
    const e = db.endoscopies.find(x=>x.id===id);
    if (!e) return notify("Endoscopy report not found.");
    const p = db.patients.find(x=>x.id===e.patientId);
    const section = (heading,value) => value ? '<section><h2>'+heading+'</h2><p>'+escapeHTML(value)+'</p></section>' : "";
    $("#printArea").innerHTML = '<div class="endoscopy-report-paper"><h1>CareDesk Clinic</h1><p>Endoscopy Report</p><hr><div class="report-meta"><div><small>OPD receipt number</small><b>'+escapeHTML(e.receiptNo)+'</b></div><div><small>Procedure date</small><b>'+displayDate(e.procedureDate)+'</b></div><div><small>Patient</small><b>'+escapeHTML(p?.name||"—")+'</b></div><div><small>Age / Gender</small><b>'+escapeHTML(p?.age||"—")+' / '+escapeHTML(p?.gender||"—")+'</b></div><div><small>Procedure</small><b>'+escapeHTML(e.procedureType)+'</b></div><div><small>Endoscopist</small><b>'+escapeHTML(e.doctor||"—")+'</b></div></div>'+section("Indication",e.indication)+section("Findings",e.findings)+section("Impression / Diagnosis",e.impression)+section("Recommendations",e.recommendations)+section("Additional notes",e.notes)+'<p class="report-sign">Signature: ____________________</p></div>';
    window.print();
  }
  $("#todayLabel").textContent = new Date().toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric",year:"numeric"}).toUpperCase();
  $("#opdForm").addEventListener("submit", event => {event.preventDefault();registerVisit(event.currentTarget);});
  $("#endoscopyForm").addEventListener("submit",event=>{event.preventDefault();saveEndoscopy(event.currentTarget);});
  $("#loadEndoPatient").addEventListener("click",findEndoscopyVisit);
  $("#endoReceiptNo").addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();findEndoscopyVisit();}});
  $("#newEndoscopyBtn").addEventListener("click",()=>{$("#endoscopyForm").reset();$("#endoscopyForm [name=procedureDate]").value=localDate();$("#endoPatientMatch").classList.add("hidden");$("#endoReceiptNo").focus();});
  $("#endoscopySearch").addEventListener("input",renderEndoscopyTable);
  $("#quickRegister").addEventListener("click",showOpd);
  $("#newRegistrationBtn").addEventListener("click",()=>{$("#opdForm").reset();$("#opdForm [name=fee]").value="0";$("#opdForm [name=name]").focus();});
  $("#quickFind").addEventListener("click",()=>{$("#receiptSearch").focus();window.scrollTo({top:0,behavior:"smooth"});});
  $("#searchBtn").addEventListener("click",findByReceipt);
  $("#receiptSearch").addEventListener("keydown",e=>{if(e.key==="Enter")findByReceipt();});
  $("#tableSearch").addEventListener("input",renderPatientList);
  $("#viewAll").addEventListener("click",showOpd);
  $("#backToOpd").addEventListener("click",showOpd);
  $("#printCurrent").addEventListener("click",printReceipt);
  $$("[data-view]").forEach(link=>link.addEventListener("click",event=>{
    event.preventDefault();
    const view=link.dataset.view;
    if(view==="dashboard"){setView("dashboard","Dashboard");updateDashboard();}
    else if(view==="opd")showOpd();
    else if(view==="endoscopy") showEndoscopy();
    else setView("later",link.textContent.trim());
  }));
  updateDashboard();
})();