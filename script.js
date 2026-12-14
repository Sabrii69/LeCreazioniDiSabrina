import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDdkrKwdjTan8NSJBMl1BQ2tivpEkVddp0",
  authDomain: "le-creazioni-di-sabrina.firebaseapp.com",
  projectId: "le-creazioni-di-sabrina",
  storageBucket: "le-creazioni-di-sabrina.firebasestorage.app",
  messagingSenderId: "891959771401",
  appId: "1:891959771401:web:e8e9026fd4e29d4e9253d8"
};
  // Percorsi delle immagini nella cartella "images" del repository.
  // Se i nomi dei tuoi file sono diversi, cambiali qui.
  logo: "images/LeCreazionidiSabrina.png",
  watermark: "images/filigrana.png",
  background: "images/filigrana.png",   // disegno di gomitolo e ferri (facoltativo)
  maxSize: 1200,                      // lato lungo delle foto, in pixel
  thumbSize: 420                      // lato lungo delle anteprime
};

const DEFAULT_SITE = {
  title: "Le Creazioni di Sabrina",
  tagline: "Lavori all'uncinetto fatti a mano, un punto alla volta.",
  intro: "Benvenuti nella mia vetrina. Qui trovate le cose che creo con filo e uncinetto: scegliete una collezione e guardate i lavori da vicino.\n— Sabrina",
  footer: "Sito dimostrativo: i lavori non sono in vendita."
};

/* ---------- Utilità ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
));

let toastTimer;
function toast(msg, isError = false) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.toggle("error", isError);
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3800);
}

/* ---------- Firebase ---------- */
let auth = null, db = null, ready = false;
try {
  if (CONFIG.firebaseConfig.apiKey.startsWith("INSERISCI")) throw new Error("Firebase non configurato");
  const app = initializeApp(CONFIG.firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  ready = true;
} catch (e) {
  console.warn(e.message);
}

/* ---------- Stato ---------- */
const state = {
  site: { ...DEFAULT_SITE },
  sections: [],
  photos: [],
  current: null,   // id della sezione aperta (null = home)
  user: null,
  view: "gallery"
};
const imgCache = new Map();

/* ---------- Sezioni: funzioni di supporto ---------- */
const kids = (parentId) => state.sections.filter((s) => (s.parentId || null) === parentId);
const findSection = (id) => state.sections.find((s) => s.id === id);

function descendantIds(id) {
  const out = [id];
  kids(id).forEach((k) => out.push(...descendantIds(k.id)));
  return out;
}
function photosIn(id) {
  const ids = new Set(descendantIds(id));
  return state.photos.filter((p) => ids.has(p.sectionId));
}
function flatTree(parent = null, depth = 0, acc = []) {
  kids(parent).forEach((s) => { acc.push({ ...s, depth }); flatTree(s.id, depth + 1, acc); });
  return acc;
}
function sectionOptions({ selected = "", rootLabel = "Nessuna sezione", exclude = [] } = {}) {
  const opts = [`<option value="">${esc(rootLabel)}</option>`];
  flatTree().forEach((s) => {
    if (exclude.includes(s.id)) return;
    const pad = "\u2003".repeat(s.depth);
    opts.push(`<option value="${s.id}" ${s.id === selected ? "selected" : ""}>${pad}${esc(s.name)}</option>`);
  });
  return opts.join("");
}

/* ---------- Caricamento dati ---------- */
async function loadAll() {
  if (ready) {
    try {
      const [siteSnap, secSnap, phSnap] = await Promise.all([
        getDoc(doc(db, "settings", "site")),
        getDocs(collection(db, "sections")),
        getDocs(collection(db, "photos"))
      ]);
      if (siteSnap.exists()) state.site = { ...DEFAULT_SITE, ...siteSnap.data() };
      state.sections = secSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      state.photos = phSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.created ?? 0) - (a.created ?? 0));
    } catch (e) {
      console.error(e);
      toast("Non riesco a caricare i dati. Controlla la configurazione e le regole di Firestore.", true);
    }
  }
  render();
}

