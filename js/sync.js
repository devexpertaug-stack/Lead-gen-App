/* LeadFlow cloud sync — optional Supabase backend.
   Lazy-loads the supabase-js SDK from CDN only when sync is used, so the app
   stays fully functional offline / local-first. Auth via email+password.
   Sync strategy: last-write-wins by lead.updatedAt (per-id merge).
   Deletions propagate as tombstones (leads with deleted:true). */
(function (global) {
  const SDK_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js';

  let _sdkPromise = null;
  let _client = null;
  let _clientKey = '';
  let statusCb = function () {};

  function onStatus(cb) { statusCb = cb || function () {}; }
  function setStatus(s) { try { statusCb(s); } catch (e) { /* ignore */ } }

  function loadSDK() {
    if (global.supabase && global.supabase.createClient) return Promise.resolve();
    if (_sdkPromise) return _sdkPromise;
    _sdkPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = SDK_URL;
      s.async = true;
      s.onload = () =>
        (global.supabase && global.supabase.createClient)
          ? resolve()
          : reject(new Error('Supabase SDK loaded but createClient missing'));
      s.onerror = () => { _sdkPromise = null; reject(new Error('Could not load Supabase SDK (offline?)')); };
      document.head.appendChild(s);
    });
    return _sdkPromise;
  }

  async function getClient(url, key) {
    if (!url || !key) throw new Error('Add your Supabase URL and anon key in Settings.');
    await loadSDK();
    const ck = url + '|' + key;
    if (_client && _clientKey === ck) return _client;
    _client = global.supabase.createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'leadflow_sb_auth' },
    });
    _clientKey = ck;
    return _client;
  }

  function configured(s) { return !!(s && s.supabaseUrl && s.supabaseKey); }

  async function currentUser(s) {
    if (!configured(s)) return null;
    const c = await getClient(s.supabaseUrl, s.supabaseKey);
    const { data } = await c.auth.getUser();
    return (data && data.user) || null;
  }

  async function signIn(s, email, password) {
    const c = await getClient(s.supabaseUrl, s.supabaseKey);
    const { data, error } = await c.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data.user;
  }

  async function signUp(s, email, password) {
    const c = await getClient(s.supabaseUrl, s.supabaseKey);
    const { data, error } = await c.auth.signUp({ email, password });
    if (error) throw error;
    return data.user;
  }

  async function signOut(s) {
    const c = await getClient(s.supabaseUrl, s.supabaseKey);
    await c.auth.signOut();
  }

  async function getAccessToken(s) {
    if (!configured(s)) return null;
    const c = await getClient(s.supabaseUrl, s.supabaseKey);
    const { data } = await c.auth.getSession();
    return data && data.session ? data.session.access_token : null;
  }

  /* Two-way sync with last-write-wins by updatedAt. Returns {pulled, pushed}. */
  async function sync(s, DB) {
    const c = await getClient(s.supabaseUrl, s.supabaseKey);
    const { data: ures } = await c.auth.getUser();
    const user = ures && ures.user;
    if (!user) throw new Error('Sign in first');

    setStatus('Syncing…');

    const { data: rows, error } = await c.from('leads').select('id,updated_at,payload');
    if (error) throw error;

    const cloud = new Map();
    (rows || []).forEach((r) => cloud.set(r.id, { u: Number(r.updated_at) || 0, lead: r.payload }));

    const local = await DB.allRaw(); // include tombstones so deletions propagate
    const localMap = new Map(local.map((l) => [l.id, l]));

    const toLocal = [];
    const toCloud = [];
    const ids = new Set();
    localMap.forEach((_, k) => ids.add(k));
    cloud.forEach((_, k) => ids.add(k));

    ids.forEach((id) => {
      const l = localMap.get(id);
      const cc = cloud.get(id);
      if (l && !cc) toCloud.push(l);
      else if (!l && cc) toLocal.push(cc.lead);
      else if (l && cc) {
        const lu = l.updatedAt || 0;
        const cu = cc.u || 0;
        if (lu > cu) toCloud.push(l);
        else if (cu > lu) toLocal.push(cc.lead);
      }
    });

    if (toLocal.length) await DB.bulkPutRaw(toLocal);
    if (toCloud.length) {
      const rowsOut = toCloud.map((l) => ({
        id: l.id, user_id: user.id, updated_at: l.updatedAt || 0, payload: l,
      }));
      const { error: upErr } = await c.from('leads').upsert(rowsOut, { onConflict: 'user_id,id' });
      if (upErr) throw upErr;
    }

    setStatus('Synced ' + new Date().toLocaleTimeString());
    return { pulled: toLocal.length, pushed: toCloud.length };
  }

  global.SYNC = { loadSDK, getClient, configured, currentUser, signIn, signUp, signOut, getAccessToken, sync, onStatus };
})(window);
