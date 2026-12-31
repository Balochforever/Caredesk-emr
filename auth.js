(() => {
  "use strict";
  const url = window.CAREDESK_SUPABASE_URL;
  const key = window.CAREDESK_SUPABASE_PUBLISHABLE_KEY;
  const app = document.querySelector(".app-shell");
  const login = document.getElementById("authScreen");
  const form = document.getElementById("loginForm");
  const message = document.getElementById("authMessage");
  const button = document.getElementById("loginButton");
  const signOut = document.getElementById("signOutButton");
  const status = document.getElementById("authStatus");
  const nameLabel = document.getElementById("authUserName");
  const configured = url && key && !url.includes("PASTE_") && !key.includes("PASTE_");
  function showMessage(text, error = false) {
    message.textContent = text;
    message.classList.toggle("error", error);
  }
  function showLogin(text) {
    app.classList.add("hidden");
    login.classList.remove("hidden");
    if (text) showMessage(text, true);
  }
  function showApp(profile) {
    login.classList.add("hidden");
    app.classList.remove("hidden");
    nameLabel.textContent = profile.full_name || profile.email || "Staff";
    status.textContent = profile.role.toUpperCase();
  }
  if (!configured || !window.supabase?.createClient) {
    showLogin("Supabase configuration is missing. Add your Project URL and publishable key to supabase-config.js.");
    form.querySelectorAll("input,button").forEach(el => el.disabled = true);
    return;
  }
  const client = window.supabase.createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  async function checkAccess() {
    const { data: { session }, error } = await client.auth.getSession();
    if (error || !session) return showLogin();
    const { data: staff, error: staffError } = await client
      .from("staff_users")
      .select("id,full_name,email,role,is_active")
      .eq("auth_user_id", session.user.id)
      .maybeSingle();
    if (staffError || !staff || !staff.is_active || staff.role !== "admin") {
      await client.auth.signOut();
      return showLogin("Only an active administrator account can access CareDesk.");
    }
    window.CareDeskAuth.profile = staff;
    showApp(staff);
    window.dispatchEvent(new Event("caredesk:ready"));
  }
  form.addEventListener("submit", async event => {
    event.preventDefault();
    button.disabled = true;
    showMessage("Signing in…");
    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error || !data.user) {
      showMessage("Sign-in failed. Check your email and password.", true);
      button.disabled = false;
      return;
    }
    await checkAccess();
    button.disabled = false;
  });
  signOut.addEventListener("click", async () => {
    await client.auth.signOut();
    showLogin("You have signed out.");
  });
  client.auth.onAuthStateChange((_event, session) => {
    if (!session) showLogin();
  });
  checkAccess();
  window.CareDeskAuth = window.CareDeskAuth || {};
  window.CareDeskAuth.client = client;
})();