/* ---------- Vista pubblica ---------- */
function renderGallery() {
  const s = state.site;
  document.title = s.title;
  $("#brandName").textContent = s.title;
  $("#heroTitle").textContent = s.title;
  $("#heroTagline").textContent = s.tagline;
  $("#heroIntro").textContent = s.intro;
  $("#footerText").textContent = s.footer;

  let cur = state.current ? findSection(state.current) : null;
  if (state.current && !cur) { state.current = null; cur = null; }

  // Percorso
  const crumb = $("#breadcrumb");
  if (cur) {
    const path = [];
    let node = cur;
    while (node) { path.unshift(node); node = findSection(node.parentId); }
    const parts = [`<button type="button" data-sec="">Tutte le collezioni</button>`];
    path.forEach((p, i) => {
      parts.push(`<span class="sep" aria-hidden="true">/</span>`);
      parts.push(i === path.length - 1
        ? `<span class="here">${esc(p.name)}</span>`
        : `<button type="button" data-sec="${p.id}">${esc(p.name)}</button>`);
    });
    crumb.innerHTML = parts.join("");
    crumb.hidden = false;
  } else {
    crumb.innerHTML = "";
    crumb.hidden = true;
  }
  $("#sectionDesc").textContent = cur?.description || "";

  // Tessere delle sezioni
  const subs = kids(cur ? cur.id : null);
  $("#tiles").innerHTML = subs.map((sec) => {
    const all = photosIn(sec.id);
    const cover = all[0];
    const n = all.length;
    return `<button type="button" class="tile ${cover ? "" : "no-cover"}" data-sec="${sec.id}">
      ${cover ? `<img src="${cover.thumb}" alt="" loading="lazy">` : ""}
      <span class="tile-label"><strong>${esc(sec.name)}</strong><span>${n} ${n === 1 ? "lavoro" : "lavori"}</span></span>
    </button>`;
  }).join("");

  // Foto
  const list = cur
    ? state.photos.filter((p) => p.sectionId === cur.id)
    : state.photos.filter((p) => !p.sectionId || !findSection(p.sectionId));
  $("#photoGrid").innerHTML = list.map((p, i) => `
    <button type="button" class="photo" data-i="${i}">
      <img src="${p.thumb}" alt="${esc(p.title)}" loading="lazy">
      ${p.title ? `<span>${esc(p.title)}</span>` : ""}
    </button>`).join("");
  state.visiblePhotos = list;

  // Messaggio vuoto
  const empty = $("#emptyMsg");
  if (!subs.length && !list.length) {
    empty.textContent = !ready
      ? "Il sito non è ancora collegato a Firebase: compila firebaseConfig in script.js."
      : "Qui non c'è ancora nulla.";
    empty.hidden = false;
  } else {
    empty.hidden = true;
  }
}

$("#tiles").addEventListener("click", (e) => {
  const b = e.target.closest("[data-sec]");
  if (b) { state.current = b.dataset.sec; renderGallery(); window.scrollTo({ top: 0, behavior: "smooth" }); }
});
$("#breadcrumb").addEventListener("click", (e) => {
  const b = e.target.closest("[data-sec]");
  if (b) { state.current = b.dataset.sec || null; renderGallery(); }
});
$("#photoGrid").addEventListener("click", (e) => {
  const b = e.target.closest("[data-i]");
  if (b) openLightbox(Number(b.dataset.i));
});

/* ---------- Visualizzatore foto ---------- */
const lb = { index: 0 };
const lbDialog = $("#lightbox");

