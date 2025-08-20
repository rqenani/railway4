
let TOKEN = null;
let ME = null;
let CURRENT_PEER = null;
const qs = (s)=>document.querySelector(s);
const qsa = (s)=>Array.from(document.querySelectorAll(s));
const auth = qs("#auth");
const app  = qs("#app");
const statusEl = qs("#status");
const usersList = qs("#usersList");
const searchUsers = qs("#searchUsers");
const meName = qs("#meName");
const messagesEl = qs("#messages");
const msgInput = qs("#msgInput");

function setStatus(t){ if(statusEl) statusEl.textContent = t; }
function showAuth(){ if(auth) auth.style.display="block"; if(app) app.style.display="none"; }
function showApp(){ if(auth) auth.style.display="none"; if(app) app.style.display="flex"; }

// Utilities
async function fetchJSON(url, opts = {}){
  const headers = opts.headers ? {...opts.headers} : {};
  if (TOKEN) headers["Authorization"] = "Bearer " + TOKEN;
  if (opts.body && !(opts.body instanceof FormData)) headers["Content-Type"]="application/json";
  const res = await fetch(url, {...opts, headers});
  if (!res.ok){
    let msg = await res.text();
    try { const j = JSON.parse(msg); msg = j.detail || j.message || msg; } catch {}
    throw new Error(msg || (res.status + " " + res.statusText));
  }
  const ct = res.headers.get("content-type") || "";
  if (!ct.includes("application/json")) return {};
  return await res.json();
}

function saveToken(t){
  TOKEN = t;
  try { localStorage.setItem("qenani_token", t || ""); } catch {}
}
function loadToken(){
  try { const t = localStorage.getItem("qenani_token"); if (t) TOKEN = t; } catch {}
}

// ---- Auth flows ----
async function loginFlow(u, p){
  try {
    const r = await fetchJSON("/api/login", { method:"POST", body: JSON.stringify({ username:u, password:p }) });
    saveToken(r.token); ME = r.username || u;
    await afterLogin();
  } catch(e1){
    try {
      const r2 = await fetchJSON("/api/signin", { method:"POST", body: JSON.stringify({ username:u, password:p }) });
      saveToken(r2.token); ME = r2.username || u;
      await afterLogin();
    } catch(e2){
      qs("#authMsg").textContent = "Login dështoi: " + (e2.message || e2);
    }
  }
}
async function signupFlow(u, p){
  try {
    const r = await fetchJSON("/api/signup", { method:"POST", body: JSON.stringify({ username:u, password:p, display_name:u }) });
    saveToken(r.token); ME = r.username || u;
    await afterLogin();
  } catch(e1){
    try {
      const r2 = await fetchJSON("/api/register", { method:"POST", body: JSON.stringify({ username:u, password:p, display_name:u }) });
      saveToken(r2.token); ME = r2.username || u;
      await afterLogin();
    } catch(e2){
      qs("#authMsg").textContent = "Signup dështoi: " + (e2.message || e2);
    }
  }
}
async function afterLogin(){
  setStatus("Identifikuar si " + (ME || "—"));
  showApp();
  meName.textContent = ME || "—";
  await bootstrapData();
}

// Bootstrap data: who am I, users list
async function bootstrapData(){
  try {
    // Verify token
    try{
      const me = await fetchJSON("/api/me");
      ME = me.username || ME;
      meName.textContent = ME || "—";
    }catch(_){ /* optional */ }

    // Load users list (try common endpoints as fallback)
    let users = [];
    const userEndpoints = ["/api/users", "/api/list-users", "/users"];
    for (const ep of userEndpoints){
      try { const r = await fetchJSON(ep); if (Array.isArray(r)) { users = r; break; } if (Array.isArray(r.users)) { users = r.users; break; } } catch {}
    }
    renderUsers(users);
    setStatus("Gati • " + (users.length || 0) + " përdorues");
  } catch(err){
    setStatus("Gabim gjatë nisjes: " + (err.message || err));
  }
}

function avatarLetters(name){
  const n = (name||"").trim();
  const parts = n.split(/\s+/);
  let letters = parts[0]?.[0] || "?";
  if (parts.length>1) letters += parts[1][0];
  return letters.toUpperCase();
}

function renderUsers(users){
  usersList.innerHTML = "";
  users.forEach(u => {
    const li = document.createElement("li");
    li.dataset.uid = u.id || u.username || u.name || u.email || String(Math.random());
    li.dataset.uname = u.username || u.name || u.email || "—";
    li.innerHTML = `
      <div class="user-avatar">${avatarLetters(li.dataset.uname)}</div>
      <div style="display:flex;flex-direction:column">
        <div style="font-weight:600">${li.dataset.uname}</div>
        <div style="font-size:12px;color:var(--muted)">${u.display_name || u.email || ""}</div>
      </div>
    `;
    li.onclick = ()=> selectPeer(li.dataset.uid, li.dataset.uname);
    usersList.appendChild(li);
  });
}

