(function () {
  "use strict";

  // ===== GLOBAL STATE =====
  let connected = false;
  let currentPort = "";
  let currentMode = "campus";

  let simulatedCard = { prefix: "", last: "", first: "", mi: "", student_id: "" };

  let logs = { campus: [], registration: [], attendance: [], library: [] };

  let stats = {
    campus:     { inside: 0, totalEntries: 0, todayEntries: 0 },
    attendance: { present: 0, absent: 0, late: 0 },
    library:    { borrowed: 0, returned: 0, active: 0, entries: 0 },
  };

  let logIdCounter = 0;

  // ===== DOM REFERENCES =====
  const connDot             = document.getElementById("connDot");
  const connLabel           = document.getElementById("connLabel");
  const connectBtn          = document.getElementById("connectBtn");
  const disconnectBtn       = document.getElementById("disconnectBtn");
  const writeBtn            = document.getElementById("writeBtn");
  const readBtn             = document.getElementById("readBtn");
  const deleteBtn           = document.getElementById("deleteBtn");
  const clearFormBtn        = document.getElementById("clearFormBtn");
  const statusMsg           = document.getElementById("statusMessage");
  const statusIcon          = document.getElementById("statusIcon");

  const prefixInp           = document.getElementById("prefix");
  const lastNameInp         = document.getElementById("lastName");
  const firstNameInp        = document.getElementById("firstName");
  const miInp               = document.getElementById("mi");
  const studentIdInp        = document.getElementById("studentId");
  const bookTitleInp        = document.getElementById("bookTitle");

  const campusEntryBtn      = document.getElementById("campusEntryBtn");
  const campusExitBtn       = document.getElementById("campusExitBtn");
  const attendanceMarkBtn   = document.getElementById("attendanceMarkBtn");
  const attendanceLateBtn   = document.getElementById("attendanceLateBtn");
  const libraryBorrowBtn    = document.getElementById("libraryBorrowBtn");
  const libraryReturnBtn    = document.getElementById("libraryReturnBtn");
  const libraryEntryBtn     = document.getElementById("libraryEntryBtn");
  const readCardForCampusBtn = document.getElementById("readCardForCampusBtn");
  const goToRegistrationBtn = document.getElementById("goToRegistrationBtn");

  const currentCardDataCampus = document.getElementById("currentCardDataCampus");
  const currentCardDataReg    = document.getElementById("currentCardDataReg");
  const currentTimeEl         = document.getElementById("currentTime");
  const currentDateEl         = document.getElementById("currentDate");

  // ===== CLOCK =====
  function updateDateTime() {
    const now = new Date();
    currentTimeEl.textContent = now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    currentDateEl.textContent = now.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
  }
  setInterval(updateDateTime, 1000);
  updateDateTime();

  // ===== HELPERS =====
  function forceUppercase(e) {
    const inp = e.target;
    const s = inp.selectionStart, en = inp.selectionEnd;
    const upper = inp.value.toUpperCase();
    if (inp.value !== upper) { inp.value = upper; inp.setSelectionRange(s, en); }
  }
  [prefixInp, lastNameInp, firstNameInp, miInp, studentIdInp].forEach(i => i.addEventListener("input", forceUppercase));

  function setStatus(text, type = "info") {
    statusMsg.textContent = text;
    statusIcon.style.color =
      type === "error"   ? "#e74c3c" :
      type === "warning" ? "#f39c12" :
      type === "success" ? "#2ecc71" : "#3b82f6";
  }

  function updateCurrentCardDisplays() {
    let txt = "— No card loaded —";
    if (simulatedCard.last || simulatedCard.first) {
      // Format: LAST, FIRST M. (PREFIX)
      const middleInitial = simulatedCard.mi ? ` ${simulatedCard.mi}.` : '';
      const prefixPart = simulatedCard.prefix ? ` (${simulatedCard.prefix})` : '';
      txt = `${simulatedCard.last}, ${simulatedCard.first}${middleInitial}${prefixPart} | ID: ${simulatedCard.student_id || "—"}`;
    }
    currentCardDataCampus.textContent = txt;
    currentCardDataReg.textContent = txt === "— No card loaded —" ? "— No data —" : txt;
  }

  // ===== CONNECTION UI =====
  function setConnectedUI(isConnected, portName = "") {
    connected = isConnected;
    const btns = [
      [writeBtn, isConnected], [readBtn, isConnected], [deleteBtn, isConnected],
      [campusEntryBtn, isConnected], [campusExitBtn, isConnected],
      [attendanceMarkBtn, isConnected], [attendanceLateBtn, isConnected],
      [libraryBorrowBtn, isConnected], [libraryReturnBtn, isConnected],
      [libraryEntryBtn, isConnected], [readCardForCampusBtn, isConnected],
      [connectBtn, !isConnected], [disconnectBtn, isConnected],
    ];
    btns.forEach(([btn, enabled]) => (btn.disabled = !enabled));

    if (isConnected) {
      connDot.className = "conn-dot connected";
      connLabel.textContent = `Connected — ${portName}`;
    } else {
      connDot.className = "conn-dot";
      connLabel.textContent = "Disconnected";
    }
  }

  // ===== LOG MANAGEMENT =====
  function addLog(mode, type, title, detail) {
    const log = { id: ++logIdCounter, mode, type, title, detail, timestamp: new Date() };
    logs[mode].unshift(log);

    if (mode === "campus") {
      if (type === "entry") { stats.campus.inside++; stats.campus.totalEntries++; stats.campus.todayEntries++; }
      if (type === "exit")  { stats.campus.inside = Math.max(0, stats.campus.inside - 1); }
    } else if (mode === "attendance") {
      if (type === "present") stats.attendance.present++;
      if (type === "late")    stats.attendance.late++;
      if (type === "absent")  stats.attendance.absent++;
    } else if (mode === "library") {
      if (type === "borrow") { stats.library.borrowed++; stats.library.active++; }
      if (type === "return") { stats.library.returned++; stats.library.active = Math.max(0, stats.library.active - 1); }
      if (type === "entry")  { stats.library.entries++; }
    }

    renderAllLogs();
    updateAllStats();
  }

  const TYPE_ICONS = {
    entry: "sign-in-alt", exit: "sign-out-alt",
    present: "check", late: "clock", absent: "times",
    borrow: "book", return: "undo-alt",
    write: "pen", read: "qrcode", delete: "trash", system: "cog",
  };
  const MODE_ICONS = { campus: "building", registration: "id-card", attendance: "user-check", library: "book" };

  function renderLogsForMode(mode) {
    const container = document.getElementById(`${mode}LogContainer`);
    if (!container) return;

    const activeFilter = document.querySelector(`.filter-chip.active[data-tab="${mode}"]`)?.dataset.filter || "all";
    const filtered = activeFilter === "all" ? logs[mode] : logs[mode].filter(l => l.type === activeFilter);

    if (filtered.length === 0) {
      container.innerHTML = `<div class="empty-log"><i class="fas fa-${MODE_ICONS[mode]}" style="font-size:2rem; opacity:0.3; margin-bottom:8px;"></i><p>No ${mode} logs</p></div>`;
    } else {
      container.innerHTML = filtered.map(log => {
        const timeStr = log.timestamp.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
        const icon = TYPE_ICONS[log.type] || "circle";
        return `
          <div class="log-entry ${log.mode}">
            <div class="log-icon"><i class="fas fa-${icon}"></i></div>
            <div class="log-content">
              <div class="log-title">${log.title} <span class="log-mode-tag">${log.type}</span></div>
              <div class="log-detail">${log.detail}</div>
              <div class="log-time"><i class="far fa-clock"></i> ${timeStr}</div>
            </div>
          </div>`;
      }).join("");
    }

    const badge = document.getElementById(`${mode}LogBadge`);
    if (badge) badge.textContent = `${filtered.length} entries`;
    const count = document.getElementById(`${mode}LogCount`);
    if (count) count.textContent = `${filtered.length} logs`;
  }

  function renderAllLogs() {
    ["campus", "registration", "attendance", "library"].forEach(renderLogsForMode);
  }

  function updateAllStats() {
    document.getElementById("campusTodayEntries").textContent  = stats.campus.todayEntries;
    document.getElementById("campusCurrentInside").textContent = stats.campus.inside;
    document.getElementById("campusTotalEntries").textContent  = stats.campus.totalEntries;

    document.getElementById("attendanceTodayPresent").textContent = stats.attendance.present;
    document.getElementById("attendanceTodayAbsent").textContent  = stats.attendance.absent;
    const total = stats.attendance.present + stats.attendance.absent + stats.attendance.late;
    document.getElementById("attendanceRate").textContent = total > 0 ? Math.round((stats.attendance.present / total) * 100) + "%" : "0%";

    document.getElementById("libraryBooksBorrowed").textContent = stats.library.borrowed;
    document.getElementById("libraryBooksReturned").textContent = stats.library.returned;
    document.getElementById("libraryActiveLoans").textContent   = stats.library.active;
  }

  // ===== TAB SWITCHING =====
  document.querySelectorAll(".nav-tab").forEach(tab => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".nav-tab").forEach(t => t.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach(p => p.classList.remove("active"));
      tab.classList.add("active");
      currentMode = tab.dataset.tab;
      document.getElementById(`panel-${currentMode}`).classList.add("active");
      renderLogsForMode(currentMode);
    });
  });

  goToRegistrationBtn.addEventListener("click", () => {
    document.querySelector(".nav-tab[data-tab='registration']").click();
  });

  document.querySelectorAll(".filter-chip").forEach(chip => {
    chip.addEventListener("click", () => {
      const tab = chip.dataset.tab;
      document.querySelectorAll(`.filter-chip[data-tab="${tab}"]`).forEach(c => c.classList.remove("active"));
      chip.classList.add("active");
      renderLogsForMode(tab);
    });
  });

  // ===== HARDWARE SIMULATION =====
  function refreshPorts() {
    const ports = ["COM3 — Silicon Labs CP210x", "COM5 — USB Serial", "/dev/ttyUSB0 — ESP32"];
    document.getElementById("portSelect").innerHTML = ports
      .map(p => `<option value="${p.split(" — ")[0]}">${p}</option>`)
      .join("");
    setStatus("Port list refreshed");
  }

  function connect() {
    const port = document.getElementById("portSelect").value;
    setStatus(`Connecting to ${port}...`, "warning");
    setTimeout(() => {
      currentPort = port;
      setConnectedUI(true, port);
      setStatus(`Connected to ${port}`, "success");
      addLog("campus", "system", "Hardware Connected", `RFID reader on ${port}`);
      addLog("registration", "system", "Hardware Connected", "RFID reader ready for registration");
    }, 600);
  }

  function disconnect() {
    setConnectedUI(false);
    setStatus("Disconnected", "info");
  }

  // ===== REGISTRATION =====
  function validateForm() {
    if (!lastNameInp.value.trim())  return "Last Name required";
    if (!firstNameInp.value.trim()) return "First Name required";
    if (!miInp.value.trim())        return "Middle Name required";
    if (!studentIdInp.value.trim()) return "Student ID / LRN required";
    return null;
  }

  function writeCard() {
    const err = validateForm();
    if (err) { setStatus(err, "error"); return; }
    simulatedCard = {
      prefix: prefixInp.value.trim(),
      last:   lastNameInp.value.trim(),
      first:  firstNameInp.value.trim(),
      mi:     miInp.value.trim(),
      student_id: studentIdInp.value.trim(),
    };
    updateCurrentCardDisplays();
    setStatus(`Card written: ${simulatedCard.last}, ${simulatedCard.first}`, "success");
    addLog("registration", "write", "Card Written", `${simulatedCard.last}, ${simulatedCard.first} ${simulatedCard.mi}. (${simulatedCard.student_id})`);
  }

  function readCard() {
    if (!simulatedCard.last) {
      simulatedCard = { prefix: "MS.", last: "SANTOS", first: "MARIA", mi: "C", student_id: "2024-0789" };
    }
    prefixInp.value    = simulatedCard.prefix || "";
    lastNameInp.value  = simulatedCard.last;
    firstNameInp.value = simulatedCard.first;
    miInp.value        = simulatedCard.mi;
    studentIdInp.value = simulatedCard.student_id;
    updateCurrentCardDisplays();
    setStatus(`Card read: ${simulatedCard.last}, ${simulatedCard.first}`, "success");
    addLog("registration", "read", "Card Read", `Data retrieved for ${simulatedCard.student_id}`);
  }

  function scanCardForCampus() {
    readCard();
    addLog("campus", "system", "Card Scanned", `Active card: ${simulatedCard.last}, ${simulatedCard.first}`);
  }

  function deleteCard() {
    if (!confirm("Delete all card data?")) return;
    simulatedCard = { prefix: "", last: "", first: "", mi: "", student_id: "" };
    clearForm();
    updateCurrentCardDisplays();
    setStatus("Card data deleted", "success");
    addLog("registration", "delete", "Card Deleted", "Data erased");
  }

  function clearForm() {
    prefixInp.value = lastNameInp.value = firstNameInp.value = miInp.value = studentIdInp.value = "";
  }

  // ===== CAMPUS =====
  function campusEntry() {
    if (!simulatedCard.last) { setStatus("No card data. Scan or register a card first.", "error"); return; }
    const name = `${simulatedCard.last}, ${simulatedCard.first}`;
    addLog("campus", "entry", "Campus Entry", `${name} (${simulatedCard.student_id}) entered campus`);
    setStatus(`Entry recorded: ${name}`, "success");
  }

  function campusExit() {
    if (!simulatedCard.last) { setStatus("No card data.", "error"); return; }
    const name = `${simulatedCard.last}, ${simulatedCard.first}`;
    addLog("campus", "exit", "Campus Exit", `${name} (${simulatedCard.student_id}) exited campus`);
    setStatus(`Exit recorded: ${name}`, "success");
  }

  // ===== ATTENDANCE =====
  function markAttendance() {
    if (!simulatedCard.last) { setStatus("No card data.", "error"); return; }
    const name = `${simulatedCard.last}, ${simulatedCard.first}`;
    addLog("attendance", "present", "Attendance Marked", `${name} (${simulatedCard.student_id}) - Present`);
    setStatus(`Attendance: ${name} marked present`, "success");
  }

  function markLate() {
    if (!simulatedCard.last) { setStatus("No card data.", "error"); return; }
    const name = `${simulatedCard.last}, ${simulatedCard.first}`;
    addLog("attendance", "late", "Late Arrival", `${name} (${simulatedCard.student_id}) - Late`);
    setStatus(`Late arrival: ${name}`, "warning");
  }

  // ===== LIBRARY =====
  function libraryEntry() {
    if (!simulatedCard.last) { setStatus("No card data. Please scan or register a card.", "error"); return; }
    const name = `${simulatedCard.last}, ${simulatedCard.first}`;
    addLog("library", "entry", "Library Entry", `${name} (${simulatedCard.student_id}) entered the library`);
    setStatus(`Library entry recorded: ${name}`, "success");
  }

  function borrowBook() {
    if (!simulatedCard.last) { setStatus("No card data.", "error"); return; }
    const book = bookTitleInp.value.trim() || "Unknown Book";
    const name = `${simulatedCard.last}, ${simulatedCard.first}`;
    addLog("library", "borrow", "Book Borrowed", `${name} borrowed "${book}"`);
    setStatus(`Borrowed: ${book}`, "success");
    bookTitleInp.value = "";
  }

  function returnBook() {
    if (!simulatedCard.last) { setStatus("No card data.", "error"); return; }
    const book = bookTitleInp.value.trim() || "Unknown Book";
    const name = `${simulatedCard.last}, ${simulatedCard.first}`;
    addLog("library", "return", "Book Returned", `${name} returned "${book}"`);
    setStatus(`Returned: ${book}`, "success");
    bookTitleInp.value = "";
  }

  // ===== CLEAR LOGS =====
  function clearLogsForMode(mode) {
    if (!confirm(`Clear all ${mode} logs?`)) return;
    logs[mode] = [];
    if (mode === "campus")     stats.campus     = { inside: 0, totalEntries: 0, todayEntries: 0 };
    if (mode === "attendance") stats.attendance = { present: 0, absent: 0, late: 0 };
    if (mode === "library")    stats.library    = { borrowed: 0, returned: 0, active: 0, entries: 0 };
    renderAllLogs();
    updateAllStats();
    setStatus(`${mode} logs cleared`, "info");
  }

  // ===== EVENT LISTENERS =====
  document.getElementById("refreshPortsBtn").addEventListener("click", refreshPorts);
  connectBtn.addEventListener("click", connect);
  disconnectBtn.addEventListener("click", disconnect);
  writeBtn.addEventListener("click", writeCard);
  readBtn.addEventListener("click", readCard);
  deleteBtn.addEventListener("click", deleteCard);
  clearFormBtn.addEventListener("click", clearForm);
  campusEntryBtn.addEventListener("click", campusEntry);
  campusExitBtn.addEventListener("click", campusExit);
  attendanceMarkBtn.addEventListener("click", markAttendance);
  attendanceLateBtn.addEventListener("click", markLate);
  libraryEntryBtn.addEventListener("click", libraryEntry);
  libraryBorrowBtn.addEventListener("click", borrowBook);
  libraryReturnBtn.addEventListener("click", returnBook);
  readCardForCampusBtn.addEventListener("click", scanCardForCampus);
  document.getElementById("clearCampusLogsBtn").addEventListener("click", () => clearLogsForMode("campus"));
  document.getElementById("clearRegistrationLogsBtn").addEventListener("click", () => clearLogsForMode("registration"));
  document.getElementById("clearAttendanceLogsBtn").addEventListener("click", () => clearLogsForMode("attendance"));
  document.getElementById("clearLibraryLogsBtn").addEventListener("click", () => clearLogsForMode("library"));

  // ===== INIT =====
  refreshPorts();
  setStatus("Ready. Connect hardware to begin");
  updateCurrentCardDisplays();

  setTimeout(() => {
    addLog("campus", "entry", "Campus Entry", "SANTOS, MARIA C. (2024-001) entered campus");
    addLog("campus", "exit", "Campus Exit", "CRUZ, JOHN (2024-002) exited campus");
    addLog("registration", "write", "New Card", "Card written for RIVERA, ALEX");
    addLog("attendance", "present", "Attendance", "RIVERA, ALEX (2024-003) - Present");
    addLog("library", "borrow", "Book Borrowed", 'LEE, JAMIE borrowed "Clean Code"');
    addLog("library", "entry", "Library Entry", "SANTOS, MARIA C. (2024-001) entered the library");
  }, 200);
})();