async function getFull(id) {
  if (imgCache.has(id)) return imgCache.get(id);
  try {
    const snap = await getDoc(doc(db, "images", id));
    const data = snap.exists() ? snap.data().data : null;
    if (data) imgCache.set(id, data);
    return data;
  } catch (e) { console.error(e); return null; }
}
async function showLightbox(i) {
  const list = state.visiblePhotos || [];
  if (!list.length) return;
  lb.index = (i + list.length) % list.length;
  const p = list[lb.index];
  const idx = lb.index;
  $("#lbTitle").textContent = p.title || "";
  $("#lbDesc").textContent = p.description || "";
  $("#lbImg").alt = p.title || "";
  $("#lbImg").src = imgCache.get(p.id) || p.thumb;
  if (!lbDialog.open) lbDialog.showModal();
  if (!imgCache.has(p.id)) {
    const full = await getFull(p.id);
    if (full && lb.index === idx) $("#lbImg").src = full;
  }
}
const openLightbox = (i) => showLightbox(i);
$("#lbPrev").addEventListener("click", () => showLightbox(lb.index - 1));
$("#lbNext").addEventListener("click", () => showLightbox(lb.index + 1));
$("#lbClose").addEventListener("click", () => lbDialog.close());
lbDialog.addEventListener("click", (e) => { if (e.target === lbDialog) lbDialog.close(); });
lbDialog.addEventListener("keydown", (e) => {
  if (e.key === "ArrowLeft") showLightbox(lb.index - 1);
  if (e.key === "ArrowRight") showLightbox(lb.index + 1);
});

/* ---------- Navigazione tra le viste ---------- */
function show(view) {
  state.view = view;
  $("#viewGallery").hidden = view !== "gallery";
  $("#viewLogin").hidden = view !== "login";
  $("#viewAdmin").hidden = view !== "admin";
  window.scrollTo({ top: 0 });
  render();
  if (view === "login") $("#loginEmail").focus();
}
function render() {
  if (state.view === "gallery") renderGallery();
  if (state.view === "admin") renderAdmin();
}

$("#lockBtn").addEventListener("click", () => show(state.user ? "admin" : "login"));
$("#brandLink").addEventListener("click", (e) => { e.preventDefault(); state.current = null; show("gallery"); });
document.addEventListener("click", (e) => {
  const go = e.target.closest("[data-go]");
  if (go) show(go.dataset.go);
  const close = e.target.closest("[data-close]");
  if (close) $("#" + close.dataset.close).close();
});

/* ---------- Login ---------- */
$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = $("#loginError");
  err.hidden = true;
  if (!ready) {
    err.textContent = "Firebase non è ancora configurato: compila firebaseConfig in script.js.";
    err.hidden = false;
    return;
  }
  try {
    await signInWithEmailAndPassword(auth, $("#loginEmail").value.trim(), $("#loginPass").value);
    $("#loginPass").value = "";
    show("admin");
  } catch (e2) {
    console.error(e2);
    err.textContent = "Email o password non corretti.";
    err.hidden = false;
  }
});
$("#logoutBtn").addEventListener("click", async () => {
  if (ready) await signOut(auth);
  show("gallery");
});
if (ready) {
  onAuthStateChanged(auth, (user) => {
    state.user = user;
    $("#lockBtn").classList.toggle("open", !!user);
    $("#lockBtn").setAttribute("aria-label", user ? "Area di gestione" : "Area riservata");
    if (!user && state.view === "admin") show("gallery");
  });
}

/* ---------- Area amministratore ---------- */
$$(".tab").forEach((t) => t.addEventListener("click", () => {
  $$(".tab").forEach((x) => x.classList.toggle("active", x === t));
  $("#tabPhotos").hidden = t.dataset.tab !== "photos";
  $("#tabSections").hidden = t.dataset.tab !== "sections";
  $("#tabTexts").hidden = t.dataset.tab !== "texts";
}));

