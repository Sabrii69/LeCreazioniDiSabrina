
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";

import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";

import {
  getFirestore,
  collection,
  addDoc,
  getDocs,
  doc,
  updateDoc,
  deleteDoc,
  setDoc,
  getDoc,
  serverTimestamp,
  query,
  orderBy
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

// ==========================================
// CONFIGURAZIONE FIREBASE
// ==========================================

const firebaseConfig = {
  apiKey: "INSERISCI_API_KEY",
  authDomain: "INSERISCI_AUTH_DOMAIN",
  projectId: "INSERISCI_PROJECT_ID",
  appId: "INSERISCI_APP_ID"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// ==========================================
// CONFIGURAZIONE APPLICAZIONE
// ==========================================

// URL della Firebase Function che gestirà Google Drive.
// Da inserire quando avremo pubblicato la Function.
const DRIVE_API_URL = "INSERISCI_URL_FIREBASE_FUNCTION";

let currentUser = null;
let isAdmin = false;
let creations = [];
let categories = [];
let siteTexts = {};

// ==========================================
// ELEMENTI HTML
// ==========================================

const $ = (selector) => document.querySelector(selector);

const loginForm = $("#loginForm");
const loginModal = $("#loginModal");
const adminPanel = $("#adminPanel");
const gallery = $("#gallery");

// ==========================================
// AUTENTICAZIONE
// ==========================================

onAuthStateChanged(auth, async (user) => {
  currentUser = user;
  isAdmin = false;

  if (user) {
    try {
      const adminRef = doc(db, "admins", user.uid);
      const adminSnap = await getDoc(adminRef);

      isAdmin = adminSnap.exists() &&
        adminSnap.data().enabled === true;
    } catch (error) {
      console.error("Errore verifica amministratore:", error);
    }
  }

  updateAdminInterface();
  await loadPublicData();
});

async function login(email, password) {
  try {
    await signInWithEmailAndPassword(auth, email, password);
    closeLogin();
    return true;
  } catch (error) {
    console.error(error);
    alert("Accesso non riuscito. Controlla email e password.");
    return false;
  }
}

async function logout() {
  await signOut(auth);
}

function updateAdminInterface() {
  if (adminPanel) {
    adminPanel.hidden = !isAdmin;
  }

  document.querySelectorAll(".admin-only").forEach(element => {
    element.hidden = !isAdmin;
  });
}

// ==========================================
// LOGIN MODAL
// ==========================================

function openLogin() {
  if (loginModal) loginModal.hidden = false;
}

function closeLogin() {
  if (loginModal) loginModal.hidden = true;
}

if (loginForm) {
  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const email = $("#loginEmail")?.value;
    const password = $("#loginPassword")?.value;

    if (email && password) {
      await login(email, password);
    }
  });
}

// ==========================================
// CARICAMENTO DATI PUBBLICI
// ==========================================

async function loadPublicData() {
  try {
    await Promise.all([
      loadCreations(),
      loadCategories(),
      loadTexts()
    ]);

    renderGallery();
    renderCategories();
    renderTexts();

    if (isAdmin) {
      renderAdminCreations();
      renderAdminCategories();
    }
  } catch (error) {
    console.error("Errore caricamento dati:", error);
  }
}

// ==========================================
// CREAZIONI
// ==========================================

async function loadCreations() {
  const snapshot = await getDocs(
    query(collection(db, "creations"), orderBy("createdAt", "desc"))
  );

  creations = snapshot.docs.map(item => ({
    id: item.id,
    ...item.data()
  }));
}

function renderGallery() {
  if (!gallery) return;

  gallery.innerHTML = "";

  creations.forEach(item => {
    const card = document.createElement("article");
    card.className = "creation-card";

    const image = document.createElement("img");
    image.src = item.imageUrl || "";
    image.alt = item.title || "Creazione all'uncinetto";
    image.loading = "lazy";

    const title = document.createElement("h3");
    title.textContent = item.title || "";

    const description = document.createElement("p");
    description.textContent = item.description || "";

    card.append(image, title, description);

    if (isAdmin) {
      const actions = document.createElement("div");
      actions.className = "admin-actions";

      const edit = document.createElement("button");
      edit.textContent = "Modifica";
      edit.addEventListener("click", () => editCreation(item.id));

      const remove = document.createElement("button");
      remove.textContent = "Elimina";
      remove.addEventListener("click", () => removeCreation(item.id));

      actions.append(edit, remove);
      card.append(actions);
    }

    gallery.append(card);
  });
}

