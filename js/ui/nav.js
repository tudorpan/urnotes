/* urNotes · Navigare, căutare, adaugă rapid, notificări, mesaje, anulare.
   Fișierele din js/ se încarcă în ordinea din index.html și împart același spațiu global (scripturi clasice). */
"use strict";

/* ==================== NAVIGARE ==================== */
/** Bara de sus: umbră doar după derulare + înălțimea reală în --appbar-h (folosită de lista lipită din catalog). */
function initAppBar() {
    const bar = $("app-bar");
    if (!bar) return;
    const onScroll = () => bar.classList.toggle("is-scrolled", window.scrollY > 4);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    const setHeight = () => document.documentElement.style.setProperty("--appbar-h", `${bar.offsetHeight}px`);
    setHeight();
    if (window.ResizeObserver) new ResizeObserver(setHeight).observe(bar);
}

function switchTab(tabId) {
    if (!$(tabId)) return;
    hideChartTip();
    closeCustomSelect({ restoreFocus: false });
    const changed = ui.activeTab !== tabId;
    ui.activeTab = tabId;
    // cifrele „numără” doar la prima deschidere; la următoarele intrări pagina apare direct, fără să pară reîncărcată
    // Progresul apare direct (fără bare care cresc sau cifre care numără)
    // Fiecare filă își ține minte cât ai derulat (ca în aplicațiile de iPhone): te întorci exact unde rămăseseși.
    const scrollMem = switchTab.scrollMem || (switchTab.scrollMem = {});
    if (changed && document.body.dataset.page) scrollMem[document.body.dataset.page] = window.scrollY;

    const from = document.body.dataset.page;
    const showTab = () => document.querySelectorAll(".tab-content").forEach(el => el.classList.toggle("active", el.id === tabId));
    const deferred = changed && switchTab.tapped && from && !/jsdom/i.test(navigator.userAgent || "") && !reduceMotion();
    if (!deferred) showTab(); // altfel pagina nouă apare abia când e desenată (sub tranziție), ca să nu fie așezată de două ori

    // Patru secțiuni (Azi, Note, Calendar, Plan) + Eu; paginile cu file (Progres, Ce-ar fi dacă, Examene) aprind secțiunea lor
    const group = TABS[tabId]?.group;
    // o estompare scurtă la schimbarea filei, dar nu la prima pagină de la pornire
    let covered = false; // ecranul de tranziție acoperă pagina: o putem desena puțin mai târziu
    if (changed && from) {
        document.body.classList.add("page-in");
        // fără amânare (o schimbare din cod, nu o atingere): pagina nouă e gata chiar acum, deci ecranul de tranziție
        // trebuie să fie plin din primul cadru, altfel s-ar vedea pagina înaintea animației
        if (typeof showTabLoader === "function") covered = showTabLoader({ instant: !deferred }) === true;
        clearTimeout(switchTab.pageInT);
        switchTab.pageInT = setTimeout(() => document.body.classList.remove("page-in"), 520);
    }
    document.body.dataset.page = tabId;
    document.body.classList.toggle("is-subpage", Boolean(TABS[tabId]?.parent));
    document.querySelectorAll("[data-action='nav'], [data-action='side-note']").forEach(btn => {
        const active = btn.dataset.group ? btn.dataset.group === group : btn.dataset.tab === tabId;
        const isNav = btn.classList.contains("tab-btn") || btn.classList.contains("mobile-nav-btn") || btn.classList.contains("subnav-btn") || btn.id === "me-btn";
        btn.classList.toggle("active", active && isNav);
        if (isNav) {
            if (active) btn.setAttribute("aria-current", "page");
            else btn.removeAttribute("aria-current");
        }
    });

    closeQuickAdd({ restoreFocus: false });
    // Atingere pe bara de file: întâi se vede răspunsul (fila aprinsă, ecranul de tranziție), abia apoi se desenează
    // pagina, dedesubt, cât timp e acoperită. Altfel degetul ar aștepta desenarea până să se întâmple ceva pe ecran.
    const draw = () => {
        if (ui.activeTab !== tabId) return; // între timp ai ales altă filă
        showTab();
        renderActiveTab();
        if (changed && Math.abs(window.scrollY - (scrollMem[tabId] || 0)) > 1) window.scrollTo({ top: scrollMem[tabId] || 0 });
        // după ce pagina nouă s-a așezat (fonturi, bara de derulare), o mai potrivim o dată
        requestAnimationFrame(() => moveNavPill(false));
        if (typeof queueSidePill === "function") queueSidePill();
        watchPageTitle();
    };
    requestAnimationFrame(() => moveNavPill()); // citește poziții: după desenare, nu în mijlocul ei
    if (deferred && covered) {
        // pagina veche se stinge sub ecranul de tranziție; abia când acesta e plin (după ~60 ms) apare cea nouă, dedesubt
        const t0 = performance.now();
        const wait = () => (performance.now() - t0 >= TAB_LOADER_FADE_MS ? draw() : requestAnimationFrame(wait));
        requestAnimationFrame(wait);
    }
    else draw();
    switchTab.tapped = false;
}