function renderAdmin() {
  if (!state.user) return;

  // Selettori
  const upSel = $("#uploadSection");
  const upVal = upSel.value;
  upSel.innerHTML = sectionOptions({ selected: upVal });

  const fSel = $("#filterSection");
  const fVal = fSel.value || "all";
  fSel.innerHTML = `<option value="all">Tutte le foto</option><option value="none">Senza sezione</option>` +
    flatTree().map((s) => `<option value="${s.id}">${"\u2003".repeat(s.depth)}${esc(s.name)}</option>`).join("");
  fSel.value = [...fSel.options].some((o) => o.value === fVal) ? fVal : "all";

  $("#secParent").innerHTML = sectionOptions({ selected: $("#secParent").value, rootLabel: "Livello principale" });

  // Foto
  let list = state.photos;
  if (fSel.value === "none") list = list.filter((p) => !p.sectionId || !findSection(p.sectionId));
  else if (fSel.value !== "all") list = list.filter((p) => p.sectionId === fSel.value);
  $("#photoCount").textContent = `${list.length} ${list.length === 1 ? "foto" : "foto"} (totale ${state.photos.length})`;
  $("#adminPhotos").innerHTML = list.length ? list.map((p) => {
    const sec = findSection(p.sectionId);
    return `<article class="admin-card">
      <img src="${p.thumb}" alt="${esc(p.title)}" loading="lazy">
      <div class="info"><strong>${esc(p.title || "Senza titolo")}</strong><span>${esc(sec ? sec.name : "Senza sezione")}</span></div>
      <div class="actions">
        <button type="button" class="btn ghost small" data-act="edit-photo" data-id="${p.id}">Modifica</button>
        <button type="button" class="btn danger small" data-act="del-photo" data-id="${p.id}">Elimina</button>
      </div>
    </article>`;
  }).join("") : `<p class="muted">Nessuna foto qui. Aggiungine una dal pannello in alto.</p>`;

  // Sezioni
  const flat = flatTree();
  $("#seedBtn").hidden = flat.length > 0;
  $("#adminSections").innerHTML = flat.length ? flat.map((s) => {
    const n = state.photos.filter((p) => p.sectionId === s.id).length;
    return `<div class="sec-row ${s.depth ? "child" : ""}" style="margin-left:${s.depth ? s.depth * 1.6 : 0}rem">
      <div class="name">${esc(s.name)}<small>${n} ${n === 1 ? "foto" : "foto"}${s.description ? " · " + esc(s.description) : ""}</small></div>
      <div class="actions">
        <button type="button" class="btn ghost small" data-act="up" data-id="${s.id}" aria-label="Sposta su">&uarr;</button>
        <button type="button" class="btn ghost small" data-act="down" data-id="${s.id}" aria-label="Sposta giù">&darr;</button>
        <button type="button" class="btn ghost small" data-act="edit-sec" data-id="${s.id}">Modifica</button>
        <button type="button" class="btn danger small" data-act="del-sec" data-id="${s.id}">Elimina</button>
      </div>
    </div>`;
  }).join("") : `<p class="muted">Non ci sono ancora sezioni. Creane una qui sopra.</p>`;

  // Testi
  fillTexts();
}

function fillTexts() {
  const s = state.site;
  if (document.activeElement && $("#textsForm").contains(document.activeElement)) return;
  $("#txtTitle").value = s.title;
  $("#txtTagline").value = s.tagline;
  $("#txtIntro").value = s.intro;
  $("#txtFooter").value = s.footer;
}

$("#filterSection").addEventListener("change", renderAdmin);

/* ---------- Immagini: ridimensiona + filigrana ---------- */
function loadImg(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}
function scaleToCanvas(source, max) {
  const r = Math.min(1, max / Math.max(source.width, source.height));
  const c = document.createElement("canvas");
  c.width = Math.round(source.width * r);
  c.height = Math.round(source.height * r);
  c.getContext("2d").drawImage(source, 0, 0, c.width, c.height);
  return c;
}
async function processFile(file) {
  const url = URL.createObjectURL(file);
  let img;
  try { img = await loadImg(url); } finally { URL.revokeObjectURL(url); }
  const big = scaleToCanvas(img, CONFIG.maxSize);

  try {
    const wm = await loadImg(CONFIG.watermark);
    const ctx = big.getContext("2d");
    const w = big.width * 0.28;
    const h = wm.height * (w / wm.width);
    const margin = big.width * 0.03;
    ctx.globalAlpha = 0.6;
    ctx.drawImage(wm, big.width - w - margin, big.height - h - margin, w, h);
    ctx.globalAlpha = 1;
  } catch (e) {
    console.warn("Filigrana non trovata:", CONFIG.watermark);
  }

  let full = big.toDataURL("image/jpeg", 0.8);
  if (full.length > 900000) full = big.toDataURL("image/jpeg", 0.6);   // limite di Firestore: 1 MB per documento
  const thumb = scaleToCanvas(big, CONFIG.thumbSize).toDataURL("image/jpeg", 0.75);
  return { full, thumb };
}
function titleFromName(name) {
  const t = name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  return !t || /^(image|img|photo|foto)\s*\d*$/i.test(t) ? "Nuova foto" : t;
}

