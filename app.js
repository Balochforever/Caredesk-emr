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
      if (!Array.isArray(parsed.prescriptions)) parsed.prescriptions = [];
      if (!Array.isArray(parsed.medicines)) parsed.medicines = [];
      return parsed;
    } catch (error) {
      console.error("Could not load CareDesk records:", error);
      return {patients: [], visits: [], endoscopies: [], prescriptions: [], medicines: []};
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
  async function loadRemoteOpd() {
    const client = window.CareDeskAuth?.client;
    if (!client) throw new Error("Secure database connection is not ready.");
    const [patientsResult, visitsResult] = await Promise.all([
      client.from("patients").select("*").order("created_at", {ascending:false}),
      client.from("opd_visits").select("*").order("created_at", {ascending:false})
    ]);
    if (patientsResult.error) throw patientsResult.error;
    if (visitsResult.error) throw visitsResult.error;
    db.patients = (patientsResult.data || []).map(p => ({
      id:p.id, name:p.full_name, age:p.age_years == null ? "" : String(p.age_years),
      gender:p.gender || "", phone:p.phone || "", address:p.address || "", createdAt:p.created_at || ""
    }));
    db.visits = (visitsResult.data || []).map(v => ({
      id:v.id, patientId:v.patient_id, receiptNo:v.receipt_no, date:v.visit_date,
      doctor:v.doctor_name || "", fee:Number(v.fee || 0), payment:v.payment_status,
      notes:v.notes || "", createdAt:v.created_at || ""
    }));
    updateDashboard();
  }
  async function loadRemoteEndoscopy() {
    const client = window.CareDeskAuth?.client;
    if (!client) throw new Error("Secure database connection is not ready.");
    const result = await client.from("endoscopy_records").select("*").order("created_at", {ascending:false});
    if (result.error) throw result.error;
    db.endoscopies = (result.data || []).map(record => {
      const visit = db.visits.find(v => v.id === record.visit_id);
      return {id:record.id,visitId:record.visit_id,patientId:visit?.patientId || "",receiptNo:visit?.receiptNo || "",procedureDate:record.procedure_date,procedureType:record.procedure_type,doctor:record.endoscopist || "",indication:record.indication || "",findings:record.findings || "",impression:record.impression || "",recommendations:record.recommendations || "",notes:record.notes || "",createdAt:record.created_at || ""};
    });
    return db.endoscopies;
  }

  async function loadRemotePrescriptions() {
    const client = window.CareDeskAuth?.client;
    if (!client) throw new Error("Secure database connection is not ready.");
    const [medicinesResult, prescriptionsResult] = await Promise.all([
      client.from("medicines").select("*").order("name"),
      client.from("prescriptions").select("*, prescription_items(*)").order("created_at", {ascending:false})
    ]);
    if (medicinesResult.error) throw medicinesResult.error;
    if (prescriptionsResult.error) throw prescriptionsResult.error;
    db.medicines = (medicinesResult.data || []).map(m => ({id:m.id,name:m.name,strength:m.strength || "",form:m.dosage_form || "",notes:m.notes || "",createdAt:m.created_at || ""}));
    db.prescriptions = (prescriptionsResult.data || []).map(r => {
      const visit = db.visits.find(v => v.id === r.visit_id);
      return {id:r.id,visitId:r.visit_id,patientId:visit?.patientId || "",receiptNo:visit?.receiptNo || "",date:r.prescription_date,doctor:r.doctor_name || "",diagnosis:r.diagnosis || "",advice:r.advice || "",followUp:r.follow_up || "",items:(r.prescription_items || []).sort((a,b)=>(a.sort_order||0)-(b.sort_order||0)).map(i=>({id:i.id,medicineId:i.medicine_id || "",name:i.medicine_name,dosage:i.dosage || "",frequency:i.frequency || "",duration:i.duration || "",instructions:i.instructions || ""})),createdAt:r.created_at || ""};
    });
    return {medicines:db.medicines,prescriptions:db.prescriptions};
  }
  async function showOpd() {
    setView("opd","OPD Patients");
    try { await loadRemoteOpd(); renderPatientList(); }
    catch (error) { console.error(error); notify("Could not load OPD records from the secure database."); }
    $("#opdForm").reset();
    $("#opdForm [name=fee]").value = "0";
  }
  async function registerVisit(form) {
    const data = Object.fromEntries(new FormData(form).entries());
    const name = data.name.trim();
    if (!name) return notify("Enter the patient's name.");
    const receiptNo = data.receiptNo.trim();
    if (!receiptNo) return notify("Enter the OPD receipt number.");
    const button = form.querySelector('[type="submit"]');
    if (button) button.disabled = true;
    try {
      await loadRemoteOpd();
      if (db.visits.some(v => String(v.receiptNo).trim().toLowerCase() === receiptNo.toLowerCase()))
        return notify("This OPD receipt number already exists. Enter a different receipt number.");
      const phone = data.phone.trim();
      let patient = phone ? db.patients.find(p => p.phone && p.phone.replace(/\D/g,"") === phone.replace(/\D/g,"")) : null;
      if (patient && !window.confirm(`A patient with this phone number already exists: ${patient.name}. Add a new OPD visit to this patient profile?`)) return;
      const client = window.CareDeskAuth.client;
      const patientPayload = {
        full_name:name, phone:phone || null, age_years:data.age === "" ? null : Number(data.age),
        gender:data.gender || null, address:data.address.trim() || null
      };
      let patientId;
      if (patient) {
        const result = await client.from("patients").update(patientPayload).eq("id",patient.id).select("id").single();
        if (result.error) throw result.error;
        patientId = result.data.id;
      } else {
        const result = await client.from("patients").insert(patientPayload).select("id").single();
        if (result.error) throw result.error;
        patientId = result.data.id;
      }
      const visitResult = await client.from("opd_visits").insert({
        patient_id:patientId, receipt_no:receiptNo, visit_date:localDate(),
        doctor_name:data.doctor.trim() || null, fee:Number(data.fee || 0),
        payment_status:data.payment, notes:data.notes.trim() || null,
        created_by:window.CareDeskAuth.profile?.id || null
      }).select("id").single();
      if (visitResult.error) throw visitResult.error;
      await loadRemoteOpd();
      $("#opdForm").reset();
      $("#opdForm [name=fee]").value = "0";
      renderPatientList();
      notify(`Registration saved with receipt ${receiptNo}`);
      openVisit(visitResult.data.id);
    } catch (error) {
      console.error("OPD database save failed:",error);
      notify(error.code === "23505" ? "That receipt number is already in use." : "Could not save OPD registration. Check the connection and try again.");
    } finally { if (button) button.disabled = false; }
  }

  function dateInRange(value,from,to){if(from&&(!value||value<from))return false;if(to&&(!value||value>to))return false;return true;}
  function reportMatches(values,q){return !q||values.some(v=>String(v||"").toLowerCase().includes(q));}
  async function showReports(){setView("reports","Reports & Printing");try{await loadRemoteOpd();await loadRemoteEndoscopy();await loadRemotePrescriptions();}catch(error){console.error("Reports sync failed:",error);notify("Could not load reports from the secure database.");}renderReports();}
  function renderReports(){
    const from=$("#reportFrom").value,to=$("#reportTo").value,q=$("#reportQuery").value.trim().toLowerCase();
    if(from&&to&&from>to){notify("From date cannot be later than To date.");return;}
    const opd=[...db.visits].filter(v=>{const p=db.patients.find(x=>x.id===v.patientId);return dateInRange(v.date,from,to)&&reportMatches([v.receiptNo,v.doctor,p?.name,p?.phone],q);}).sort((a,b)=>b.date.localeCompare(a.date));
    const endo=[...(db.endoscopies||[])].filter(e=>{const p=db.patients.find(x=>x.id===e.patientId);return dateInRange(e.procedureDate,from,to)&&reportMatches([e.receiptNo,e.doctor,e.procedureType,e.impression,p?.name],q);}).sort((a,b)=>b.procedureDate.localeCompare(a.procedureDate));
    const rx=[...(db.prescriptions||[])].filter(r=>{const p=db.patients.find(x=>x.id===r.patientId);return dateInRange(r.date,from,to)&&reportMatches([r.receiptNo,r.doctor,r.diagnosis,p?.name,...(r.items||[]).map(i=>i.name)],q);}).sort((a,b)=>b.date.localeCompare(a.date));
    $("#reportOpdCount").textContent=opd.length;$("#reportOpdRevenue").textContent=money(opd.filter(v=>v.payment==="Paid").reduce((sum,v)=>sum+Number(v.fee||0),0));$("#reportEndoCount").textContent=endo.length;$("#reportRxCount").textContent=rx.length;
    $("#reportOpdTable").innerHTML=opd.length?'<div class="table-wrap"><table class="data-table"><thead><tr><th>Receipt no.</th><th>Patient</th><th>Date</th><th>Doctor</th><th>Fee</th><th>Payment</th><th></th></tr></thead><tbody>'+opd.map(v=>{const p=db.patients.find(x=>x.id===v.patientId);return '<tr><td><b class="receipt-text">'+escapeHTML(v.receiptNo)+'</b></td><td><b>'+escapeHTML(p?.name||"Unknown")+'</b></td><td>'+displayDate(v.date)+'</td><td>'+escapeHTML(v.doctor||"—")+'</td><td>'+money(v.fee)+'</td><td>'+escapeHTML(v.payment)+'</td><td><button class="row-btn" data-report-open="'+escapeHTML(v.id)+'">Open / print</button></td></tr>';}).join("")+'</tbody></table></div>':'<div class="empty-state"><b>No OPD records match these filters</b></div>';
    $("#reportEndoscopyTable").innerHTML=endo.length?'<div class="table-wrap"><table class="data-table"><thead><tr><th>Receipt no.</th><th>Patient</th><th>Procedure</th><th>Date</th><th>Doctor</th><th></th></tr></thead><tbody>'+endo.map(e=>'<tr><td><b class="receipt-text">'+escapeHTML(e.receiptNo)+'</b></td><td><b>'+escapeHTML(db.patients.find(p=>p.id===e.patientId)?.name||"Unknown")+'</b></td><td>'+escapeHTML(e.procedureType)+'</td><td>'+displayDate(e.procedureDate)+'</td><td>'+escapeHTML(e.doctor||"—")+'</td><td><button class="row-btn" data-report-endo="'+escapeHTML(e.id)+'">Print report</button></td></tr>').join("")+'</tbody></table></div>':'<div class="empty-state"><b>No endoscopy reports match these filters</b></div>';
    $("#reportPrescriptionTable").innerHTML=rx.length?'<div class="table-wrap"><table class="data-table"><thead><tr><th>Receipt no.</th><th>Patient</th><th>Date</th><th>Doctor</th><th>Medicines</th><th></th></tr></thead><tbody>'+rx.map(r=>'<tr><td><b class="receipt-text">'+escapeHTML(r.receiptNo)+'</b></td><td><b>'+escapeHTML(db.patients.find(p=>p.id===r.patientId)?.name||"Unknown")+'</b></td><td>'+displayDate(r.date)+'</td><td>'+escapeHTML(r.doctor||"—")+'</td><td>'+(r.items||[]).length+'</td><td><button class="row-btn" data-report-rx="'+escapeHTML(r.id)+'">Print</button></td></tr>').join("")+'</tbody></table></div>':'<div class="empty-state"><b>No prescriptions match these filters</b></div>';
    $$("[data-report-open]").forEach(b=>b.addEventListener("click",()=>openVisit(b.dataset.reportOpen)));
    $$("[data-report-endo]").forEach(b=>b.addEventListener("click",()=>printEndoscopy(b.dataset.reportEndo)));
    $$("[data-report-rx]").forEach(b=>b.addEventListener("click",()=>printPrescription(b.dataset.reportRx)));
  }

  async function openVisit(visitId) {
    try { await loadRemoteEndoscopy(); await loadRemotePrescriptions(); } catch (error) { console.error("Linked medical history sync failed:",error); notify("Could not load linked medical records."); }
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
      <section class="panel linked-placeholder"><div class="panel-heading"><div><h3>Linked medical records</h3><p>Records connected to this OPD receipt number.</p></div></div><div class="linked-grid"><div><b>Endoscopy</b>${(db.endoscopies||[]).filter(e=>e.visitId===visit.id || (e.receiptNo||"").toLowerCase()===(visit.receiptNo||"").toLowerCase()).length ? (db.endoscopies||[]).filter(e=>e.visitId===visit.id || (e.receiptNo||"").toLowerCase()===(visit.receiptNo||"").toLowerCase()).sort((a,b)=>(b.procedureDate||"").localeCompare(a.procedureDate||"")).map(e=>'<div class="linked-record"><strong>'+escapeHTML(e.procedureType||"Endoscopy")+'</strong><small>'+displayDate(e.procedureDate)+' · '+escapeHTML(e.doctor||"Endoscopist not recorded")+'</small><p><b>Findings:</b> '+escapeHTML(e.findings||"—")+'</p>'+(e.impression?'<p><b>Impression:</b> '+escapeHTML(e.impression)+'</p>':'')+(e.recommendations?'<p><b>Recommendations:</b> '+escapeHTML(e.recommendations)+'</p>':'')+'<button type="button" class="row-btn" data-print-linked-endo="'+escapeHTML(e.id)+'">Print report</button></div>').join("") : '<span>No endoscopy records linked to this OPD visit yet.</span>'}</div><div><b>Prescriptions</b><div id="linkedPrescriptions"></div></div></div></section>`;
    renderLinkedPrescriptions(visit);
    setView("detail","Patient Record");
  }
  document.addEventListener("click",event=>{const button=event.target.closest("[data-print-endo],[data-print-linked-endo],[data-print-prescription],[data-delete-medicine]");if(!button)return;event.preventDefault();if(button.dataset.printEndo||button.dataset.printLinkedEndo)printEndoscopy(button.dataset.printEndo||button.dataset.printLinkedEndo);else if(button.dataset.printPrescription)printPrescription(button.dataset.printPrescription);else if(button.dataset.deleteMedicine)deleteMedicine(button.dataset.deleteMedicine);});
  async function findByReceipt() {
    const value = $("#receiptSearch").value.trim().toUpperCase();
    if (!value) return notify("Enter an OPD receipt number first.");
    try {
      await loadRemoteOpd();
      await loadRemoteEndoscopy();
      const visit = db.visits.find(v=>v.receiptNo.toUpperCase()===value);
      if (!visit) return notify(`No OPD record found for ${value}.`);
      openVisit(visit.id);
    } catch (error) { console.error(error); notify("Could not search the secure database."); }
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

  async function showEndoscopy() {
    setView("endoscopy","Endoscopy");
    if (!$("#endoscopyForm [name=procedureDate]").value) $("#endoscopyForm [name=procedureDate]").value = localDate();
    try { await loadRemoteOpd(); await loadRemoteEndoscopy(); renderEndoscopyTable(); }
    catch (error) { console.error("Endoscopy sync failed:",error); notify("Could not load endoscopy records from the secure database."); }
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
  async function saveEndoscopy(form) {
    const data = Object.fromEntries(new FormData(form).entries());
    const linked = findEndoscopyVisit();
    if (!linked) return;
    if (!data.procedureDate || !data.procedureType || !data.findings.trim()) return notify("Complete the required procedure date, type and findings.");
    const button = form.querySelector('[type="submit"]');
    if (button) button.disabled = true;
    try {
      const result = await window.CareDeskAuth.client.from("endoscopy_records").insert({
        visit_id:linked.visit.id,procedure_date:data.procedureDate,procedure_type:data.procedureType,
        endoscopist:data.doctor.trim() || null,indication:data.indication.trim() || null,
        findings:data.findings.trim(),impression:data.impression.trim() || null,
        recommendations:data.recommendations.trim() || null,notes:data.notes.trim() || null,
        created_by:window.CareDeskAuth.profile?.id || null
      }).select("id").single();
      if (result.error) throw result.error;
      await loadRemoteEndoscopy();
      form.reset();
      $("#endoPatientMatch").classList.add("hidden");
      $("#endoscopyForm [name=procedureDate]").value = localDate();
      renderEndoscopyTable();
      notify("Endoscopy report saved for receipt " + linked.visit.receiptNo);
    } catch (error) {
      console.error("Endoscopy database save failed:",error);
      notify("Could not save the endoscopy report. Check the connection and try again.");
    } finally { if (button) button.disabled = false; }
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

  }
  function printEndoscopy(id) {
    const e = db.endoscopies.find(x=>x.id===id);
    if (!e) return notify("Endoscopy report not found.");
    const p = db.patients.find(x=>x.id===e.patientId);
    const section = (heading,value) => value ? '<section><h2>'+heading+'</h2><p>'+escapeHTML(value)+'</p></section>' : "";
    $("#printArea").innerHTML = '<div class="endoscopy-report-paper"><h1>CareDesk Clinic</h1><p>Endoscopy Report</p><hr><div class="report-meta"><div><small>OPD receipt number</small><b>'+escapeHTML(e.receiptNo)+'</b></div><div><small>Procedure date</small><b>'+displayDate(e.procedureDate)+'</b></div><div><small>Patient</small><b>'+escapeHTML(p?.name||"—")+'</b></div><div><small>Age / Gender</small><b>'+escapeHTML(p?.age||"—")+' / '+escapeHTML(p?.gender||"—")+'</b></div><div><small>Procedure</small><b>'+escapeHTML(e.procedureType)+'</b></div><div><small>Endoscopist</small><b>'+escapeHTML(e.doctor||"—")+'</b></div></div>'+section("Indication",e.indication)+section("Findings",e.findings)+section("Impression / Diagnosis",e.impression)+section("Recommendations",e.recommendations)+section("Additional notes",e.notes)+'<p class="report-sign">Signature: ____________________</p></div>';
    window.print();
  }

  async function showPrescriptions(){setView("prescriptions","Prescriptions");if(!$("#prescriptionForm [name=date]").value)$("#prescriptionForm [name=date]").value=localDate();try{await loadRemoteOpd();await loadRemotePrescriptions();renderPrescriptionItems();renderPrescriptionTable();}catch(error){console.error("Prescription sync failed:",error);notify("Could not load prescriptions and medicines from the secure database.");}}
  async function showMedicines(){setView("medicines","Medicines");try{await loadRemotePrescriptions();renderMedicineTable();}catch(error){console.error("Medicine sync failed:",error);notify("Could not load the medicine catalogue.");}}
  function findPrescriptionVisit(){const receipt=$("#prescriptionReceiptNo").value.trim().toLowerCase();const box=$("#prescriptionPatientMatch");const visit=db.visits.find(v=>String(v.receiptNo).trim().toLowerCase()===receipt);if(!receipt||!visit){box.classList.add("hidden");notify(receipt?"No OPD visit found for that receipt number.":"Enter an OPD receipt number.");return null;}const patient=db.patients.find(p=>p.id===visit.patientId);if(!patient){notify("Patient profile is missing.");return null;}box.textContent="Patient: "+patient.name+" · "+(patient.age||"Age not recorded")+" · "+(patient.gender||"Gender not recorded")+" · OPD receipt: "+visit.receiptNo;box.classList.remove("hidden");return {visit,patient};}
  function medicineSelectHTML(){const options=(db.medicines||[]).map(m=>'<option value="'+escapeHTML(m.name+(m.strength?" — "+m.strength:""))+'">'+escapeHTML(m.name+(m.strength?" — "+m.strength:""))+'</option>').join("");return '<label class="field">Medicine name / strength<select class="rx-name" required><option value="">Select a saved medicine</option>'+options+'</select></label>';}
  function renderPrescriptionItems(){const target=$("#prescriptionItems");if(!target)return;const count=target.querySelectorAll(".prescription-item").length||1;target.innerHTML=Array.from({length:count},()=>'<div class="prescription-item">'+medicineSelectHTML()+'<label class="field">Dosage<input class="rx-dosage" placeholder="e.g. 1 tablet" required></label><label class="field">Frequency<input class="rx-frequency" placeholder="e.g. Twice daily" required></label><label class="field">Duration<input class="rx-duration" placeholder="e.g. 5 days" required></label><label class="field">Instructions<input class="rx-instructions" placeholder="e.g. After meals"></label><button type="button" class="row-btn rx-remove">Remove</button></div>').join("");}
  function addPrescriptionItem(){const target=$("#prescriptionItems");const row=document.createElement("div");row.className="prescription-item";row.innerHTML=medicineSelectHTML()+'<label class="field">Dosage<input class="rx-dosage" placeholder="e.g. 1 tablet" required></label><label class="field">Frequency<input class="rx-frequency" placeholder="e.g. Twice daily" required></label><label class="field">Duration<input class="rx-duration" placeholder="e.g. 5 days" required></label><label class="field">Instructions<input class="rx-instructions" placeholder="e.g. After meals"></label><button type="button" class="row-btn rx-remove">Remove</button>';target.appendChild(row);}
  async function savePrescription(form){
    const linked=findPrescriptionVisit();if(!linked)return;
    const items=[...$("#prescriptionItems").querySelectorAll(".prescription-item")].map(row=>{const selected=row.querySelector(".rx-name").value.trim();const medicine=db.medicines.find(m=>(m.name+(m.strength?" — "+m.strength:""))===selected);return {medicineId:medicine?.id || null,name:medicine?.name || selected,dosage:row.querySelector(".rx-dosage").value.trim(),frequency:row.querySelector(".rx-frequency").value.trim(),duration:row.querySelector(".rx-duration").value.trim(),instructions:row.querySelector(".rx-instructions").value.trim()};});
    if(!items.length||items.some(i=>!i.name||!i.dosage||!i.frequency||!i.duration))return notify("Complete the medicine, dosage, frequency and duration fields.");
    const data=Object.fromEntries(new FormData(form).entries());const button=form.querySelector('[type="submit"]');if(button)button.disabled=true;
    try {
      const client=window.CareDeskAuth.client;
      const saved=await client.from("prescriptions").insert({visit_id:linked.visit.id,prescription_date:data.date,doctor_name:data.doctor.trim()||null,diagnosis:data.diagnosis.trim()||null,advice:data.advice.trim()||null,created_by:window.CareDeskAuth.profile?.id||null}).select("id").single();
      if(saved.error)throw saved.error;
      const itemRows=items.map((item,index)=>({prescription_id:saved.data.id,medicine_id:item.medicineId,medicine_name:item.name,dosage:item.dosage,frequency:item.frequency,duration:item.duration,instructions:item.instructions||null,sort_order:index}));
      const itemResult=await client.from("prescription_items").insert(itemRows);
      if(itemResult.error){await client.from("prescriptions").delete().eq("id",saved.data.id);throw itemResult.error;}
      await loadRemotePrescriptions();form.reset();$("#prescriptionPatientMatch").classList.add("hidden");$("#prescriptionItems").innerHTML="";renderPrescriptionItems();$("#prescriptionForm [name=date]").value=localDate();renderPrescriptionTable();notify("Prescription saved for receipt "+linked.visit.receiptNo);
    } catch(error){console.error("Prescription database save failed:",error);notify("Could not save the prescription. Check the connection and try again.");}
    finally{if(button)button.disabled=false;}
  }
  function renderPrescriptionTable(){const q=($("#prescriptionSearch")?.value||"").trim().toLowerCase();const rows=[...(db.prescriptions||[])].sort((a,b)=>(b.createdAt||"").localeCompare(a.createdAt||"")).filter(r=>{const p=db.patients.find(x=>x.id===r.patientId);return [r.receiptNo,p?.name,r.date,r.doctor,r.diagnosis,...(r.items||[]).map(i=>i.name)].some(v=>String(v||"").toLowerCase().includes(q));});$("#prescriptionTable").innerHTML=rows.length?'<div class="table-wrap"><table class="data-table"><thead><tr><th>OPD receipt</th><th>Patient</th><th>Date</th><th>Doctor</th><th>Medicines</th><th></th></tr></thead><tbody>'+rows.map(r=>'<tr><td><b class="receipt-text">'+escapeHTML(r.receiptNo)+'</b></td><td><b>'+escapeHTML(db.patients.find(p=>p.id===r.patientId)?.name||"Unknown") +'</b></td><td>'+displayDate(r.date)+'</td><td>'+escapeHTML(r.doctor||"—")+'</td><td>'+r.items.length+'</td><td><button class="row-btn" data-print-prescription="'+escapeHTML(r.id)+'">Print</button></td></tr>').join("")+'</tbody></table></div>':'<div class="empty-state"><b>No prescriptions found</b><p>Create a prescription linked to an OPD receipt number.</p></div>';}
  function printPrescription(id){const r=db.prescriptions.find(x=>x.id===id);if(!r)return notify("Prescription not found.");const p=db.patients.find(x=>x.id===r.patientId);$("#printArea").innerHTML='<div class="prescription-paper"><h1>CareDesk Clinic</h1><h2>Prescription</h2><hr><div class="report-meta"><div><small>OPD receipt number</small><b>'+escapeHTML(r.receiptNo)+'</b></div><div><small>Date</small><b>'+displayDate(r.date)+'</b></div><div><small>Patient</small><b>'+escapeHTML(p?.name||"—")+'</b></div><div><small>Age / Gender</small><b>'+escapeHTML(p?.age||"—")+' / '+escapeHTML(p?.gender||"—")+'</b></div><div><small>Doctor</small><b>'+escapeHTML(r.doctor||"—")+'</b></div></div>'+(r.diagnosis?'<h3>Diagnosis / Notes</h3><p>'+escapeHTML(r.diagnosis)+'</p>':"")+'<h3>Medicines</h3><table><thead><tr><th>Medicine</th><th>Dosage</th><th>Frequency</th><th>Duration</th><th>Instructions</th></tr></thead><tbody>'+r.items.map(i=>'<tr><td>'+escapeHTML(i.name)+'</td><td>'+escapeHTML(i.dosage)+'</td><td>'+escapeHTML(i.frequency)+'</td><td>'+escapeHTML(i.duration)+'</td><td>'+escapeHTML(i.instructions||"—")+'</td></tr>').join("")+'</tbody></table>'+(r.advice?'<h3>Advice / Follow-up</h3><p>'+escapeHTML(r.advice)+'</p>':"")+'<p class="report-sign">Doctor signature: ____________________</p></div>';window.print();}
  function renderMedicineTable(){const q=($("#medicineSearch")?.value||"").trim().toLowerCase();const rows=[...(db.medicines||[])].filter(m=>[m.name,m.strength,m.form,m.notes].some(v=>String(v||"").toLowerCase().includes(q)));$("#medicineTable").innerHTML=rows.length?'<div class="table-wrap"><table class="data-table"><thead><tr><th>Medicine</th><th>Strength</th><th>Form</th><th>Notes</th><th></th></tr></thead><tbody>'+rows.map(m=>'<tr><td><b>'+escapeHTML(m.name)+'</b></td><td>'+escapeHTML(m.strength||"—")+'</td><td>'+escapeHTML(m.form||"—")+'</td><td>'+escapeHTML(m.notes||"—")+'</td><td><button class="row-btn" data-delete-medicine="'+escapeHTML(m.id)+'">Delete</button></td></tr>').join("")+'</tbody></table></div>':'<div class="empty-state"><b>No medicines in catalogue</b><p>Add medicine names to reuse them in prescriptions.</p></div>';}
  async function deleteMedicine(id){if(!window.confirm("Remove this medicine from the catalogue? Existing prescriptions will remain unchanged."))return;try{const result=await window.CareDeskAuth.client.from("medicines").delete().eq("id",id);if(result.error)throw result.error;await loadRemotePrescriptions();renderMedicineTable();notify("Medicine removed from catalogue.");}catch(error){console.error("Medicine delete failed:",error);notify("Could not remove this medicine.");}}
  async function saveMedicine(form){const d=Object.fromEntries(new FormData(form).entries());const name=d.name.trim();if(!name)return notify("Enter a medicine name.");if(db.medicines.some(m=>m.name.toLowerCase()===name.toLowerCase()&&(m.strength||"").toLowerCase()===d.strength.trim().toLowerCase()))return notify("This medicine and strength already exist.");const button=form.querySelector('[type="submit"]');if(button)button.disabled=true;try{const result=await window.CareDeskAuth.client.from("medicines").insert({name,strength:d.strength.trim(),dosage_form:d.form||null,notes:d.notes.trim()||null});if(result.error)throw result.error;await loadRemotePrescriptions();form.reset();renderMedicineTable();notify("Medicine added to catalogue.");}catch(error){console.error("Medicine save failed:",error);notify(error.code==="23505"?"This medicine and strength already exist.":"Could not save the medicine.");}finally{if(button)button.disabled=false;}}

  function renderLinkedPrescriptions(visit){const target=$("#linkedPrescriptions");if(!target)return;const records=(db.prescriptions||[]).filter(r=>r.visitId===visit.id||String(r.receiptNo||"").trim().toLowerCase()===String(visit.receiptNo||"").trim().toLowerCase()).sort((a,b)=>(b.date||"").localeCompare(a.date||""));target.innerHTML=records.length?records.map(r=>'<div class="linked-record"><strong>Prescription · '+displayDate(r.date)+'</strong><small>'+escapeHTML(r.doctor||"Doctor not recorded")+' · '+r.items.length+' medicine(s)</small><p>'+r.items.map(i=>escapeHTML(i.name)+' — '+escapeHTML(i.dosage)+', '+escapeHTML(i.frequency)+', '+escapeHTML(i.duration)).join("<br>")+'</p><button type="button" class="row-btn" data-print-prescription="'+escapeHTML(r.id)+'">Print prescription</button></div>').join(""):'<span>No prescriptions linked to this OPD visit yet.</span>';}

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
    else if(view==="prescriptions")showPrescriptions();
    else if(view==="medicines")showMedicines();
    else if(view==="reports")showReports();
  }));
  ["reportFrom","reportTo","reportQuery"].forEach(id=>$("#"+id).addEventListener("input",renderReports));
  $("#clearReportFilters").addEventListener("click",()=>{$("#reportFrom").value="";$("#reportTo").value="";$("#reportQuery").value="";renderReports();});
  $("#prescriptionForm").addEventListener("submit",e=>{e.preventDefault();savePrescription(e.currentTarget);});
  $("#loadPrescriptionPatient").addEventListener("click",findPrescriptionVisit);
  $("#prescriptionReceiptNo").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();findPrescriptionVisit();}});
  $("#newPrescriptionBtn").addEventListener("click",()=>{$("#prescriptionForm").reset();$("#prescriptionItems").innerHTML="";renderPrescriptionItems();$("#prescriptionForm [name=date]").value=localDate();$("#prescriptionReceiptNo").focus();});
  $("#addPrescriptionMedicine").addEventListener("click",addPrescriptionItem);
  $("#prescriptionItems").addEventListener("click",e=>{if(e.target.closest(".rx-remove")){const rows=[...$("#prescriptionItems").querySelectorAll(".prescription-item")];if(rows.length>1)e.target.closest(".prescription-item").remove();else notify("At least one medicine row is required.");}});
  $("#prescriptionSearch").addEventListener("input",renderPrescriptionTable);
  $("#medicineForm").addEventListener("submit",e=>{e.preventDefault();saveMedicine(e.currentTarget);});
  $("#medicineSearch").addEventListener("input",renderMedicineTable);
  renderPrescriptionItems();
  window.addEventListener("caredesk:ready", async () => {
    try { await loadRemoteOpd(); await loadRemoteEndoscopy(); await loadRemotePrescriptions(); }
    catch (error) { console.error("Initial clinical data sync failed:",error); notify("Could not load clinical records from the secure database."); }
  });
})();