/* ---------- mișcare: pagina intră din partea în care mergi, cardurile apar pe rând ---------- */
const TAB_ORDER = ["tab-dashboard", "tab-catalog", "tab-statistici", "tab-simulator", "tab-calendar", "tab-plan", "tab-examene", "tab-setari"];
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
function animateTabEnter(tabId, from) {
    const el = $(tabId);
    if (!el || reduceMotion()) return;
    const dir = TAB_ORDER.indexOf(tabId) >= TAB_ORDER.indexOf(from) ? "fwd" : "back";
    el.classList.remove("enter-fwd", "enter-back", "is-entering");
    void el.offsetWidth; // repornește animația
    el.classList.add(`enter-${dir}`, "is-entering");
    clearTimeout(el._enterT);
    document.body.classList.add("is-entering-page");
    el._enterT = setTimeout(() => { el.classList.remove("enter-fwd", "enter-back", "is-entering"); document.body.classList.remove("is-entering-page"); }, 400);
}

/** Pastila din bara de jos alunecă sub fila activă. */
function moveNavPill(pop = true) {
    const pill = $("nav-pill");
    const nav = pill?.parentElement;
    if (!pill || !nav) return;
    const btn = nav.querySelector(".mobile-nav-btn.active");
    // Pastila e ascunsă din CSS (fila activă e evidențiată direct): nu o mai măsurăm la fiecare schimbare de filă,
    // fiindcă măsurarea obligă browserul să așeze toată pagina pe loc.
    if (pill._off === undefined) pill._off = getComputedStyle(pill).display === "none";
    if (!pill._off) {
        if (nav.offsetParent === null) return;
        if (!btn) { pill.style.opacity = "0"; return; }
        // offsetLeft/offsetWidth ignoră efectul de apăsare (scale), deci pastila nu se oprește strâmb
        pill.style.opacity = "1";
        pill.style.width = `${btn.offsetWidth}px`;
        pill.style.transform = `translateX(${btn.offsetLeft}px)`;
    }
    if (!btn) return;
    if (pop && !reduceMotion()) {
        // reia săritura fără să forțeze o nouă așezare a paginii
        if (btn.classList.contains("is-pop")) btn.getAnimations?.({ subtree: true }).forEach(a => { a.currentTime = 0; a.play(); });
        else btn.classList.add("is-pop");
        document.querySelectorAll(".mobile-nav-btn.is-pop").forEach(b => b !== btn && b.classList.remove("is-pop"));
    }
}

/** Înălțimea barei de sus (--appbar-h), citită o singură dată și din nou doar când se schimbă ecranul:
    citită la fiecare schimbare de filă, ar obliga browserul să recalculeze stilurile pe loc. */
let appbarH = null;
function appbarHeight() {
    if (appbarH === null) appbarH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--appbar-h")) || 0;
    return appbarH;
}
if (typeof window !== "undefined") window.addEventListener("resize", () => { appbarH = null; }, { passive: true });