async function handleFiles(fileList) {
  if (!state.user || !ready) return;
  const files = [...fileList];
  if (!files.length) return;
  const sectionId = $("#uploadSection").value || null;
  const base = $("#uploadTitle").value.trim();
  const status = $("#uploadStatus");
  let ok = 0;

  for (let i = 0; i < files.length; i++) {
    status.textContent = `Carico la foto ${i + 1} di ${files.length}…`;
    try {
      const { full, thumb } = await processFile(files[i]);
      const title = base ? (files.length > 1 ? `${base} ${i + 1}` : base) : titleFromName(files[i].name);
      const created = Date.now();
      const ref = await addDoc(collection(db, "photos"), { title, description: "", sectionId, thumb, created });
      await setDoc(doc(db, "images", ref.id), { data: full });
      imgCache.set(ref.id, full);
      state.photos.unshift({ id: ref.id, title, description: "", sectionId, thumb, created });
      ok++;
    } catch (e) {
      console.error(e);
      toast(`Non sono riuscita a caricare "${files[i].name}".`, true);
    }
  }
  status.textContent = ok ? `Fatto: ${ok} ${ok === 1 ? "foto aggiunta" : "foto aggiunte"}.` : "";
  $("#uploadTitle").value = "";
  renderAdmin();
}
$("#fileGallery").addEventListener("change", (e) => { handleFiles(e.target.files).then(() => { e.target.value = ""; }); });
$("#fileCamera").addEventListener("change", (e) => { handleFiles(e.target.files).then(() => { e.target.value = ""; }); });

/* ---------- Foto: modifica ed eliminazione ---------- */
let editingPhoto = null;
$("#adminPhotos").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const p = state.photos.find((x) => x.id === b.dataset.id);
  if (!p) return;

  if (b.dataset.act === "edit-photo") {
    editingPhoto = p;
    $("#peThumb").src = p.thumb;
    $("#peTitle").value = p.title || "";
    $("#peDesc").value = p.description || "";
    $("#peSection").innerHTML = sectionOptions({ selected: p.sectionId || "" });
    $("#photoDialog").showModal();
  }
  if (b.dataset.act === "del-photo") {
    if (!confirm(`Eliminare la foto "${p.title || "senza titolo"}"? L'operazione non si può annullare.`)) return;
    try {
      await deleteDoc(doc(db, "photos", p.id));
      await deleteDoc(doc(db, "images", p.id));
      state.photos = state.photos.filter((x) => x.id !== p.id);
      imgCache.delete(p.id);
      toast("Foto eliminata.");
      renderAdmin();
    } catch (err) { console.error(err); toast("Eliminazione non riuscita.", true); }
  }
});
$("#photoEditForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!editingPhoto) return;
  const data = {
    title: $("#peTitle").value.trim(),
    description: $("#peDesc").value.trim(),
    sectionId: $("#peSection").value || null
  };
  try {
    await updateDoc(doc(db, "photos", editingPhoto.id), data);
    Object.assign(editingPhoto, data);
    $("#photoDialog").close();
    toast("Modifiche salvate.");
    renderAdmin();
  } catch (err) { console.error(err); toast("Salvataggio non riuscito.", true); }
});

/* ---------- Sezioni: aggiunta, modifica, ordine, eliminazione ---------- */
async function addSection(name, parentId, description = "") {
  const sibs = kids(parentId || null);
  const order = Math.max(-1, ...sibs.map((s) => s.order ?? 0)) + 1;
  const data = { name, parentId: parentId || null, description, order };
  const ref = await addDoc(collection(db, "sections"), data);
  state.sections.push({ id: ref.id, ...data });
  return ref.id;
}

$("#sectionForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("#secName").value.trim();
  if (!name) return;
  try {
    await addSection(name, $("#secParent").value, $("#secDesc").value.trim());
    $("#secName").value = "";
    $("#secDesc").value = "";
    toast("Sezione aggiunta.");
    renderAdmin();
  } catch (err) { console.error(err); toast("Non sono riuscita ad aggiungere la sezione.", true); }
});

