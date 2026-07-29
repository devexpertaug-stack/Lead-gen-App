/* LeadFlow app controller */
(function () {
  'use strict';

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const state = {
    leads: [],
    filterStatus: 'All',
    filterNoWebsite: false,
    search: '',
    candidates: [],
    searching: false,
    scan: { running: false, stop: false },
    selectMode: false,
    selected: new Set(),
    ctxAt: 0,
    smmFilter: 'All',
    smmSearch: '',
  };

  const STATUS_CLASS = {
    'New': 'st-New', 'Contacted': 'st-Contacted', 'Replied': 'st-Replied',
    'Demo Sent': 'st-DemoSent', 'Won': 'st-Won', 'Lost': 'st-Lost',
  };
  const STATUS_COLOR = {
    'New': '#94a3b8', 'Contacted': '#3b82f6', 'Replied': '#a855f7',
    'Demo Sent': '#f59e0b', 'Won': '#22c55e', 'Lost': '#ef4444',
  };
  const PAGE_TITLES = {
    dashboard: 'Dashboard', find: 'Find leads', scan: 'Auto-scan', smm: 'SMM leads',
    templates: 'Messages', import: 'Import', settings: 'Settings', help: 'Help',
  };

  /* ---------- Helpers ---------- */
  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function money(n) {
    const sym = TPL.loadSettings().currency || '€';
    return sym + (Number(n) || 0).toLocaleString();
  }

  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 2800);
  }

  /* ---------- Navigation ---------- */
  function closeDrawer() { $('#sidebar').classList.remove('open'); $('#scrim').classList.remove('show'); }
  function switchView(name) {
    $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
    $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + name));
    $('#page-title').textContent = PAGE_TITLES[name] || 'LeadFlow';
    closeDrawer();
    window.scrollTo(0, 0);
    if (name === 'templates') loadTemplatesUI();
    if (name === 'settings') loadSettingsUI();
    if (name === 'find') refreshFindView();
    if (name === 'smm') renderSMM();
    if (name === 'scan') { refreshScanView(); updateEstimate(); }
  }

  /* ---------- Dashboard: KPIs + charts ---------- */
  function renderDashboard() {
    const s = DB.stats(state.leads);

    const kpis = [
      { l: 'Total leads', n: s.total, ic: '▨', cls: 'ic-blue' },
      { l: 'No website', n: s.noWebsite, ic: '🌐', cls: 'ic-amber' },
      { l: 'Pipeline value', n: money(s.pipelineValue), ic: '📈', cls: 'ic-cyan' },
      { l: 'Revenue won', n: money(s.revenue), ic: '💰', cls: 'ic-green' },
      { l: 'Win rate', n: s.winRate + '%', ic: '🎯', cls: 'ic-purple' },
    ];
    $('#kpis').innerHTML = kpis.map((k) => `
      <div class="kpi">
        <div class="kpi-top"><div class="kpi-ic ${k.cls}">${k.ic}</div></div>
        <div class="kpi-n">${k.n}</div>
        <div class="kpi-l">${k.l}</div>
      </div>`).join('');

    // Donut of status distribution
    const donut = $('#donut');
    const statuses = DB.VALID_STATUS;
    let acc = 0; const segs = [];
    statuses.forEach((st) => {
      const c = s[st] || 0;
      if (!c) return;
      const start = (acc / s.total) * 360; acc += c;
      const end = (acc / s.total) * 360;
      segs.push(`${STATUS_COLOR[st]} ${start}deg ${end}deg`);
    });
    donut.style.background = s.total ? `conic-gradient(${segs.join(',')})` : 'var(--surface-2)';
    donut.setAttribute('data-total', s.total);
    $('#donut-legend').innerHTML = s.total
      ? statuses.filter((st) => s[st]).map((st) =>
          `<div class="legend-item"><span class="legend-dot" style="background:${STATUS_COLOR[st]}"></span>${st}<span class="muted">${s[st]}</span></div>`).join('')
      : '<span class="muted">No leads yet — run an Auto-scan.</span>';

    $('#money-rows').innerHTML = [
      { l: 'Pipeline value (open offers)', v: money(s.pipelineValue) },
      { l: 'Revenue won', v: money(s.revenue) },
      { l: 'Average deal size', v: money(s.avgDeal) },
      { l: 'Open deals', v: s.openDeals },
      { l: 'Won / Lost', v: s.Won + ' / ' + s.Lost },
    ].map((r) => `<div class="money-row"><span class="mr-l">${r.l}</span><span class="mr-v">${r.v}</span></div>`).join('');
  }

  function renderChips() {
    const options = ['All'].concat(DB.VALID_STATUS);
    $('#status-chips').innerHTML = options
      .map((st) => `<button class="chip ${state.filterStatus === st ? 'active' : ''}" data-status="${st}">${st}</button>`).join('');
  }

  function filteredLeads() {
    const q = state.search.trim().toLowerCase();
    return state.leads.filter((l) => {
      if (state.filterStatus !== 'All' && l.status !== state.filterStatus) return false;
      if (state.filterNoWebsite && l.website) return false;
      if (q) {
        const hay = [l.business, l.city, l.niche, l.country, l.email].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderLeads() {
    const list = filteredLeads();
    const container = $('#lead-list');
    $('#empty-leads').hidden = state.leads.length !== 0;
    if (state.leads.length === 0) { container.innerHTML = ''; return; }
    if (list.length === 0) { container.innerHTML = '<div class="empty"><p class="muted">No leads match these filters.</p></div>'; return; }

    container.innerHTML = list.map((l) => {
      const meta = [l.niche, l.city].filter(Boolean).join(' · ');
      const badges = [];
      if (!l.website) badges.push('<span class="badge badge-nowebsite">No website</span>');
      if (l.rating) badges.push(`<span class="badge badge-ch">★ ${esc(l.rating)}</span>`);
      if (l.dealValue) badges.push(`<span class="badge badge-money">${money(l.dealValue)} won</span>`);
      else if (l.offerAmount) badges.push(`<span class="badge badge-ch">${money(l.offerAmount)} offered</span>`);
      if (l.lastChannel) badges.push(`<span class="badge badge-ch">Last: ${esc(l.lastChannel)}</span>`);
      const sel = state.selected.has(l.id);
      const cls = 'lead-card' + (state.selectMode ? ' selectable' : '') + (sel ? ' selected' : '');
      const check = state.selectMode ? `<input type="checkbox" class="lead-check" ${sel ? 'checked' : ''} />` : '';
      return `
        <div class="${cls}" data-id="${l.id}">
          ${check}
          <div class="lead-body">
            <div class="lead-top">
              <div><div class="lead-name">${esc(l.business)}</div><div class="lead-meta">${esc(meta) || '&nbsp;'}</div></div>
              <span class="status-pill ${STATUS_CLASS[l.status]}">${esc(l.status)}</span>
            </div>
            ${badges.length ? `<div class="lead-badges">${badges.join('')}</div>` : ''}
          </div>
        </div>`;
    }).join('');
    if (state.selectMode) updateSelectBar();
  }

  /* ---------- Selection ---------- */
  function updateSelectBar() {
    const cnt = $('#select-count'); if (cnt) cnt.textContent = state.selected.size + ' selected';
    const filtered = filteredLeads();
    const allSel = filtered.length > 0 && filtered.every((l) => state.selected.has(l.id));
    const sa = $('#select-all'); if (sa) sa.checked = allSel;
    const del = $('#select-delete'); if (del) del.disabled = state.selected.size === 0;
  }
  function enterSelect() { state.selectMode = true; $('#select-bar').hidden = false; $('#btn-select').textContent = 'Done'; renderLeads(); }
  function exitSelect() { state.selectMode = false; state.selected.clear(); $('#select-bar').hidden = true; $('#btn-select').textContent = 'Select'; renderLeads(); }
  function toggleSelect(id) { if (state.selected.has(id)) state.selected.delete(id); else state.selected.add(id); renderLeads(); }
  async function deleteSelected() {
    if (state.selected.size === 0) return;
    if (!confirm('Delete ' + state.selected.size + ' selected lead(s)?')) return;
    const n = await DB.softDeleteMany([...state.selected]);
    exitSelect(); await reload(); toast('Deleted ' + n + ' lead(s)');
  }

  /* ---------- Context menu (right-click / long-press) ---------- */
  function hideCtxMenu() { $('#ctx-menu').hidden = true; document.removeEventListener('click', outsideClose, true); }
  function outsideClose(e) { if (!e.target.closest('#ctx-menu')) hideCtxMenu(); }
  function showCtxMenu(x, y, lead) {
    state.ctxAt = Date.now();
    const items = [
      { label: 'Open', act: () => openDetail(lead) },
      { label: 'Edit', act: () => openForm(lead) },
      { label: 'Copy WhatsApp message', act: async () => {
          const msg = TPL.fill(TPL.loadTemplates().whatsapp, lead, TPL.loadSettings());
          const ok = await LAUNCH.copyToClipboard(msg); toast(ok ? 'WhatsApp message copied' : 'Copy failed');
        } },
      { label: 'Mark as Won', act: async () => { lead.status = 'Won'; await DB.put(lead); await reload(); toast('Marked as Won'); } },
      { label: 'Delete', danger: true, act: async () => {
          if (confirm('Delete "' + (lead.business || 'this lead') + '"?')) { await DB.softDelete(lead.id); await reload(); toast('Lead deleted'); }
        } },
    ];
    const menu = $('#ctx-menu');
    menu.innerHTML = items.map((it, i) => `<button class="ctx-item ${it.danger ? 'danger' : ''}" data-i="${i}">${esc(it.label)}</button>`).join('');
    menu.hidden = false;
    menu.style.left = '0px'; menu.style.top = '0px';
    const r = menu.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(x, window.innerWidth - r.width - 8)) + 'px';
    menu.style.top = Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) + 'px';
    $$('#ctx-menu .ctx-item').forEach((btn) => btn.addEventListener('click', (ev) => { ev.stopPropagation(); hideCtxMenu(); items[+btn.dataset.i].act(); }));
    setTimeout(() => document.addEventListener('click', outsideClose, true), 0);
  }

  function refresh() { renderDashboard(); renderChips(); renderLeads(); if ($('#view-smm').classList.contains('active')) renderSMM(); }
  async function loadLeads() { state.leads = await DB.all(); refresh(); }

  /* ---------- SMM leads view ---------- */
  const SMM_CATEGORIES = ['Social media management', 'Both services', 'Web design'];

  function smmLeads() {
    // Leads that came through the SMM scorer (have a category or an Instagram handle).
    return state.leads.filter((l) => l.category || l.instagram || l.followers || l.lastPost);
  }

  function renderSMM() {
    const all = smmLeads();

    // KPIs
    const smmCount = all.filter((l) => ['Social media management', 'Both services'].includes(l.category)).length;
    const inactive = all.filter((l) => l.instagram && l.category && l.category !== 'Web design').length;
    const reach = all.reduce((s, l) => s + (l.followers || 0), 0);
    const avgScore = all.length ? (all.reduce((s, l) => s + (l.score || 0), 0) / all.length).toFixed(1) : '0';
    $('#smm-kpis').innerHTML = [
      { l: 'SMM leads', n: all.length, ic: '📸', cls: 'ic-purple' },
      { l: 'Inactive IG', n: inactive, ic: '💤', cls: 'ic-amber' },
      { l: 'Total reach', n: reach.toLocaleString(), ic: '👥', cls: 'ic-blue' },
      { l: 'Avg score', n: avgScore, ic: '🎯', cls: 'ic-cyan' },
    ].map((k) => `<div class="kpi"><div class="kpi-top"><div class="kpi-ic ${k.cls}">${k.ic}</div></div><div class="kpi-n">${k.n}</div><div class="kpi-l">${k.l}</div></div>`).join('');

    // Chips
    const opts = ['All'].concat(SMM_CATEGORIES);
    $('#smm-chips').innerHTML = opts.map((c) =>
      `<button class="chip ${state.smmFilter === c ? 'active' : ''}" data-smm="${esc(c)}">${esc(c)}</button>`).join('');

    // List
    const q = state.smmSearch.trim().toLowerCase();
    let list = all.filter((l) => {
      if (state.smmFilter !== 'All' && l.category !== state.smmFilter) return false;
      if (q && !(l.business + ' ' + (l.instagram || '') + ' ' + (l.city || '')).toLowerCase().includes(q)) return false;
      return true;
    });
    list.sort((a, b) => (b.score || 0) - (a.score || 0));

    $('#smm-empty').hidden = all.length !== 0;
    const container = $('#smm-list');
    if (all.length === 0) { container.innerHTML = ''; return; }
    if (list.length === 0) { container.innerHTML = '<div class="empty"><p class="muted">No leads match this filter.</p></div>'; return; }

    container.innerHTML = list.map((l) => {
      const badges = [];
      if (l.category) badges.push(`<span class="badge badge-ch">${esc(l.category)}</span>`);
      if (l.instagram) badges.push(`<span class="badge badge-ch">📸 @${esc(l.instagram)}</span>`);
      else badges.push('<span class="badge badge-nowebsite">No Instagram</span>');
      if (l.rating) badges.push(`<span class="badge badge-ch">★ ${esc(l.rating)}</span>`);
      if (l.followers) badges.push(`<span class="badge badge-ch">${esc(l.followers.toLocaleString())} followers</span>`);
      if (l.lastPost) badges.push(`<span class="badge badge-ch">last post ${esc(l.lastPost)}</span>`);
      return `
        <div class="lead-card" data-id="${l.id}">
          <div class="lead-top">
            <div><div class="lead-name">${esc(l.business)}</div><div class="lead-meta">${esc([l.niche, l.city].filter(Boolean).join(' · ')) || '&nbsp;'}</div></div>
            <span class="status-pill ${l.score >= 8 ? 'st-Won' : l.score >= 6 ? 'st-DemoSent' : 'st-New'}">${l.score ? 'Score ' + esc(l.score) : esc(l.status)}</span>
          </div>
          <div class="lead-badges">${badges.join('')}</div>
        </div>`;
    }).join('');
  }

  function smmScanStatus(msg, kind) {
    const el = $('#smm-scan-status');
    if (!msg) { el.hidden = true; return; }
    el.textContent = msg; el.className = 'notice ' + (kind || ''); el.hidden = false;
  }

  async function scanInstagram() {
    const s = TPL.loadSettings();
    const base = (s.scanApiUrl || '').trim().replace(/\/$/, '');
    if (!base) { switchView('settings'); toast('Set the SMM Scan API URL in Settings first'); return; }

    // Scan leads that have a website (to find the handle) or a known Instagram.
    const candidates = state.leads.filter((l) => l.website || l.instagram);
    if (candidates.length === 0) { smmScanStatus('No leads with a website or Instagram to scan yet. Run Auto-scan or add leads first.', 'err'); return; }

    const btn = $('#smm-scan'); btn.disabled = true;
    smmScanStatus(`Scanning ${candidates.length} businesses via your Scan API… this can take a minute.`, '');
    try {
      const token = await SYNC.getAccessToken(s);
      const businesses = candidates.map((l) => ({
        id: l.id, name: l.business, phone: l.phone, website: l.website,
        city: l.city, instagram: l.instagram || '', rating: l.rating,
      }));
      const res = await fetch(base + '/scan', {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}),
        body: JSON.stringify({ businesses }),
      });
      if (!res.ok) {
        let detail = 'HTTP ' + res.status;
        try { const j = await res.json(); if (j.detail) detail = j.detail; } catch (e) {}
        throw new Error(detail);
      }
      const data = await res.json();
      const byId = {};
      (data.results || []).forEach((r) => { if (r.id) byId[r.id] = r; });

      let updated = 0;
      for (const l of state.leads) {
        const r = byId[l.id];
        if (!r) continue;
        l.instagram = r.instagram || l.instagram || '';
        l.followers = r.followers || 0;
        l.lastPost = r.last_post || '';
        l.score = r.score || 0;
        l.category = r.category || '';
        if (r.rating != null) l.rating = r.rating;
        await DB.put(l);
        updated++;
      }
      await loadLeads(); renderSMM();
      smmScanStatus(`Done — scanned ${candidates.length}, updated ${updated} leads. Filter by category below.`, 'ok');
      toast('Instagram scan complete');
      maybeAutoSync();
    } catch (e) {
      console.error(e);
      smmScanStatus('Scan failed: ' + (e.message || e) + '. Check the Scan API URL is deployed and you are signed in.', 'err');
    } finally {
      btn.disabled = false;
    }
  }
  async function reload() { await loadLeads(); maybeAutoSync(); }

  /* ---------- Lead detail modal ---------- */
  function closeModal() { $('#modal').hidden = true; $('#modal-body').innerHTML = ''; }

  function openDetail(lead, mode) {
    mode = mode === 'smm' ? 'smm' : 'web';
    const settings = TPL.loadSettings();
    const tpl = TPL.loadTemplates();
    const pick = (web, smm) => (mode === 'smm' ? smm : web);
    const waMsg = TPL.fill(pick(tpl.whatsapp, tpl.smmWhatsapp), lead, settings);
    const emailSubject = TPL.fill(pick(tpl.emailSubject, tpl.smmEmailSubject), lead, settings);
    const emailBody = TPL.fill(pick(tpl.emailBody, tpl.smmEmailBody), lead, settings);
    const liMsg = TPL.fill(pick(tpl.linkedin, tpl.smmLinkedin), lead, settings);

    const phoneDigits = LAUNCH.normalizePhone(lead.phone, settings.countryCode);
    const hasWa = !!phoneDigits, hasEmail = !!lead.email, hasLi = !!lead.linkedin_url;
    const statusOptions = DB.VALID_STATUS.map((st) => `<option value="${st}" ${st === lead.status ? 'selected' : ''}>${st}</option>`).join('');

    const hasIg = lead.instagram || lead.followers || lead.lastPost || lead.category || lead.score;
    const igLine = hasIg ? `<div class="lead-meta" style="margin-bottom:10px;">
        ${lead.instagram ? `📸 <a href="https://instagram.com/${esc(lead.instagram)}" target="_blank" rel="noopener" class="muted">@${esc(lead.instagram)}</a>` : '📸 no Instagram'}
        ${lead.followers ? ` · ${esc(lead.followers)} followers` : ''}
        ${lead.lastPost ? ` · last post ${esc(lead.lastPost)}` : ''}
        ${lead.category ? ` · <b>${esc(lead.category)}</b>` : ''}
        ${lead.score ? ` · score ${esc(lead.score)}/10` : ''}
      </div>` : '';

    $('#modal-title').textContent = lead.business || 'Lead';
    $('#modal-body').innerHTML = `
      <div class="lead-meta" style="margin-bottom:8px;">
        ${esc([lead.niche, lead.city, lead.country].filter(Boolean).join(' · ') || 'No details')}
        ${lead.rating ? ' · ★ ' + esc(lead.rating) + (lead.reviews ? ' (' + esc(lead.reviews) + ')' : '') : ''}
        ${lead.website ? `· <a href="${esc(lead.website)}" target="_blank" rel="noopener" class="muted">website</a>` : '· <b class="badge badge-nowebsite">No website</b>'}
      </div>
      ${igLine}
      <div style="display:flex;gap:8px;margin-bottom:12px;">
        <button class="btn btn-sm ${mode === 'web' ? 'btn-primary' : 'btn-ghost'}" data-mode="web">Web pitch</button>
        <button class="btn btn-sm ${mode === 'smm' ? 'btn-primary' : 'btn-ghost'}" data-mode="smm">SMM pitch</button>
      </div>

      <div class="launchers">
        <button class="launch launch-wa ${hasWa ? '' : 'disabled'}" data-act="wa"><span class="ic">🟢</span>WhatsApp</button>
        <button class="launch launch-em ${hasEmail ? '' : 'disabled'}" data-act="em"><span class="ic">✉️</span>Email</button>
        <button class="launch launch-li ${hasLi ? '' : 'disabled'}" data-act="li"><span class="ic">in</span>LinkedIn</button>
      </div>

      <div class="grid-2">
        <label class="field"><span>Status</span><select id="d-status">${statusOptions}</select></label>
        <label class="field"><span>Amount offered</span><input id="d-offer" class="input" type="number" min="0" value="${lead.offerAmount || ''}" placeholder="0" /></label>
      </div>
      <div class="grid-2">
        <label class="field"><span>Amount made (won)</span><input id="d-deal" class="input" type="number" min="0" value="${lead.dealValue || ''}" placeholder="0" /></label>
        <div class="field"><span>&nbsp;</span><button class="btn btn-primary" id="d-savedeal" style="width:100%;">Save deal</button></div>
      </div>

      <div class="preview-label">WhatsApp preview</div><div class="preview">${esc(waMsg)}</div>
      <div class="preview-label">Email preview</div><div class="preview"><b>${esc(emailSubject)}</b>\n\n${esc(emailBody)}</div>
      <div class="preview-label">LinkedIn preview</div><div class="preview">${esc(liMsg)}</div>
      ${lead.notes ? `<div class="preview-label">Address / notes</div><div class="preview">${esc(lead.notes)}</div>` : ''}

      <div class="row">
        <button class="btn btn-ghost" data-act="edit">Edit details</button>
        <button class="btn btn-ghost" data-act="copy-wa">Copy WhatsApp</button>
        <button class="btn btn-danger" data-act="delete">Delete</button>
      </div>`;
    $('#modal').hidden = false;
    $$('#modal-body [data-mode]').forEach((b) => b.addEventListener('click', () => openDetail(lead, b.dataset.mode)));

    async function persist(msg) { await DB.put(lead); await reload(); if (msg) toast(msg); }
    async function markChannel(ch) { lead.lastChannel = ch; if (lead.status === 'New') { lead.status = 'Contacted'; $('#d-status').value = 'Contacted'; } await persist(); }

    $('#d-savedeal').addEventListener('click', async () => {
      lead.status = $('#d-status').value;
      lead.offerAmount = Number($('#d-offer').value) || 0;
      lead.dealValue = Number($('#d-deal').value) || 0;
      await persist('Deal saved');
    });

    $$('#modal-body [data-act]').forEach((btn) => btn.addEventListener('click', async () => {
      const act = btn.dataset.act;
      if (act === 'wa' && hasWa) { LAUNCH.openUrl(LAUNCH.whatsappUrl(phoneDigits, waMsg)); await markChannel('WhatsApp'); }
      else if (act === 'em' && hasEmail) { LAUNCH.openUrl(LAUNCH.mailtoUrl(lead.email, emailSubject, emailBody)); await markChannel('Email'); }
      else if (act === 'li' && hasLi) { const ok = await LAUNCH.copyToClipboard(liMsg); LAUNCH.openUrl(lead.linkedin_url); await markChannel('LinkedIn'); toast(ok ? 'Message copied — paste into LinkedIn' : 'Opened profile'); }
      else if (act === 'copy-wa') { const ok = await LAUNCH.copyToClipboard(waMsg); toast(ok ? 'WhatsApp message copied' : 'Copy failed'); }
      else if (act === 'edit') openForm(lead);
      else if (act === 'delete') { if (confirm('Delete "' + (lead.business || 'this lead') + '"?')) { await DB.softDelete(lead.id); closeModal(); await reload(); toast('Lead deleted'); } }
    }));
  }

  /* ---------- Add / edit form ---------- */
  function field(label, id, value, type, ph) {
    return `<label class="field"><span>${label}</span><input class="input" id="${id}" type="${type || 'text'}" value="${esc(value)}" placeholder="${esc(ph || '')}" /></label>`;
  }
  function openForm(lead) {
    lead = lead || {};
    $('#modal-title').textContent = lead.id ? 'Edit lead' : 'Add lead';
    const statusOptions = DB.VALID_STATUS.map((st) => `<option value="${st}" ${st === (lead.status || 'New') ? 'selected' : ''}>${st}</option>`).join('');
    $('#modal-body').innerHTML = `
      ${field('Business name *', 'f-business', lead.business, 'text', 'e.g. Bella Salon')}
      <div class="grid-2">${field('Niche / category', 'f-niche', lead.niche, 'text', 'e.g. Hair Salon')}${field('City', 'f-city', lead.city, 'text', 'e.g. Lisbon')}</div>
      <div class="grid-2">${field('Country', 'f-country', lead.country, 'text', 'e.g. PT')}${field('Contact person', 'f-contact', lead.contactName, 'text', 'e.g. Maria')}</div>
      <div class="grid-2">${field('Phone (intl, digits)', 'f-phone', lead.phone, 'tel', '351912345678')}${field('Email', 'f-email', lead.email, 'email', 'hello@business.com')}</div>
      ${field('Website (blank if none)', 'f-website', lead.website, 'text', 'https://…')}
      ${field('LinkedIn URL', 'f-linkedin', lead.linkedin_url, 'text', 'https://linkedin.com/in/…')}
      <div class="grid-2">${field('Amount offered', 'f-offer', lead.offerAmount || '', 'number', '0')}${field('Amount made (won)', 'f-deal', lead.dealValue || '', 'number', '0')}</div>
      <label class="field"><span>Status</span><select id="f-status">${statusOptions}</select></label>
      <label class="field"><span>Notes</span><textarea id="f-notes" rows="3">${esc(lead.notes || '')}</textarea></label>
      <div class="row"><button class="btn btn-primary" id="f-save">${lead.id ? 'Save changes' : 'Add lead'}</button><button class="btn btn-ghost" id="f-cancel">Cancel</button></div>`;
    $('#modal').hidden = false;

    $('#f-cancel').addEventListener('click', closeModal);
    $('#f-save').addEventListener('click', async () => {
      const business = $('#f-business').value.trim();
      if (!business) { toast('Business name is required'); return; }
      await DB.put({
        id: lead.id, createdAt: lead.createdAt, placeId: lead.placeId,
        rating: lead.rating, reviews: lead.reviews, lastChannel: lead.lastChannel,
        business, niche: $('#f-niche').value, city: $('#f-city').value, country: $('#f-country').value,
        contactName: $('#f-contact').value, phone: $('#f-phone').value, email: $('#f-email').value,
        website: $('#f-website').value, linkedin_url: $('#f-linkedin').value,
        offerAmount: $('#f-offer').value, dealValue: $('#f-deal').value,
        status: $('#f-status').value, notes: $('#f-notes').value,
      });
      closeModal(); await reload(); toast(lead.id ? 'Lead updated' : 'Lead added');
    });
  }

  /* ---------- Templates + settings UI ---------- */
  function loadTemplatesUI() {
    const t = TPL.loadTemplates();
    $('#tpl-whatsapp').value = t.whatsapp; $('#tpl-email-subject').value = t.emailSubject;
    $('#tpl-email-body').value = t.emailBody; $('#tpl-linkedin').value = t.linkedin;
    $('#tpl-smm-whatsapp').value = t.smmWhatsapp; $('#tpl-smm-email-subject').value = t.smmEmailSubject;
    $('#tpl-smm-email-body').value = t.smmEmailBody; $('#tpl-smm-linkedin').value = t.smmLinkedin;
  }
  function loadSettingsUI() {
    const s = TPL.loadSettings();
    $('#set-myname').value = s.myName; $('#set-currency').value = s.currency || '€';
    $('#set-demolink').value = s.demoLink; $('#set-cc').value = s.countryCode;
    $('#set-minrating').value = s.minRating != null ? s.minRating : 4;
    $('#set-apikey').value = s.apiKey || '';
    $('#set-scanapi').value = s.scanApiUrl || '';
    $('#side-name').textContent = s.myName ? s.myName + "'s workspace" : 'Your workspace';
    $('#side-initial').textContent = (s.myName || 'A').trim().charAt(0).toUpperCase() || 'A';
    loadCloudUI();
  }

  /* ---------- Dedupe ---------- */
  function makeKey(c) {
    return c.placeId ? 'p:' + c.placeId : 'n:' + (c.business || '').toLowerCase() + '|' + (c.city || '').toLowerCase();
  }
  function existingKeySet() {
    const set = new Set();
    state.leads.forEach((l) => set.add(makeKey(l)));
    return set;
  }
  function candidateExists(c) { return existingKeySet().has(makeKey(c)); }

  /* ---------- Find (manual) ---------- */
  function refreshFindView() { $('#find-nokey').hidden = !!TPL.loadSettings().apiKey; }

  function renderCandidates() {
    const container = $('#find-results');
    $('#find-actions').hidden = state.candidates.length === 0;
    container.innerHTML = state.candidates.map((c, i) => {
      const dup = candidateExists(c);
      const meta = [c.notes, c.rating ? '★ ' + c.rating : ''].filter(Boolean).join(' · ');
      const badges = [];
      if (!c.website) badges.push('<span class="badge badge-nowebsite">No website</span>');
      if (c.phone) badges.push('<span class="badge badge-ch">📞 ' + esc(c.phone) + '</span>');
      if (dup) badges.push('<span class="badge badge-ch">Already added</span>');
      return `<label class="lead-card" style="display:flex;gap:12px;align-items:flex-start;">
        <input type="checkbox" class="cand-cb" data-i="${i}" ${dup ? 'disabled' : 'checked'} style="width:20px;height:20px;margin-top:3px;flex:0 0 auto;" />
        <div style="flex:1;min-width:0;"><div class="lead-name">${esc(c.business)}</div><div class="lead-meta">${esc(meta) || '&nbsp;'}</div><div class="lead-badges">${badges.join('')}</div></div>
      </label>`;
    }).join('');
  }

  async function doSearch() {
    if (state.searching) return;
    const settings = TPL.loadSettings();
    if (!settings.apiKey) { refreshFindView(); toast('Add your Google Maps API key in Settings first'); return; }
    const keyword = $('#find-keyword').value.trim();
    const location = $('#find-location').value.trim();
    if (!keyword) { toast('Enter a niche/keyword'); return; }
    state.searching = true; $('#find-search').disabled = true;
    const statusEl = $('#find-status'); statusEl.textContent = 'Searching Google Places…';
    try {
      const results = await FINDER.search({ keyword, location, apiKey: settings.apiKey, max: 20 });
      state.candidates = results; renderCandidates();
      const noSite = results.filter((r) => !r.website).length;
      statusEl.textContent = results.length ? `Found ${results.length} · ${noSite} without a website` : 'No results — try a broader keyword or different city.';
    } catch (err) {
      console.error(err); state.candidates = []; renderCandidates(); statusEl.textContent = '';
      toast('Search failed: ' + (err && err.message ? err.message : 'check API key & enabled APIs'));
    } finally { state.searching = false; $('#find-search').disabled = false; }
  }

  async function addSelectedCandidates() {
    const seen = existingKeySet();
    const toAdd = [];
    $$('.cand-cb:checked').forEach((cb) => {
      const c = state.candidates[parseInt(cb.dataset.i, 10)];
      if (c && !seen.has(makeKey(c))) { seen.add(makeKey(c)); toAdd.push(c); }
    });
    if (toAdd.length === 0) { toast('Nothing new selected'); return; }
    const n = await DB.bulkPut(toAdd);
    await reload(); renderCandidates();
    toast(`Added ${n} lead${n === 1 ? '' : 's'}`); switchView('dashboard');
  }

  /* ---------- Auto-scan ---------- */
  function refreshScanView() { $('#scan-nokey').hidden = !!TPL.loadSettings().apiKey; }
  function scanScope() {
    const region = $('#scan-region').value;
    const nicheSet = $('#scan-nicheset').value;
    const cities = DATA.getCities(region);
    const niches = DATA.getNiches(nicheSet);
    return { cities, niches, combos: cities.length * niches.length };
  }
  function updateEstimate() {
    const { cities, niches, combos } = scanScope();
    $('#scan-estimate').innerHTML =
      `This will run about <b>${combos}</b> Google Places searches (${niches.length} niches × ${cities.length} cities). ` +
      `Each search is a billable API call — a big sweep can take several minutes and use your Google quota. You can Stop anytime.`;
  }
  function scanLog(msg) {
    const log = $('#scan-log');
    const div = document.createElement('div');
    div.textContent = msg;
    log.prepend(div);
  }

  async function startScan() {
    if (state.scan.running) return;
    const settings = TPL.loadSettings();
    if (!settings.apiKey) { refreshScanView(); toast('Add your Google Maps API key in Settings first'); return; }

    const { cities, niches, combos } = scanScope();
    const minRating = parseFloat($('#scan-minrating').value) || 0;
    const noWebsiteOnly = $('#scan-nowebsite').value === '1';
    if (!confirm(`Start auto-scan? ~${combos} Google Places searches will run against your API key.`)) return;

    state.scan = { running: true, stop: false };
    $('#scan-start').hidden = true; $('#scan-stop').hidden = false;
    $('#scan-progress-wrap').hidden = false; $('#scan-log').innerHTML = '';
    $('#scan-bar').style.width = '0%';

    const seen = existingKeySet();
    let done = 0, found = 0, added = 0;
    let batch = [];

    function updateStats() {
      $('#scan-stats').innerHTML =
        `Searched <b>${done}/${combos}</b> · Matches <b>${found}</b> · Added <b>${added}</b>`;
    }
    updateStats();

    outer:
    for (const city of cities) {
      for (const niche of niches) {
        if (state.scan.stop) break outer;
        scanLog(`Scanning ${niche} in ${city}…`);
        try {
          const results = await FINDER.search({ keyword: niche, location: city, apiKey: settings.apiKey, max: 20 });
          for (const r of results) {
            if (noWebsiteOnly && r.website) continue;
            if (minRating && (r.rating == null || r.rating < minRating)) continue;
            const key = makeKey(r);
            if (seen.has(key)) continue;
            seen.add(key); batch.push(r); found++;
          }
        } catch (err) {
          const m = (err && err.message) || 'search error';
          scanLog('⚠ ' + m);
          // Fatal key/config errors: stop to avoid burning quota on repeated failures.
          if (/API key|Places API|not enabled|denied|Api Key/i.test(m)) {
            toast('Scan stopped: ' + m);
            state.scan.stop = true; break outer;
          }
        }
        done++;
        $('#scan-bar').style.width = Math.round((done / combos) * 100) + '%';
        updateStats();
        await sleep(120);
      }
      // Flush per city so the dashboard fills up live.
      if (batch.length) { added += await DB.bulkPut(batch); batch = []; await reload(); updateStats(); }
    }
    if (batch.length) { added += await DB.bulkPut(batch); batch = []; }
    await reload();

    state.scan.running = false;
    $('#scan-start').hidden = false; $('#scan-stop').hidden = true;
    scanLog(`Done. Added ${added} new lead(s) from ${done} searches.`);
    updateStats();
    toast(`Auto-scan finished — added ${added} leads`);
  }

  /* ---------- Cloud sync (Supabase) ---------- */
  let _syncTimer = null;
  function setCloudStatus(s) { const el = $('#sb-status'); if (el) el.textContent = s || ''; }

  async function loadCloudUI() {
    const s = TPL.loadSettings();
    $('#sb-auto').checked = !!s.autoSync;
    setCloudStatus('Checking…');
    try {
      const user = await SYNC.currentUser(s);
      if (user) { $('#sb-who').textContent = user.email || 'account'; setCloudStatus('Connected'); }
      else { $('#sb-who').textContent = '—'; setCloudStatus('Not signed in'); }
    } catch (e) { $('#sb-who').textContent = '—'; setCloudStatus('Offline'); }
  }

  /* ---------- Auth gate ---------- */
  function showLogin() { $('#login-screen').hidden = false; $('#app-shell').hidden = true; }
  function enterApp() { $('#login-screen').hidden = true; $('#app-shell').hidden = false; }
  function loginError(msg) { const el = $('#login-error'); if (!msg) { el.hidden = true; return; } el.textContent = msg; el.hidden = false; }

  async function resolveAuth() {
    const s = TPL.loadSettings();
    try {
      const user = await SYNC.currentUser(s);
      if (user) { enterApp(); loadCloudUI(); doSync(true); return; }
    } catch (e) { /* offline / SDK blocked — fall through to login */ }
    showLogin();
  }

  async function loginAction(fn) {
    const s = TPL.loadSettings();
    const email = $('#login-email').value.trim();
    const pass = $('#login-pass').value;
    loginError('');
    if (!email || !pass) { loginError('Enter your email and password.'); return; }
    try {
      await fn(s, email, pass);
      $('#login-pass').value = '';
      enterApp();
      loadSettingsUI();
      await doSync(false);
    } catch (e) { loginError((e && e.message) || 'Authentication failed.'); }
  }

  async function doSync(silent) {
    const s = TPL.loadSettings();
    if (!SYNC.configured(s)) { if (!silent) toast('Add Supabase URL + key first'); return; }
    try {
      const user = await SYNC.currentUser(s);
      if (!user) { if (!silent) toast('Sign in to sync'); return; }
      const res = await SYNC.sync(s, DB);
      await loadLeads();
      if (!silent) toast(`Synced · ${res.pulled} in / ${res.pushed} out`);
    } catch (e) { console.error(e); setCloudStatus('Sync failed'); if (!silent) toast('Sync failed: ' + (e.message || e)); }
  }

  function maybeAutoSync() {
    const s = TPL.loadSettings();
    if (!(s.autoSync && SYNC.configured(s))) return;
    clearTimeout(_syncTimer);
    _syncTimer = setTimeout(() => doSync(true), 3000);
  }

  /* ---------- Import ---------- */
  const SAMPLE_CSV = `business,niche,city,country,phone,email,website,linkedin_url,notes
Bella Hair Studio,Hair Salon,Lisbon,PT,351912000001,,,,"Busy on Instagram, no site"
Trattoria Nonna,Restaurant,Porto,PT,351912000002,info@trattorianonna.pt,,,"Only a Facebook page"
BrightSmile Dental,Dental Clinic,Madrid,ES,34600000003,,https://brightsmile.es,,"Has old site"
Le Petit Cafe,Cafe,Lyon,FR,33600000005,,,,"No online presence"`;

  async function doImport(text) {
    const res = CSV.toLeads(text);
    const el = $('#import-result');
    if (res.leads.length === 0) {
      el.textContent = 'No valid rows found. First row must be a header with a "business" column.';
      el.className = 'notice err'; el.hidden = false; return;
    }
    const n = await DB.bulkPut(res.leads); await reload();
    let msg = `Imported ${n} lead${n === 1 ? '' : 's'}.` + (res.skipped ? ` Skipped ${res.skipped} row(s) with no business name.` : '');
    el.textContent = msg; el.className = 'notice ok'; el.hidden = false; toast(msg);
  }

  /* ---------- Wiring ---------- */
  function wire() {
    $$('.nav-item').forEach((b) => b.addEventListener('click', () => switchView(b.dataset.view)));
    $('#menu-toggle').addEventListener('click', () => { $('#sidebar').classList.toggle('open'); $('#scrim').classList.toggle('show'); });
    $('#scrim').addEventListener('click', closeDrawer);
    $('#btn-add').addEventListener('click', () => openForm());
    $('#btn-scan').addEventListener('click', () => switchView('scan'));

    $('#modal-close').addEventListener('click', closeModal);
    $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });

    // Lead card interactions (click / select / right-click / long-press)
    const leadList = $('#lead-list');
    leadList.addEventListener('click', (e) => {
      if (Date.now() - (state.ctxAt || 0) < 600) return; // ignore ghost click after long-press
      const card = e.target.closest('.lead-card'); if (!card) return;
      const id = card.dataset.id;
      if (state.selectMode) { toggleSelect(id); return; }
      const lead = state.leads.find((l) => l.id === id); if (lead) openDetail(lead);
    });
    leadList.addEventListener('contextmenu', (e) => {
      const card = e.target.closest('.lead-card'); if (!card) return;
      e.preventDefault();
      const lead = state.leads.find((l) => l.id === card.dataset.id); if (lead) showCtxMenu(e.clientX, e.clientY, lead);
    });
    let lpTimer = null;
    leadList.addEventListener('touchstart', (e) => {
      const card = e.target.closest('.lead-card'); if (!card) return;
      const t = e.touches[0];
      lpTimer = setTimeout(() => {
        lpTimer = null;
        const lead = state.leads.find((l) => l.id === card.dataset.id);
        if (lead) showCtxMenu(t.clientX, t.clientY, lead);
      }, 500);
    }, { passive: true });
    ['touchend', 'touchmove', 'touchcancel'].forEach((ev) =>
      leadList.addEventListener(ev, () => { if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; } }, { passive: true }));

    // Multi-select
    $('#btn-select').addEventListener('click', () => { if (state.selectMode) exitSelect(); else enterSelect(); });
    $('#select-cancel').addEventListener('click', exitSelect);
    $('#select-delete').addEventListener('click', deleteSelected);
    $('#select-all').addEventListener('change', (e) => {
      const filtered = filteredLeads();
      if (e.target.checked) filtered.forEach((l) => state.selected.add(l.id));
      else filtered.forEach((l) => state.selected.delete(l.id));
      renderLeads();
    });

    $('#search').addEventListener('input', (e) => { state.search = e.target.value; renderLeads(); });
    $('#status-chips').addEventListener('click', (e) => {
      const chip = e.target.closest('.chip'); if (!chip) return;
      state.filterStatus = chip.dataset.status; renderChips(); renderLeads();
    });
    $('#filter-nowebsite').addEventListener('change', (e) => { state.filterNoWebsite = e.target.checked; renderLeads(); });

    // SMM leads view
    $('#smm-search').addEventListener('input', (e) => { state.smmSearch = e.target.value; renderSMM(); });
    $('#smm-chips').addEventListener('click', (e) => { const c = e.target.closest('.chip'); if (!c) return; state.smmFilter = c.dataset.smm; renderSMM(); });
    $('#smm-list').addEventListener('click', (e) => { const card = e.target.closest('.lead-card'); if (!card) return; const lead = state.leads.find((l) => l.id === card.dataset.id); if (lead) openDetail(lead, 'smm'); });
    $('#smm-scan').addEventListener('click', scanInstagram);

    // Find
    $('#find-search').addEventListener('click', doSearch);
    $('#find-keyword').addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(); });
    $('#find-location').addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(); });
    $('#find-add').addEventListener('click', addSelectedCandidates);
    $('#find-selectall').addEventListener('click', () => {
      const boxes = $$('.cand-cb:not([disabled])'); const allOn = boxes.every((b) => b.checked);
      boxes.forEach((b) => (b.checked = !allOn));
    });

    // Scan
    $('#scan-region').addEventListener('change', updateEstimate);
    $('#scan-nicheset').addEventListener('change', updateEstimate);
    $('#scan-start').addEventListener('click', startScan);
    $('#scan-stop').addEventListener('click', () => { state.scan.stop = true; toast('Stopping after current search…'); });

    // Templates
    $('#tpl-save').addEventListener('click', () => {
      TPL.saveTemplates({
        whatsapp: $('#tpl-whatsapp').value, emailSubject: $('#tpl-email-subject').value,
        emailBody: $('#tpl-email-body').value, linkedin: $('#tpl-linkedin').value,
        smmWhatsapp: $('#tpl-smm-whatsapp').value, smmEmailSubject: $('#tpl-smm-email-subject').value,
        smmEmailBody: $('#tpl-smm-email-body').value, smmLinkedin: $('#tpl-smm-linkedin').value,
      });
      toast('Templates saved');
    });
    $('#tpl-reset').addEventListener('click', () => { TPL.resetTemplates(); loadTemplatesUI(); toast('Templates reset to defaults'); });

    // Settings
    $('#set-save').addEventListener('click', () => {
      TPL.saveSettings({
        myName: $('#set-myname').value.trim(), currency: $('#set-currency').value.trim() || '€',
        demoLink: $('#set-demolink').value.trim(), countryCode: $('#set-cc').value.trim(),
        minRating: parseFloat($('#set-minrating').value) || 0, apiKey: $('#set-apikey').value.trim(),
        scanApiUrl: $('#set-scanapi').value.trim(),
      });
      refreshFindView(); refreshScanView(); loadSettingsUI(); renderDashboard(); toast('Settings saved');
    });

    // Import
    $('#csv-import').addEventListener('click', () => {
      const text = $('#csv-text').value.trim();
      if (!text) { const el = $('#import-result'); el.textContent = 'Paste some CSV text first, or upload a file.'; el.className = 'notice err'; el.hidden = false; return; }
      doImport(text);
    });
    $('#csv-file').addEventListener('change', (e) => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => doImport(String(r.result)); r.readAsText(f); });
    $('#csv-sample').addEventListener('click', () => { $('#csv-text').value = SAMPLE_CSV; toast('Sample loaded — hit Import'); });

    // Backup
    $('#export-json').addEventListener('click', async () => {
      const data = { app: 'leadflow', version: 2, exportedAt: new Date().toISOString(), leads: await DB.all() };
      CSV.download('leadflow-backup-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(data, null, 2), 'application/json');
      toast('Backup exported');
    });
    $('#import-json').addEventListener('change', (e) => {
      const f = e.target.files[0]; if (!f) return; const r = new FileReader();
      r.onload = async () => { try { const d = JSON.parse(String(r.result)); const leads = Array.isArray(d) ? d : d.leads; if (!Array.isArray(leads)) throw new Error('bad'); const n = await DB.bulkPut(leads); await reload(); toast('Restored ' + n + ' leads'); } catch (err) { toast('Invalid backup file'); } };
      r.readAsText(f);
    });
    $('#wipe').addEventListener('click', async () => { if (confirm('Delete ALL leads permanently? Export a backup first if unsure.')) { await DB.clear(); await reload(); toast('All data deleted'); } });

    // Login screen
    SYNC.onStatus(setCloudStatus);
    $('#login-signin').addEventListener('click', () => loginAction(SYNC.signIn));
    $('#login-signup').addEventListener('click', () => loginAction(SYNC.signUp));
    $('#login-pass').addEventListener('keydown', (e) => { if (e.key === 'Enter') loginAction(SYNC.signIn); });
    $('#login-offline').addEventListener('click', () => { enterApp(); toast('Using offline mode — data stays on this device'); });

    // Cloud sync (Settings)
    $('#sb-auto').addEventListener('change', (e) => { TPL.saveSettings({ autoSync: e.target.checked }); toast(e.target.checked ? 'Auto-sync on' : 'Auto-sync off'); });
    $('#sb-sync').addEventListener('click', () => doSync(false));
    $('#sb-signout').addEventListener('click', async () => { try { await SYNC.signOut(TPL.loadSettings()); } catch (e) {} await loadCloudUI(); toast('Signed out'); showLogin(); });
  }

  function registerSW() { if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {}); }

  async function init() {
    wire(); registerSW(); loadSettingsUI();
    try { await loadLeads(); } catch (e) { toast('Storage error — serve over http(s), not file://'); console.error(e); }
    // Decide login vs app (and pull from cloud if already signed in).
    resolveAuth();
  }
  document.addEventListener('DOMContentLoaded', init);
})();