/** Titlul mare al paginii „urcă” în bara de sus când derulezi (ca în aplicațiile de iPhone). */
let titleObserver = null;
/** Bara de sus știe unde ești: butonul „înapoi” pe sub-pagini și, pe ecrane mari, calea („Note › Progresul tău”). */
function renderTopbarPlace() {
    const def = TABS[ui.activeTab] || {};
    // parent: sub-pagină cu „înapoi”; hub: o filă a unei secțiuni (Note › Progres) — calea o arată, dar fără „înapoi”
    const up = def.parent || def.hub;
    const parent = up && TABS[up];
    const back = $("topbar-back");
    if (back) {
        back.hidden = !def.parent;
        if (def.parent) { back.dataset.tab = def.parent; setText("topbar-back-label", parent.title); back.setAttribute("aria-label", `Înapoi la ${parent.title}`); }
    }
    const crumb = $("topbar-crumb");
    if (crumb) {
        const em = e => e ? `<span class="crumb-emoji" aria-hidden="true">${e}</span>` : "";
        const here = `${em(PAGE_EMOJI[ui.activeTab])}${escapeHTML(def.title || "")}`;
        const sep = `<span class="crumb-sep" aria-hidden="true">›</span>`;
        const mat = ui.activeTab === "tab-catalog" && ui.catalog?.showDetail && state.subjects[ui.catalog.selected] ? ui.catalog.selected : "";
        crumb.innerHTML = mat
            ? `<button type="button" class="crumb-link" data-action="cat-back">${here}</button>${sep}<b aria-current="page">${em(subjectEmoji(mat))}${escapeHTML(mat)}</b>`
            : parent
            ? `<button type="button" class="crumb-link" data-action="nav" data-tab="${up}">${em(PAGE_EMOJI[up])}${escapeHTML(parent.title)}</button>${sep}<b aria-current="page">${here}</b>`
            : `<b aria-current="page">${here}</b>`;
    }
}

function watchPageTitle() {
    renderTopbarPlace();
    const slot = $("topbar-title");
    if (!slot || !("IntersectionObserver" in window)) return;
    titleObserver?.disconnect();
    document.body.classList.remove("title-docked");
    const h = $(ui.activeTab)?.querySelector("h2");
    if (!h) return;
    slot.textContent = [...h.childNodes].filter(n => n.nodeType === 3 || !n.matches?.(".help-dot")).map(n => n.textContent).join("").trim();
    const bar = appbarHeight() || 60;
    titleObserver = new IntersectionObserver(([e]) => {
        document.body.classList.toggle("title-docked", !e.isIntersecting && e.boundingClientRect.top < bar);
    }, { rootMargin: `-${Math.round(bar)}px 0px 0px 0px`, threshold: 0 });
    titleObserver.observe(h);
}

