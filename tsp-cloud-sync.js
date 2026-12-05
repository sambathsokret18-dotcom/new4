/* TimeStudyPro Cloud Sync add-on for V260. Uses only Supabase publishable key + authenticated RLS. */
(function () {
  'use strict';
  const SUPABASE_URL = 'https://utenvzaylwuiuqxmmwjj.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_uZ1NvovzyQGlj9ngQMV8Bg_ndzOvFMn';
  const BUCKET = 'timestudypro-files';
  let client = null;
  let currentUser = null;
  const el = (tag, props = {}, html = '') => { const n = document.createElement(tag); Object.assign(n, props); if (html) n.innerHTML = html; return n; };
  function getClient() {
    if (client) return client;
    if (!window.supabase || !window.supabase.createClient) throw new Error('Supabase client មិនទាន់ Load បានទេ។ សូមពិនិត្យ Internet រួច Refresh។');
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    return client;
  }
  window.tspCloudIsSignedIn = () => !!currentUser;
  window.tspCloudUploadFile = async (metadata, file) => {
    const sb = getClient();
    const { data: authData } = await sb.auth.getUser();
    const user = authData && authData.user;
    if (!user) throw new Error('សូម Cloud Login ជាមុនសិន។');
    const safeName = String(file.name || 'excel.xlsx').replace(/[^\w.\-\u00A0-\uFFFF]+/g, '_');
    const path = `${user.id}/${Date.now()}_${safeName}`;
    const upload = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', upsert: false });
    if (upload.error) throw upload.error;
    const row = { user_id: user.id, file_name: file.name, storage_path: path, mime_type: file.type || null, size_bytes: file.size || 0, metadata: { ...metadata, cloudId: undefined, cloudStoragePath: undefined } };
    const inserted = await sb.from('timestudypro_files').insert(row).select('id,storage_path').single();
    if (inserted.error) {
      await sb.storage.from(BUCKET).remove([path]).catch(() => {});
      throw inserted.error;
    }
    return inserted.data;
  };
  // Permanently delete the Cloud record and its Storage object. Supabase RLS remains the authority.
  window.tspCloudDeleteFile = async (item) => {
    if (!item || !item.cloudId) return { skipped: true };
    const sb = getClient();
    const { data: authData, error: authError } = await sb.auth.getUser();
    if (authError) throw authError;
    const user = authData && authData.user;
    if (!user) throw new Error('សូម Cloud Login មុនពេលលុប File ពី Cloud។');
    const found = await sb.from('timestudypro_files')
      .select('id,user_id,storage_path')
      .eq('id', item.cloudId)
      .maybeSingle();
    if (found.error) throw found.error;
    if (!found.data) throw new Error('រកមិនឃើញ Cloud record ឬគណនីនេះគ្មានសិទ្ធិលុបវា។');
    if (found.data.user_id !== user.id) throw new Error('មានតែម្ចាស់ Cloud File ប៉ុណ្ណោះអាចលុប File នេះបាន។');
    const path = found.data.storage_path || item.cloudStoragePath;
    if (path) {
      const removedObject = await sb.storage.from(BUCKET).remove([path]);
      if (removedObject.error) throw removedObject.error;
    }
    const removedRow = await sb.from('timestudypro_files')
      .delete()
      .eq('id', item.cloudId)
      .select('id')
      .maybeSingle();
    if (removedRow.error) throw removedRow.error;
    if (!removedRow.data) throw new Error('Cloud មិនអនុញ្ញាតឱ្យលុប record នេះទេ។ សូមពិនិត្យ Supabase RLS policy។');
    return { deleted: true, id: item.cloudId };
  };
  let syncInProgress = false;
  let lastSuccessfulSyncAt = 0;
  async function syncFromCloud() {
    if (syncInProgress) return 0;
    syncInProgress = true;
    try {
    const sb = getClient();
    const { data: authData, error: authError } = await sb.auth.getUser();
    if (authError) throw authError;
    currentUser = authData.user || null;
    if (!currentUser) throw new Error('សូម Login ទៅ Cloud ជាមុនសិន។');
    const { data, error } = await sb.from('timestudypro_files').select('id,file_name,storage_path,mime_type,size_bytes,created_at,metadata').order('created_at', { ascending: false });
    if (error) throw error;
    const added = typeof window.tspCloudMergeFiles === 'function' ? await window.tspCloudMergeFiles(data || []) : 0;
    lastSuccessfulSyncAt = Date.now();
    status.textContent = `បានភ្ជាប់ Cloud: ${currentUser.email || 'គណនី Cloud'} · ទាញយកទិន្នន័យ ${data.length} · បន្ថែមថ្មី ${added}`;
    status.style.color = '#86efac';
    box.classList.add('tsp-cloud-connected');
    toggle.title = `Cloud connected: ${currentUser.email || ''}`;
    loginButton.textContent = 'Cloud Sync';
    logoutButton.style.display = 'inline-flex';
    return added;
    } finally { syncInProgress = false; }
  }
  // Expose a safe refresh hook so uploads and app visibility can request a cloud refresh without reloading the page.
  window.tspCloudSyncNow = () => syncFromCloud();
  const style = el('style', {}, `#tsp-cloud-box{position:relative;display:inline-flex;align-items:center;z-index:1000;font:13px/1.45 Arial,sans-serif;color:#e5eefb}#tsp-cloud-box button{border:0;border-radius:9px;padding:8px 10px;cursor:pointer;font-weight:700}#tsp-cloud-toggle{display:inline-flex;align-items:center;gap:6px;min-height:34px;background:#153a65;color:#fff;box-shadow:0 2px 7px #0002;font-size:12px;white-space:nowrap}#tsp-cloud-toggle .tsp-cloud-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:#f59e0b}#tsp-cloud-box.tsp-cloud-connected #tsp-cloud-toggle .tsp-cloud-dot{background:#22c55e}#tsp-cloud-panel{position:absolute;display:none;right:0;top:calc(100% + 8px);width:min(340px,calc(100vw - 24px));box-sizing:border-box;padding:14px;background:#0f1f36;border:1px solid #355174;border-radius:14px;box-shadow:0 12px 35px #0006;color:#e5eefb;text-align:left}#tsp-cloud-panel label{display:block;margin:9px 0 4px;color:#cbd5e1}#tsp-cloud-panel input{box-sizing:border-box;width:100%;padding:10px;border:1px solid #49627f;border-radius:8px;background:#f8fafc;color:#111827}#tsp-cloud-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}#tsp-cloud-actions button{background:#2563eb;color:#fff}#tsp-cloud-actions #tsp-cloud-logout{background:#475569}#tsp-cloud-status{font-size:12px;margin-top:10px;overflow-wrap:anywhere;color:#cbd5e1}#tsp-cloud-box .tsp-cloud-small{font-size:11px;color:#94a3b8;margin-top:8px}@media(max-width:600px){#tsp-cloud-toggle{width:34px;min-width:34px;padding:0;justify-content:center;font-size:0;gap:0}#tsp-cloud-toggle .tsp-cloud-label{display:none}#tsp-cloud-panel{right:-44px}}`);
  document.head.appendChild(style);
  const box = el('div', { id: 'tsp-cloud-box' });
  const toggle = el('button', { id: 'tsp-cloud-toggle', type: 'button', title: 'Cloud Login / Sync', 'aria-label': 'Cloud Login / Sync', 'aria-expanded': 'false' }, '<i class="fa-solid fa-cloud" aria-hidden="true"></i><span class="tsp-cloud-label">Cloud</span><span class="tsp-cloud-dot" aria-hidden="true"></span>');
  const panel = el('div', { id: 'tsp-cloud-panel' });
  panel.appendChild(el('div', {}, '<strong>TimeStudyPro Cloud</strong><div class="tsp-cloud-small">ចូលគណនី Supabase ដូចគ្នាលើទូរស័ព្ទ និងកុំព្យូទ័រ</div>'));
  panel.appendChild(el('label', { htmlFor: 'tsp-cloud-email' }, 'Gmail / Email'));
  const email = el('input', { id: 'tsp-cloud-email', type: 'email', autocomplete: 'username', placeholder: 'name@gmail.com' }); panel.appendChild(email);
  panel.appendChild(el('label', { htmlFor: 'tsp-cloud-password' }, 'Password'));
  const password = el('input', { id: 'tsp-cloud-password', type: 'password', autocomplete: 'current-password', placeholder: 'Cloud account password' }); panel.appendChild(password);
  const actions = el('div', { id: 'tsp-cloud-actions' });
  const loginButton = el('button', { type: 'button' }, 'Login & Sync');
  const syncButton = el('button', { type: 'button' }, 'Sync ឥឡូវ');
  const logoutButton = el('button', { id: 'tsp-cloud-logout', type: 'button' }, 'Logout'); logoutButton.style.display = 'none';
  actions.append(loginButton, syncButton, logoutButton); panel.appendChild(actions);
  const status = el('div', { id: 'tsp-cloud-status' }, 'មិនទាន់ភ្ជាប់ Cloud'); panel.appendChild(status);
  box.append(toggle, panel);
  const headerActions = document.querySelector('.tsp-app-header .tsp-header-actions');
  (headerActions || document.body).appendChild(box);
  if (!headerActions) { box.style.position = 'fixed'; box.style.right = '16px'; box.style.bottom = '18px'; }
  toggle.addEventListener('click', () => { const open = panel.style.display !== 'block'; panel.style.display = open ? 'block' : 'none'; toggle.setAttribute('aria-expanded', String(open)); });
  document.addEventListener('click', (event) => { if (!box.contains(event.target)) { panel.style.display = 'none'; toggle.setAttribute('aria-expanded', 'false'); } });
  loginButton.addEventListener('click', async () => {
    loginButton.disabled = true; status.textContent = 'កំពុង Login...'; status.style.color = '#cbd5e1';
    try {
      const sb = getClient();
      const { data, error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: password.value });
      if (error) throw error;
      currentUser = data.user;
      await syncFromCloud();
    } catch (e) { status.textContent = 'Cloud Login/Sync មិនជោគជ័យ: ' + (e.message || e); status.style.color = '#fca5a5'; }
    finally { loginButton.disabled = false; }
  });
  syncButton.addEventListener('click', async () => {
    syncButton.disabled = true;
    try { await syncFromCloud(); }
    catch (e) { status.textContent = 'Sync មិនជោគជ័យ: ' + (e.message || e); status.style.color = '#fca5a5'; }
    finally { syncButton.disabled = false; }
  });
  logoutButton.addEventListener('click', async () => {
    try { await getClient().auth.signOut(); currentUser = null; status.textContent = 'បាន Logout ពី Cloud'; status.style.color = '#cbd5e1'; box.classList.remove('tsp-cloud-connected'); toggle.title = 'Cloud Login / Sync'; logoutButton.style.display = 'none'; loginButton.textContent = 'Login & Sync'; }
    catch (e) { status.textContent = 'Logout មិនជោគជ័យ: ' + (e.message || e); }
  });
  // Automatically check for changes while the app remains open; no browser refresh is needed.
  // Poll gently, and also sync immediately when the tab becomes visible again.
  setInterval(() => {
    if (currentUser && !document.hidden && !syncInProgress && Date.now() - lastSuccessfulSyncAt >= 8000) {
      syncFromCloud().catch(e => { console.warn('TimeStudyPro Cloud background sync:', e); });
    }
  }, 10000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && currentUser && !syncInProgress) syncFromCloud().catch(e => console.warn('TimeStudyPro Cloud visibility sync:', e));
  });
  window.addEventListener('focus', () => {
    if (currentUser && !syncInProgress) syncFromCloud().catch(e => console.warn('TimeStudyPro Cloud focus sync:', e));
  });
  // Restore an existing session and sync quietly when the app opens.
  try {
    getClient().auth.getSession().then(({ data, error }) => {
      if (!error && data && data.session) { currentUser = data.session.user; syncFromCloud().catch(e => { status.textContent = 'Cloud Sync ត្រូវការពិនិត្យ: ' + (e.message || e); status.style.color = '#fca5a5'; }); }
    }).catch(() => {});
  } catch (e) { status.textContent = 'Supabase library មិនទាន់ Load បាន។ អ្នកនៅតែអាចប្រើទិន្នន័យក្នុង Browser បាន។'; }
})();