$("#seedBtn").addEventListener("click", async () => {
  try {
    await addSection("Collezione primavera/estate", null);
    await addSection("Collezione autunno/inverno", null);
    toast("Collezioni create.");
    renderAdmin();
  } catch (err) { console.error(err); toast("Operazione non riuscita.", true); }
});

let editingSection = null;
$("#adminSections").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const s = findSection(b.dataset.id);
  if (!s) return;

  if (b.dataset.act === "edit-sec") {
    editingSection = s;
    $("#seName").value = s.name;
    $("#seDesc").value = s.description || "";
    $("#seParent").innerHTML = sectionOptions({
      selected: s.parentId || "", rootLabel: "Livello principale", exclude: descendantIds(s.id)
    });
    $("#sectionDialog").showModal();
  }
  if (b.dataset.act === "up" || b.dataset.act === "down") {
    const sibs = kids(s.parentId || null);
    const i = sibs.findIndex((x) => x.id === s.id);
    const j = i + (b.dataset.act === "up" ? -1 : 1);
    if (j < 0 || j >= sibs.length) return;
    [sibs[i], sibs[j]] = [sibs[j], sibs[i]];
    try {
      await Promise.all(sibs.map((x, k) => {
        if (x.order === k) return null;
        x.order = k;
        return updateDoc(doc(db, "sections", x.id), { order: k });
      }));
      state.sections.sort((a, b2) => (a.order ?? 0) - (b2.order ?? 0));
      renderAdmin();
    } catch (err) { console.error(err); toast("Non sono riuscita a spostare la sezione.", true); }
  }
  if (b.dataset.act === "del-sec") {
    if (kids(s.id).length) { toast("Prima elimina o sposta le sottosezioni.", true); return; }
    const n = state.photos.filter((p) => p.sectionId === s.id).length;
    const extra = n ? ` Le ${n} foto al suo interno resteranno nel sito, senza sezione.` : "";
    if (!confirm(`Eliminare la sezione "${s.name}"?${extra}`)) return;
    try {
      await Promise.all(state.photos.filter((p) => p.sectionId === s.id).map((p) => {
        p.sectionId = null;
        return updateDoc(doc(db, "photos", p.id), { sectionId: null });
      }));
      await deleteDoc(doc(db, "sections", s.id));
      state.sections = state.sections.filter((x) => x.id !== s.id);
      toast("Sezione eliminata.");
      renderAdmin();
    } catch (err) { console.error(err); toast("Eliminazione non riuscita.", true); }
  }
});

$("#sectionEditForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!editingSection) return;
  const data = {
    name: $("#seName").value.trim(),
    description: $("#seDesc").value.trim(),
    parentId: $("#seParent").value || null
  };
  if (!data.name) return;
  try {
    await updateDoc(doc(db, "sections", editingSection.id), data);
    Object.assign(editingSection, data);
    $("#sectionDialog").close();
    toast("Modifiche salvate.");
    renderAdmin();
  } catch (err) { console.error(err); toast("Salvataggio non riuscito.", true); }
});

/* ---------- Testi del sito ---------- */
$("#textsForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const data = {
    title: $("#txtTitle").value.trim() || DEFAULT_SITE.title,
    tagline: $("#txtTagline").value.trim(),
    intro: $("#txtIntro").value.trim(),
    footer: $("#txtFooter").value.trim()
  };
  try {
    await setDoc(doc(db, "settings", "site"), data);
    state.site = { ...DEFAULT_SITE, ...data };
    toast("Testi salvati.");
  } catch (err) { console.error(err); toast("Salvataggio non riuscito.", true); }
});

/* ---------- Avvio ---------- */
(function initImages() {
  const logo = $("#logoImg");
  logo.src = CONFIG.logo;
  logo.addEventListener("error", () => logo.classList.add("broken"));
  loadImg(CONFIG.background)
    .then(() => document.body.style.setProperty("--sfondo", `url("${CONFIG.background}")`))
    .catch(() => {});
})();

loadAll();