async function addCreation(data, imageFile) {
  if (!isAdmin) throw new Error("Non autorizzato.");

  if (!imageFile) throw new Error("Seleziona un'immagine.");

  const image = await uploadImageToDrive(imageFile);

  await addDoc(collection(db, "creations"), {
    title: data.title,
    description: data.description || "",
    categoryId: data.categoryId || "",
    imageId: image.id,
    imageUrl: image.url,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  await loadCreations();
  renderGallery();
}

async function editCreation(id) {
  if (!isAdmin) return;

  const item = creations.find(creation => creation.id === id);
  if (!item) return;

  const title = prompt("Titolo:", item.title);
  if (title === null) return;

  const description = prompt("Descrizione:", item.description || "");
  if (description === null) return;

  await updateDoc(doc(db, "creations", id), {
    title,
    description,
    updatedAt: serverTimestamp()
  });

  await loadCreations();
  renderGallery();
}

async function removeCreation(id) {
  if (!isAdmin) return;

  const item = creations.find(creation => creation.id === id);
  if (!item) return;

  if (!confirm("Vuoi eliminare questa creazione?")) return;

  await deleteDoc(doc(db, "creations", id));

  // Elimina anche l'immagine da Google Drive.
  if (item.imageId) {
    try {
      await deleteImageFromDrive(item.imageId);
    } catch (error) {
      console.error("Errore eliminazione immagine Drive:", error);
      alert("Creazione eliminata, ma non è stato possibile eliminare la foto da Drive.");
    }
  }

  await loadCreations();
  renderGallery();
}

// ==========================================
// GOOGLE DRIVE - UPLOAD
// ==========================================

async function uploadImageToDrive(file) {
  if (!isAdmin) throw new Error("Non autorizzato.");

  const formData = new FormData();
  formData.append("image", file);

  const response = await authenticatedDriveRequest(
    "/upload",
    {
      method: "POST",
      body: formData
    }
  );

  if (!response.ok) {
    throw new Error("Caricamento immagine non riuscito.");
  }

  return await response.json();
}

// ==========================================
// GOOGLE DRIVE - ELIMINAZIONE
// ==========================================

async function deleteImageFromDrive(imageId) {
  if (!isAdmin) throw new Error("Non autorizzato.");

  const response = await authenticatedDriveRequest(
    `/delete/${encodeURIComponent(imageId)}`,
    { method: "DELETE" }
  );

  if (!response.ok) {
    throw new Error("Eliminazione immagine non riuscita.");
  }

  return true;
}

// ==========================================
// RICHIESTE AUTENTICATE A FIREBASE FUNCTIONS
// ==========================================

async function authenticatedDriveRequest(path, options = {}) {
  if (!currentUser || !isAdmin) {
    throw new Error("Accesso amministratore richiesto.");
  }

  if (!DRIVE_API_URL.startsWith("https://")) {
    throw new Error("Configura prima DRIVE_API_URL.");
  }

  const token = await currentUser.getIdToken();

  const headers = new Headers(options.headers || {});
  headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(
    `${DRIVE_API_URL}${path}`,
    {
      ...options,
      headers
    }
  );

  return response;
}

// ==========================================
// CATEGORIE
// ==========================================

async function loadCategories() {
  const snapshot = await getDocs(collection(db, "categories"));

  categories = snapshot.docs.map(item => ({
    id: item.id,
    ...item.data()
  }));
}

function renderCategories() {
  const container = $("#categories");
  if (!container) return;

  container.innerHTML = "";

  categories.forEach(category => {
    const button = document.createElement("button");
    button.textContent = category.name;
    button.addEventListener("click", () => {
      const filtered = creations.filter(
        item => item.categoryId === category.id
      );
      renderFilteredGallery(filtered);
    });

    container.append(button);
  });
}

function renderFilteredGallery(items) {
  if (!gallery) return;

  const original = creations;
  creations = items;
  renderGallery();
  creations = original;
}

async function addCategory(name) {
  if (!isAdmin || !name.trim()) return;

  await addDoc(collection(db, "categories"), {
    name: name.trim(),
    createdAt: serverTimestamp()
  });

  await loadCategories();
  renderCategories();
}

async function renderAdminCategories() {
  const container = $("#adminCategories");
  if (!container) return;

  container.innerHTML = "";

  categories.forEach(category => {
    const row = document.createElement("div");
    row.textContent = category.name;

    const remove = document.createElement("button");
    remove.textContent = "Elimina";

    remove.addEventListener("click", async () => {
      if (!confirm("Eliminare questa categoria?")) return;

      await deleteDoc(doc(db, "categories", category.id));
      await loadCategories();
      renderCategories();
      renderAdminCategories();
    });

    row.append(remove);
    container.append(row);
  });
}

// ==========================================
// TESTI DEL SITO
// ==========================================

async function loadTexts() {
  const snapshot = await getDoc(doc(db, "settings", "siteTexts"));

  siteTexts = snapshot.exists() ? snapshot.data() : {};
}

function renderTexts() {
  Object.entries(siteTexts).forEach(([key, value]) => {
    const element = document.querySelector(`[data-site-text="${key}"]`);
    if (element) element.textContent = value;
  });
}

async function saveTexts(texts) {
  if (!isAdmin) throw new Error("Non autorizzato.");

  await setDoc(
    doc(db, "settings", "siteTexts"),
    texts,
    { merge: true }
  );

  await loadTexts();
  renderTexts();
}

// ==========================================
// INTERFACCIA ADMIN
// ==========================================

function renderAdminCreations() {
  const container = $("#adminCreations");
  if (!container) return;

  container.innerHTML = "";

  creations.forEach(item => {
    const row = document.createElement("div");
    row.textContent = item.title;
    container.append(row);
  });
}

window.FiliDiCuore = {
  openLogin,
  closeLogin,
  logout,
  addCreation,
  editCreation,
  removeCreation,
  addCategory,
  saveTexts,
  loadPublicData
};