// Selecting peer and loading messages
async function selectPeer(uid, uname){
  CURRENT_PEER = {id: uid, name: uname};
  qsa(".users li").forEach(li => li.classList.toggle("active", li.dataset.uid===uid));
  qs("#chatHeader").textContent = uname;
  messagesEl.innerHTML = "";
  await loadMessages();
}

async function loadMessages(){
  if (!CURRENT_PEER) return;
  // Try common message endpoints
  const urls = [
    `/api/messages?peer=${encodeURIComponent(CURRENT_PEER.id)}`,
    `/api/chat?peer=${encodeURIComponent(CURRENT_PEER.id)}`,
    `/messages?peer=${encodeURIComponent(CURRENT_PEER.id)}`,
  ];
  let msgs = [];
  for (const url of urls){
    try{
      const r = await fetchJSON(url);
      if (Array.isArray(r)) { msgs = r; break; }
      if (Array.isArray(r.messages)) { msgs = r.messages; break; }
    }catch{}
  }
  renderMessages(msgs);
}

function renderMessages(msgs){
  messagesEl.innerHTML = "";
  msgs.forEach(m => {
    const mine = (m.from === ME) || (m.sender === ME) || m.mine === true;
    const bubble = document.createElement("div");
    bubble.className = "bubble" + (mine ? " me" : "");
    const text = m.text || m.body || m.message || JSON.stringify(m);
    const time = m.time || m.timestamp || "";
    bubble.innerHTML = `<div>${escapeHtml(text)}</div><div class="meta">${mine?"Ju":"Ata"} • ${time}</div>`;
    messagesEl.appendChild(bubble);
  });
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function escapeHtml(s){
  return String(s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
}

// Sending a message
async function sendMessage(){
  if (!CURRENT_PEER) return;
  const txt = (msgInput.value || "").trim();
  if (!txt) return;
  const payload = { to: CURRENT_PEER.id, text: txt };
  const urls = ["/api/messages", "/api/chat", "/messages"];
  let ok = false, errLast = null;
  for (const url of urls){
    try{
      await fetchJSON(url, { method:"POST", body: JSON.stringify(payload) });
      ok = true; break;
    }catch(e){ errLast = e; }
  }
  if (!ok){
    setStatus("S'munda të dërgoj: " + (errLast?.message || errLast));
    return;
  }
  // optimistic append
  messagesEl.appendChild(htmlBubble(txt, true));
  messagesEl.scrollTop = messagesEl.scrollHeight;
  msgInput.value = "";
}

function htmlBubble(text, mine){
  const div = document.createElement("div");
  div.className = "bubble" + (mine ? " me" : "");
  const now = new Date(); 
  const t = now.toLocaleTimeString([], {hour:"2-digit", minute:"2-digit"});
  div.innerHTML = `<div>${escapeHtml(text)}</div><div class="meta">${mine?"Ju":"Ata"} • ${t}</div>`;
  return div;
}

// Search users
if (searchUsers){
  searchUsers.addEventListener("input", () => {
    const q = (searchUsers.value || "").toLowerCase();
    qsa("#usersList li").forEach(li => {
      li.style.display = li.dataset.uname.toLowerCase().includes(q) ? "" : "none";
    });
  });
}

// Buttons
const loginBtn  = qs("#loginBtn");
const signupBtn = qs("#signupBtn");
if (loginBtn) loginBtn.onclick = () => {
  const u = (qs("#username")?.value || "").trim();
  const p = (qs("#password")?.value || "").trim();
  if (!u || !p){ qs("#authMsg").textContent = "Shkruaj username dhe fjalëkalim."; return; }
  loginFlow(u,p);
};
if (signupBtn) signupBtn.onclick = () => {
  const u = (qs("#username")?.value || "").trim();
  const p = (qs("#password")?.value || "").trim();
  if (!u || !p){ qs("#authMsg").textContent = "Shkruaj username dhe fjalëkalim."; return; }
  signupFlow(u,p);
};

// Signout
const signoutBtn = qs("#signoutBtn");
if (signoutBtn) signoutBtn.onclick = async () => {
  try{
    await fetchJSON("/api/logout", { method:"POST" });
  }catch{ /* optional */ }
  saveToken(""); ME=null; CURRENT_PEER=null;
  showAuth();
  setStatus("Dole nga llogaria.");
};

// Send message
const sendBtn = qs("#sendBtn");
if (sendBtn) sendBtn.onclick = sendMessage;
msgInput?.addEventListener("keydown", (e)=>{
  if (e.key === "Enter" && !e.shiftKey){ e.preventDefault(); sendMessage(); }
});

// On load
(async function init(){
  loadToken();
  if (TOKEN){
    try{
      const me = await fetchJSON("/api/me");
      ME = me.username || me.name || me.email || null;
      await afterLogin();
    }catch(e){
      // token invalid
      saveToken(""); showAuth();
    }
  } else {
    showAuth();
  }
})();