/** Cifrele mari „numără” până la valoarea nouă. */
const countedFrom = {};
function countUp(el, key, to, decimals = 2) {
    if (!el || !Number.isFinite(to)) return;
    const from = countedFrom[key];
    countedFrom[key] = to;
    if (from === undefined || from === to || reduceMotion()) return;
    // o pulsație scurtă în culoarea schimbării: a urcat sau a coborât
    el.classList.remove("roll-up", "roll-down");
    void el.offsetWidth;
    el.classList.add(to > from ? "roll-up" : "roll-down");
    setTimeout(() => el.classList.remove("roll-up", "roll-down"), 1300);
    const start = performance.now(), dur = 650;
    const step = now => {
        const t = Math.min(1, (now - start) / dur);
        const k = 1 - Math.pow(1 - t, 3);
        el.textContent = (from + (to - from) * k).toFixed(decimals);
        if (t < 1 && document.contains(el)) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}

/** Toate numerele marcate cu data-roll="cheie" (și data-v = valoarea) se rostogolesc de la valoarea de data trecută
    la cea nouă, ca un contor: vezi cum s-a mișcat media după o notă, nu doar că s-a schimbat. */
function rollNumbers(root = document) {
    root.querySelectorAll?.("[data-roll]").forEach(el => {
        const v = Number(el.dataset.v);
        if (Number.isFinite(v)) countUp(el, `roll:${el.dataset.roll}`, v, Number(el.dataset.dec ?? 2));
    });
}

/** Tema întunecată / luminoasă, dintr-o atingere (pagina „Eu”). */
function toggleTheme() {
    const dark = document.body.classList.contains("dark-mode");
    state.settings.appearance.theme = dark ? "light" : "dark";
    applyAppearanceSettings();
    refresh();
    if (ui.activeTab === "tab-setari") loadSettingsIntoUI();
    showToast(dark ? "Tema: luminoasă." : "Tema: întunecată.");
}

/* ==================== ADAUGĂ RAPID (+) ==================== */
const QUICK_ADD = {
    grade: () => openAddGradeModal(),
    test: () => openEventModal({ type: "Test" }),
    homework: () => openEventModal({ type: "Temă" }),
    event: () => openEventModal({ type: "Proiect" }),
    subject: () => promptAddMaterie(),
    hypo: () => switchTab("tab-simulator")
};
const QUICK_ADD_KEYS = { n: "grade", t: "test", h: "homework", e: "event", m: "subject", s: "hypo" };
let quickAddReturn = null;

function openQuickAdd(anchor) {
    if (!requireAccount()) return;
    // „Adaugă” deschide bara de adăugat (faza 3: un singur fel de a adăuga); meniul vechi rămâne doar ca rezervă
    if (typeof ccOpenGlobal === "function") { ccOpenGlobal(); return; }
    const box = $("quick-add");
    if (!box) return;
    if (!box.hidden) {
        closeQuickAdd();
        return;
    }
    quickAddReturn = anchor || document.activeElement;
    box.hidden = false;
    $("quick-add-btn")?.setAttribute("aria-expanded", "true");
    // Pe ecrane mari, meniul apare lângă butonul apăsat: în dreapta celui din meniul lateral, sub cel din bara de sus.
    // Pe telefon e o foaie care urcă de jos.
    const card = box.querySelector(".quick-add-card");
    const visible = el => el && el.getClientRects().length > 0 && el.getBoundingClientRect().width > 0;
    const btn = [anchor, document.querySelector(".side-add"), $("quick-add-btn")].find(el => el?.closest && visible(el) && !el.closest("#quick-add"));
    card.style.top = card.style.right = card.style.left = card.style.bottom = "";
    card.classList.remove("is-side");
    if (btn && window.innerWidth > 900) {
        const r = btn.getBoundingClientRect();
        const h = card.offsetHeight || 360, gap = 8, pad = 12;
        if (btn.closest(".sidebar")) {
            card.classList.add("is-side");
            card.style.left = `${Math.round(r.right + gap + 4)}px`;
            card.style.top = `${Math.round(Math.max(pad, Math.min(r.top - 8, window.innerHeight - h - pad)))}px`;
        } else {
            card.style.top = `${Math.round(Math.min(r.bottom + gap, window.innerHeight - h - pad))}px`;
            card.style.right = `${Math.round(window.innerWidth - r.right)}px`;
        }
    }
    box.querySelector(".qa-item")?.focus();
}

function closeQuickAdd({ restoreFocus = true } = {}) {
    const box = $("quick-add");
    if (!box || box.hidden) return;
    leaveGhost(box, { card: ".quick-add-card", backdrop: ".quick-add-backdrop" });
    box.hidden = true;
    $("quick-add-btn")?.setAttribute("aria-expanded", "false");
    if (restoreFocus && quickAddReturn && document.contains(quickAddReturn)) quickAddReturn.focus();
}

function runQuickAdd(kind) {
    if (!QUICK_ADD[kind]) return;
    closeQuickAdd({ restoreFocus: false });
    QUICK_ADD[kind]();
}

/* ==================== NOTIFICĂRI ==================== */
let notifReturn = null;

function openNotifPanel() {
    const panel = $("notif-panel");
    if (!panel) return;
    closeQuickAdd({ restoreFocus: false });
    notifReturn = document.activeElement;
    panel.hidden = false;
    document.body.classList.add("modal-open");
    renderAlerts();
    panel.querySelector(".drawer-card [data-action='notif-close']")?.focus();
}

function closeNotifPanel({ restoreFocus = true } = {}) {
    const panel = $("notif-panel");
    if (!panel || panel.hidden) return;
    leaveGhost(panel, { card: ".drawer-card", backdrop: ".drawer-backdrop" });
    panel.hidden = true;
    if ($("action-modal").hidden) document.body.classList.remove("modal-open");
    if (restoreFocus && notifReturn && document.contains(notifReturn)) notifReturn.focus();
}

/** Ține focusul (Tab) în interiorul unui panou deschis. */
function trapFocusIn(container, event) {
    if (event.key !== "Tab" || !container) return;
    const items = [...container.querySelectorAll(FOCUSABLE)].filter(el => el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
    }
}

const isTyping = el => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

function bindShellEvents() {
    // Scurtături globale (capturate înaintea celorlalte, ca Escape să închidă întâi panoul de sus)
    document.addEventListener("keydown", event => {
        if (customSelect.open) return; // tastele aparțin listei derulante deschise
        const k = event.key;
        // Configurarea ocupă tot ecranul: fără scurtături, focusul rămâne în ea
        if (!$("setup").hidden) {
            if ($("action-modal").hidden) trapFocusIn($("setup"), event);
            return;
        }
        // Turul ghidat: tastele lui, nimic altceva
        if (tour.open) {
            handleTourKey(event);
            return;
        }
        // La fel ecranul de autentificare (Escape îl închide doar dacă elevul a ales deja cum folosește aplicația)
        if (!$("auth").hidden) {
            if (!$("action-modal").hidden) return;
            if (k === "Escape" && cloud.seenUser && lsGet(SYNC_KEYS.choice)) closeAuth();
            else trapFocusIn($("auth"), event);
            return;
        }
        const modalOpen = !$("action-modal").hidden;
        // Ctrl/⌘+Z: anulează ultima ștergere (doar cât timp mesajul cu „Anulează” e pe ecran și nu scrii într-un câmp)
        if ((event.ctrlKey || event.metaKey) && !event.shiftKey && k.toLowerCase() === "z" && pendingUndo && !isTyping(event.target)) {
            event.preventDefault();
            pendingUndo.run();
            return;
        }
        if (!$("quick-add").hidden) {
            if (k === "Escape") { event.preventDefault(); event.stopPropagation(); closeQuickAdd(); return; }
            const kind = QUICK_ADD_KEYS[k.toLowerCase()];
            if (kind && !event.ctrlKey && !event.metaKey && !event.altKey) { event.preventDefault(); runQuickAdd(kind); return; }
            if (k === "ArrowDown" || k === "ArrowUp") {
                event.preventDefault();
                const items = [...$("quick-add").querySelectorAll(".qa-item")];
                const i = items.indexOf(document.activeElement);
                items[(i + (k === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
            }
            trapFocusIn($("quick-add"), event);
            return;
        }
        if (!$("notif-panel").hidden && !modalOpen) {
            if (k === "Escape") { event.preventDefault(); event.stopPropagation(); closeNotifPanel(); }
            else if (!$("notif-panel").classList.contains("is-modeless")) trapFocusIn($("notif-panel"), event);
            return;
        }
        // Ctrl/⌘+K: caută (materii, pagini, evenimente, comenzi), de oriunde
        if ((event.ctrlKey || event.metaKey) && !event.altKey && k.toLowerCase() === "k" && typeof openPalette === "function") { event.preventDefault(); openPalette(); return; }
        if (modalOpen || cc?.open || document.body.classList.contains("tt-open") || isTyping(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
        // în Calendar, ca la Google: D / X / W / M / A schimbă modul, J / K (sau săgețile) merg înainte și înapoi,
        // T = azi, C = eveniment nou; cu detaliile deschise, E = editează, Delete = șterge
        if (ui.activeTab === "tab-calendar" && typeof setCalView === "function") {
            if ($("gc-pop") && ui.cal.pop) {
                if (k.toLowerCase() === "e") { event.preventDefault(); const { id, date } = ui.cal.pop; closeEvPop(false); openEventModal({ id, date }); return; }
                if (k === "Delete" || k === "Backspace") { event.preventDefault(); const { id, date } = ui.cal.pop; closeEvPop(false); promptDeleteEvent(id, date); return; }
            }
            const view = { d: "day", x: "3day", w: "week", m: "month", a: "schedule" }[k.toLowerCase()];
            if (view) { event.preventDefault(); setCalView(view); return; }
            if (k.toLowerCase() === "t") { event.preventDefault(); ui.cal.date = getLocalDateKey(); ui.cal.mini = null; renderCalendar(); return; }
            if (k.toLowerCase() === "c") { event.preventDefault(); calCreate(); return; }
            const step = { j: 1, k: -1, ArrowRight: 1, ArrowLeft: -1 }[k.length === 1 ? k.toLowerCase() : k];
            if (step) { event.preventDefault(); calNavigate(step); return; }
        }
        // tastele scurte deschid bara de adăugat: N = notă, T = test, H = temă
        const quick = { n: "Notă", t: "Test", h: "Temă" }[k.toLowerCase()];
        if (quick) { event.preventDefault(); ccOpenGlobal({ type: quick }); }
        if (k === "/") { event.preventDefault(); openPalette?.(); }
        if (k === "?") { event.preventDefault(); openShortcuts(); }
    }, true);

    // Închide meniul „Adaugă” la redimensionare (poziția lui depinde de buton).
    window.addEventListener("resize", () => closeQuickAdd({ restoreFocus: false }));
}

/* ==================== TOAST ==================== */
const TOAST_ICONS = { "🏆": "trophy", "🔥": "flame", "📈": "trend-up", "🎯": "target", "📚": "notebook", "💾": "save", "🗓": "calendar-days", "⚙": "settings", "↩": "undo", "🎖": "medal", "✅": "check-circle", "↻": "refresh", "☁": "check-circle", "🔔": "bell", "🎉": "sparkles", "🎓": "graduation" };

/**
 * Mesaj scurt jos pe ecran. Opțional cu un buton (ex. „Anulează”).
 * Cât timp mouse-ul e deasupra sau butonul are focus, mesajul nu dispare.
 */
function showToast(msg, { action = "", onAction = null, duration = 3000, actionIcon = "undo" } = {}) {
    const container = $("toast-container");
    if (!container) return null;
    // Veștile bune (realizări, nivel nou) așteaptă până se termină configurarea: nu acoperă pașii
    if ($("setup") && !$("setup").hidden && /^\s*(🏆|🎉)/u.test(msg)) {
        (showToast.later ||= []).push([msg, { action, onAction, duration, actionIcon }]);
        return null;
    }

    // Un emoji la începutul mesajului alege iconița și tonul; textul afișat rămâne curat.
    const lead = /^\s*([\u2190-\u21FF\u2600-\u27BF\u{1F300}-\u{1FAFF}])\uFE0F?\s*/u.exec(msg);
    const warn = Boolean(lead) && lead[1] === "⚠";
    const text = lead ? msg.slice(lead[0].length) : msg;
    const toastIcon = warn ? "alert" : lead && TOAST_ICONS[lead[1]] ? TOAST_ICONS[lead[1]] : action ? "trash" : "check-circle";
    const toast = document.createElement("div");
    toast.className = `toast${warn ? " is-warn" : ""}${action ? " has-action" : ""}`;
    // Veștile bune le dă colegul: fața lui în locul bifei (avertizările și „Anulează” rămân cu iconiță)
    const PAL_TOAST = { "check-circle": "happy", trophy: "starry", flame: "starry", sparkles: "party", medal: "proud", "trend-up": "happy", target: "happy", graduation: "proud", calendar: "thinking", bell: "thinking", "calendar-days": "wink", save: "wink" };
    const palMood = !warn && !action && PAL_TOAST[toastIcon];
    toast.innerHTML = `${palMood ? `<span class="toast-pal" aria-hidden="true">${buddySVG(palMood, "toast-buddy")}</span>` : icon(toastIcon, "toast-ico")}<span class="toast-text">${escapeHTML(text)}</span>${action
        ? `<button type="button" class="toast-action" title="${escapeHTML(actionIcon === "undo" ? `${action} (Ctrl+Z)` : action)}">${icon(actionIcon)} ${escapeHTML(action)}</button>` : ""}`;
    // câte un mesaj pe rând: cele vechi fără buton pleacă; unul cu „Anulează” rămâne până expiră
    container.querySelectorAll(".toast:not(.leaving):not(.has-action)").forEach(t => t.leave?.());
    container.appendChild(toast);
    // veștile bune (realizare, nivel nou): mesajul strălucește, Tiți face petrecere
    if (/^\s*(🏆|🎉)/u.test(msg)) {
        toast.classList.add("is-celebrate");
        if (typeof palReact === "function") palReact("party", 2600);
    }

    let timer = 0;
    const leave = () => {
        clearTimeout(timer);
        if (toast.classList.contains("leaving")) return;
        toast.classList.add("leaving");
        setTimeout(() => toast.remove(), 300);
        toast.dispatchEvent(new CustomEvent("toast-gone"));
    };
    const arm = ms => { clearTimeout(timer); timer = setTimeout(leave, ms); };
    toast.addEventListener("mouseenter", () => clearTimeout(timer));
    toast.addEventListener("mouseleave", () => arm(2000));
    toast.addEventListener("focusin", () => clearTimeout(timer));
    toast.addEventListener("focusout", () => arm(2000));
    toast.querySelector(".toast-action")?.addEventListener("click", () => {
        onAction?.();
        leave();
    });
    toast.leave = leave;
    arm(duration);
    return toast;
}

/* ==================== ANULARE ==================== */
/*
 * Ștergerile simple nu mai cer confirmare: se fac imediat, iar mesajul de jos are „Anulează” (sau Ctrl+Z).
 * Înainte de ștergere se păstrează o copie a datelor; anularea o pune la loc doar dacă între timp
 * nu s-a mai salvat nimic altceva (altfel ar șterge și modificările făcute după).
 */
const UNDO_MS = 7000;
const UNDO_KEYS = ["subjects", "calendar", "timetable", "purtare", "activity", "history", "alertMeta", "achievements", "plan", "archive", "exams", "pal"];
let saveCounter = 0;
let pendingUndo = null;

function withUndo(message, mutate, { afterUndo = null } = {}) {
    const snap = clone(Object.fromEntries(UNDO_KEYS.map(k => [k, state[k]])));
    const simSnap = clone(sim);
    if (mutate() === false) return;
    refresh();

    const token = { at: saveCounter, toast: null };
    token.run = () => {
        if (pendingUndo !== token) return;
        pendingUndo = null;
        token.toast?.leave();
        if (saveCounter !== token.at) {
            showToast("⚠️ Nu mai pot anula: între timp s-au schimbat și alte date.");
            return;
        }
        closeActionModal(); // un formular deschis ar lucra pe obiectele de dinainte de anulare
        UNDO_KEYS.forEach(k => { state[k] = snap[k]; });
        sim = simSnap;
        afterUndo?.();
        refresh();
        showToast("↩ Am pus totul la loc.");
    };
    pendingUndo?.toast?.leave();
    pendingUndo = token;
    token.toast = showToast(message, { action: "Anulează", onAction: token.run, duration: UNDO_MS });
    token.toast?.addEventListener("toast-gone", () => { if (pendingUndo === token) pendingUndo = null; });
}

/* ==================== „?”: toate tastele scurte, pe o foaie ==================== */
const SHORTCUTS = [
    ["Oriunde", [["N", "Notă nouă"], ["T", "Test nou"], ["H", "Temă nouă"], ["Ctrl K sau /", "Caută"], ["Ctrl Z", "Anulează ultima schimbare"], ["Esc", "Închide fereastra"], ["?", "Tastele scurte"]]],
    ["Calendar", [["D · X · W · M · A", "Zi · 3 zile · Săptămână · Lună · Program"], ["J / K sau ← / →", "Înapoi / înainte"], ["T", "Azi"], ["C", "Eveniment nou"], ["E", "Editează evenimentul deschis"], ["Delete", "Șterge evenimentul deschis"]]],
    ["Pe telefon", [["Glisezi un mesaj", "Îl închizi"], ["Glisezi o notificare", "O ascunzi (cu Anulează)"], ["Glisezi un eveniment trecut", "Dreapta: făcut · stânga: notă"], ["Glisezi o materie spre stânga", "Notă nouă la ea"], ["Glisezi calendarul", "Ziua / săptămâna / luna următoare"], ["Tragi o foaie în jos", "O închizi"]]]
];
function openShortcuts() {
    openModal({
        title: "Taste scurte și gesturi",
        layout: "dialog",
        confirmText: "Gata",
        cancelText: "",
        guestOk: true,
        body: SHORTCUTS.map(([group, rows]) => `
            <h3 class="sc-group">${escapeHTML(group)}</h3>
            <dl class="sc-list">${rows.map(([key, what]) => {
                // gesturile sunt text; tastele, căsuțe
                const keys = /[a-zăâîșț]{3,}/.test(key) && !/^(Delete|Ctrl|Esc)/.test(key) && !/sau/.test(key) ? `<span class="sc-gesture">${escapeHTML(key)}</span>`
                    : key.split(" ").map(p => /^(sau|·|\/)$/.test(p) ? `<span>${escapeHTML(p)}</span>` : `<kbd>${escapeHTML(p)}</kbd>`).join(" ");
                return `<div class="sc-row"><dt>${keys}</dt><dd>${escapeHTML(what)}</dd></div>`;
            }).join("")}</dl>`).join(""),
        onConfirm: () => closeActionModal()
    });
}
