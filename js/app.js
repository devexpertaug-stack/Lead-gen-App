/* LeadFlow app controller */
(function () {
  'use strict';

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const state = {
    leads: [],
    filterStatus: 'All',
    filterNoWebsite: false,
    search: '',
    editingId: null,
    candidates: [],
    searching: false,
  };

  const STATUS_CLASS = {
    'New': 'st-New', 'Contacted': 'st-Contacted', 'Replied': 'st-Replied',
    'Demo Sent': 'st-DemoSent', 'Won': 'st-Won', 'Lost': 'st-Lost',
  };

  /* ---------- Toast ---------- */
  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 2600);
  }

  /* ---------- Navigation ---------- */
  function switchView(name) {
    $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
    $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + name));
    window.scrollTo(0, 0);
  }

  /* ---------- Rendering: stats ---------- */
  function renderStats() {
    const s = DB.stats(state.leads);
    const cards = [
      { l: 'Total', n: s.total },
      { l: 'No site', n: s.noWebsite },
      { l: 'Contacted', n: s.Contacted },
      { l: 'Replied', n: s.Replied },
      { l: 'Demo sent', n: s['Demo Sent'] },
      { l: 'Won', n: s.Won },
    ];
    $('#stats').innerHTML = cards
      .map((c) => `<div class="stat"><div class="n">${c.n}</div><div class="l">${c.l}</div></div>`)
      .join('');
  }

  /* ---------- Rendering: status filter chips ---------- */
  function renderChips() {
    const options = ['All'].concat(DB.VALID_STATUS);
    $('#status-chips').innerHTML = options
      .map((st) => `<button class="chip ${state.filterStatus === st ? 'active' : ''}" data-status="${st}">${st}</button>`)
      .join('');
  }

  /* ---------- Filtering ---------- */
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

  /* ---------- Rendering: lead list ---------- */
  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderLeads() {
    const list = filteredLeads();
    const container = $('#lead-list');
    $('#empty-leads').hidden = state.leads.length !== 0;

    if (state.leads.length === 0) { container.innerHTML = ''; return; }

    if (list.length === 0) {
      container.innerHTML = '<div class="empty"><p class="muted">No leads match these filters.</p></div>';
      return;
    }

    container.innerHTML = list.map((l) => {
      const meta = [l.niche, l.city, l.country].filter(Boolean).join(' · ');
      const badges = [];
      if (!l.website) badges.push('<span class="badge badge-nowebsite">No website</span>');
      if (l.lastChannel) badges.push(`<span class="badge badge-ch">Last: ${esc(l.lastChannel)}</span>`);
      return `
        <div class="lead-card" data-id="${l.id}">
          <div class="lead-top">
            <div>
              <div class="lead-name">${esc(l.business)}</div>
              <div class="lead-meta">${esc(meta) || '&nbsp;'}</div>
            </div>
            <span class="status-pill ${STATUS_CLASS[l.status]}">${esc(l.status)}</span>
          </div>
          ${badges.length ? `<div class="lead-badges">${badges.join('')}</div>` : ''}
        </div>`;
    }).join('');
  }

  function refresh() {
    renderStats();
    renderChips();
    renderLeads();
  }

  async function reload() {
    state.leads = await DB.all();
    refresh();
  }

  /* ---------- Modal: lead detail ---------- */
  function closeModal() { $('#modal').hidden = true; $('#modal-body').innerHTML = ''; state.editingId = null; }

  function openDetail(lead) {
    const settings = TPL.loadSettings();
    const tpl = TPL.loadTemplates();

    const waMsg = TPL.fill(tpl.whatsapp, lead, settings);
    const emailSubject = TPL.fill(tpl.emailSubject, lead, settings);
    const emailBody = TPL.fill(tpl.emailBody, lead, settings);
    const liMsg = TPL.fill(tpl.linkedin, lead, settings);

    const phoneDigits = LAUNCH.normalizePhone(lead.phone, settings.countryCode);
    const hasWa = !!phoneDigits;
    const hasEmail = !!lead.email;
    const hasLi = !!lead.linkedin_url;

    const statusOptions = DB.VALID_STATUS
      .map((st) => `<option value="${st}" ${st === lead.status ? 'selected' : ''}>${st}</option>`).join('');

    $('#modal-title').textContent = lead.business || 'Lead';
    $('#modal-body').innerHTML = `
      <div class="lead-meta" style="margin-bottom:12px;">
        ${esc([lead.niche, lead.city, lead.country].filter(Boolean).join(' · ') || 'No details')}
        ${lead.website ? `· <a href="${esc(lead.website)}" target="_blank" rel="noopener" class="muted">website</a>` : '· <b class="badge badge-nowebsite">No website</b>'}
      </div>

      <div class="launchers">
        <button class="launch launch-wa ${hasWa ? '' : 'disabled'}" data-act="wa"><span class="ic">🟢</span>WhatsApp</button>
        <button class="launch launch-em ${hasEmail ? '' : 'disabled'}" data-act="em"><span class="ic">✉️</span>Email</button>
        <button class="launch launch-li ${hasLi ? '' : 'disabled'}" data-act="li"><span class="ic">in</span>LinkedIn</button>
      </div>

      <label class="field">
        <span>Status</span>
        <select id="detail-status">${statusOptions}</select>
      </label>

      <div class="preview-label">WhatsApp preview</div>
      <div class="preview" id="prev-wa">${esc(waMsg)}</div>

      <div class="preview-label">Email preview</div>
      <div class="preview"><b>${esc(emailSubject)}</b>\n\n${esc(emailBody)}</div>

      <div class="preview-label">LinkedIn preview</div>
      <div class="preview">${esc(liMsg)}</div>

      ${lead.notes ? `<div class="preview-label">Notes</div><div class="preview">${esc(lead.notes)}</div>` : ''}

      <div class="row">
        <button class="btn btn-ghost" data-act="edit">Edit</button>
        <button class="btn btn-ghost" data-act="copy-wa">Copy WhatsApp msg</button>
        <button class="btn btn-danger" data-act="delete">Delete</button>
      </div>
    `;

    $('#modal').hidden = false;

    // Status change persists immediately.
    $('#detail-status').addEventListener('change', async (e) => {
      lead.status = e.target.value;
      await DB.put(lead);
      await reload();
      toast('Status → ' + lead.status);
    });

    async function markChannel(ch) {
      lead.lastChannel = ch;
      if (lead.status === 'New') lead.status = 'Contacted';
      await DB.put(lead);
      await reload();
    }

    $$('#modal-body [data-act]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const act = btn.dataset.act;
        if (act === 'wa') {
          if (!hasWa) return;
          LAUNCH.openUrl(LAUNCH.whatsappUrl(phoneDigits, waMsg));
          await markChannel('WhatsApp');
        } else if (act === 'em') {
          if (!hasEmail) return;
          LAUNCH.openUrl(LAUNCH.mailtoUrl(lead.email, emailSubject, emailBody));
          await markChannel('Email');
        } else if (act === 'li') {
          if (!hasLi) return;
          const ok = await LAUNCH.copyToClipboard(liMsg);
          LAUNCH.openUrl(lead.linkedin_url);
          await markChannel('LinkedIn');
          toast(ok ? 'Message copied — paste into LinkedIn' : 'Opened profile (copy failed)');
        } else if (act === 'copy-wa') {
          const ok = await LAUNCH.copyToClipboard(waMsg);
          toast(ok ? 'WhatsApp message copied' : 'Copy failed');
        } else if (act === 'edit') {
          openForm(lead);
        } else if (act === 'delete') {
          if (confirm('Delete "' + (lead.business || 'this lead') + '"?')) {
            await DB.remove(lead.id);
            closeModal();
            await reload();
            toast('Lead deleted');
          }
        }
      });
    });
  }

  /* ---------- Modal: add/edit form ---------- */
  function field(label, id, value, type, placeholder) {
    return `<label class="field"><span>${label}</span>
      <input class="input" id="${id}" type="${type || 'text'}" value="${esc(value)}" placeholder="${esc(placeholder || '')}" /></label>`;
  }

  function openForm(lead) {
    lead = lead || {};
    state.editingId = lead.id || null;
    $('#modal-title').textContent = lead.id ? 'Edit lead' : 'Add lead';
    const statusOptions = DB.VALID_STATUS
      .map((st) => `<option value="${st}" ${st === (lead.status || 'New') ? 'selected' : ''}>${st}</option>`).join('');

    $('#modal-body').innerHTML = `
      ${field('Business name *', 'f-business', lead.business, 'text', 'e.g. Bella Salon')}
      <div class="grid-2">
        ${field('Niche / category', 'f-niche', lead.niche, 'text', 'e.g. Hair Salon')}
        ${field('City', 'f-city', lead.city, 'text', 'e.g. Lisbon')}
      </div>
      <div class="grid-2">
        ${field('Country', 'f-country', lead.country, 'text', 'e.g. PT')}
        ${field('Contact person', 'f-contact', lead.contactName, 'text', 'e.g. Maria')}
      </div>
      <div class="grid-2">
        ${field('Phone (intl, digits)', 'f-phone', lead.phone, 'tel', '351912345678')}
        ${field('Email', 'f-email', lead.email, 'email', 'hello@business.com')}
      </div>
      ${field('Website (leave blank if none)', 'f-website', lead.website, 'text', 'https://…')}
      ${field('LinkedIn URL', 'f-linkedin', lead.linkedin_url, 'text', 'https://linkedin.com/in/…')}
      <label class="field"><span>Status</span><select id="f-status">${statusOptions}</select></label>
      <label class="field"><span>Notes</span><textarea id="f-notes" rows="3">${esc(lead.notes || '')}</textarea></label>
      <div class="row">
        <button class="btn btn-primary" id="f-save">${lead.id ? 'Save changes' : 'Add lead'}</button>
        <button class="btn btn-ghost" id="f-cancel">Cancel</button>
      </div>
    `;
    $('#modal').hidden = false;

    $('#f-cancel').addEventListener('click', closeModal);
    $('#f-save').addEventListener('click', async () => {
      const business = $('#f-business').value.trim();
      if (!business) { toast('Business name is required'); return; }
      const rec = {
        id: lead.id,
        createdAt: lead.createdAt,
        business,
        niche: $('#f-niche').value,
        city: $('#f-city').value,
        country: $('#f-country').value,
        contactName: $('#f-contact').value,
        phone: $('#f-phone').value,
        email: $('#f-email').value,
        website: $('#f-website').value,
        linkedin_url: $('#f-linkedin').value,
        status: $('#f-status').value,
        notes: $('#f-notes').value,
        lastChannel: lead.lastChannel,
      };
      await DB.put(rec);
      closeModal();
      await reload();
      toast(lead.id ? 'Lead updated' : 'Lead added');
    });
  }

  /* ---------- Templates view ---------- */
  function loadTemplatesUI() {
    const t = TPL.loadTemplates();
    $('#tpl-whatsapp').value = t.whatsapp;
    $('#tpl-email-subject').value = t.emailSubject;
    $('#tpl-email-body').value = t.emailBody;
    $('#tpl-linkedin').value = t.linkedin;
  }

  /* ---------- Settings view ---------- */
  function loadSettingsUI() {
    const s = TPL.loadSettings();
    $('#set-myname').value = s.myName;
    $('#set-demolink').value = s.demoLink;
    $('#set-cc').value = s.countryCode;
    $('#set-apikey').value = s.apiKey || '';
  }

  /* ---------- Find view (Google Places) ---------- */
  function refreshFindView() {
    const hasKey = !!TPL.loadSettings().apiKey;
    $('#find-nokey').hidden = hasKey;
  }

  function candidateExists(cand) {
    return state.leads.some((l) =>
      (cand.placeId && l.placeId === cand.placeId) ||
      (l.business && l.business.toLowerCase() === cand.business.toLowerCase() &&
        (l.city || '').toLowerCase() === (cand.city || '').toLowerCase())
    );
  }

  function renderCandidates() {
    const container = $('#find-results');
    const actions = $('#find-actions');
    if (state.candidates.length === 0) {
      container.innerHTML = '';
      actions.hidden = true;
      return;
    }
    actions.hidden = false;
    container.innerHTML = state.candidates.map((c, i) => {
      const dup = candidateExists(c);
      const meta = [c.notes, c._rating ? '★ ' + c._rating : ''].filter(Boolean).join(' · ');
      const badges = [];
      if (!c.website) badges.push('<span class="badge badge-nowebsite">No website</span>');
      if (c.phone) badges.push('<span class="badge badge-ch">📞 ' + esc(c.phone) + '</span>');
      if (dup) badges.push('<span class="badge badge-ch">Already added</span>');
      return `
        <label class="lead-card" style="cursor:pointer;display:flex;gap:12px;align-items:flex-start;">
          <input type="checkbox" class="cand-cb" data-i="${i}" ${dup ? 'disabled' : 'checked'} style="width:20px;height:20px;margin-top:3px;flex:0 0 auto;" />
          <div style="flex:1;min-width:0;">
            <div class="lead-name">${esc(c.business)}</div>
            <div class="lead-meta">${esc(meta) || '&nbsp;'}</div>
            <div class="lead-badges">${badges.join('')}</div>
          </div>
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

    state.searching = true;
    const statusEl = $('#find-status');
    statusEl.textContent = 'Searching Google Places…';
    $('#find-search').disabled = true;
    try {
      const results = await FINDER.search({ keyword, location, apiKey: settings.apiKey, max: 20 });
      state.candidates = results;
      renderCandidates();
      const noSite = results.filter((r) => !r.website).length;
      statusEl.textContent = results.length
        ? `Found ${results.length} · ${noSite} without a website`
        : 'No results — try a broader keyword or different city.';
    } catch (err) {
      console.error(err);
      state.candidates = [];
      renderCandidates();
      statusEl.textContent = '';
      toast('Search failed: ' + (err && err.message ? err.message : 'check API key & enabled APIs'));
    } finally {
      state.searching = false;
      $('#find-search').disabled = false;
    }
  }

  async function addSelectedCandidates() {
    const checked = $$('.cand-cb:checked').map((cb) => state.candidates[parseInt(cb.dataset.i, 10)]);
    const toAdd = checked.filter((c) => c && !candidateExists(c));
    if (toAdd.length === 0) { toast('Nothing new selected'); return; }
    const n = await DB.bulkPut(toAdd);
    await reload();
    toast(`Added ${n} lead${n === 1 ? '' : 's'} to your dashboard`);
    // Re-render candidates so added ones show as "Already added".
    renderCandidates();
    switchView('leads');
  }

  /* ---------- Import ---------- */
  async function doImport(text) {
    const res = CSV.toLeads(text);
    if (res.leads.length === 0) {
      showImportResult('No valid rows found. Make sure the first row is a header and there is a "business" column.', 'err');
      return;
    }
    const n = await DB.bulkPut(res.leads);
    await reload();
    let msg = `Imported ${n} lead${n === 1 ? '' : 's'}.`;
    if (res.skipped) msg += ` Skipped ${res.skipped} row(s) with no business name.`;
    showImportResult(msg, 'ok');
    toast(msg);
  }

  function showImportResult(msg, kind) {
    const el = $('#import-result');
    el.textContent = msg;
    el.className = 'notice ' + (kind || '');
    el.hidden = false;
  }

  const SAMPLE_CSV = `business,niche,city,country,phone,email,website,linkedin_url,notes
Bella Hair Studio,Hair Salon,Lisbon,PT,351912000001,,,,"Busy on Instagram, no site"
Trattoria Nonna,Restaurant,Porto,PT,351912000002,info@trattorianonna.pt,,,"Only a Facebook page"
BrightSmile Dental,Dental Clinic,Madrid,ES,34600000003,,https://brightsmile.es,,"Has old site"
Krüger Fitness,Gym,Berlin,DE,4915100000004,kontakt@kruegerfit.de,,https://linkedin.com/company/kruegerfit,"Strict market — email opt-in"
Le Petit Café,Cafe,Lyon,FR,33600000005,,,,"No online presence"
GreenThumb Landscaping,Landscaping,Dublin,IE,353830000006,hello@greenthumb.ie,,,"Wants more local leads"`;

  /* ---------- Event wiring ---------- */
  function wire() {
    // Tabs
    $$('.tab').forEach((b) => b.addEventListener('click', () => {
      switchView(b.dataset.view);
      if (b.dataset.view === 'templates') loadTemplatesUI();
      if (b.dataset.view === 'settings') loadSettingsUI();
      if (b.dataset.view === 'find') refreshFindView();
    }));

    // Find (Google Places)
    $('#find-search').addEventListener('click', doSearch);
    $('#find-keyword').addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(); });
    $('#find-location').addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(); });
    $('#find-add').addEventListener('click', addSelectedCandidates);
    $('#find-selectall').addEventListener('click', () => {
      const boxes = $$('.cand-cb:not([disabled])');
      const allOn = boxes.every((b) => b.checked);
      boxes.forEach((b) => (b.checked = !allOn));
    });

    // Add lead
    $('#btn-add').addEventListener('click', () => openForm());

    // Modal close
    $('#modal-close').addEventListener('click', closeModal);
    $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });

    // Lead card click
    $('#lead-list').addEventListener('click', (e) => {
      const card = e.target.closest('.lead-card');
      if (!card) return;
      const lead = state.leads.find((l) => l.id === card.dataset.id);
      if (lead) openDetail(lead);
    });

    // Filters
    $('#search').addEventListener('input', (e) => { state.search = e.target.value; renderLeads(); });
    $('#status-chips').addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip) return;
      state.filterStatus = chip.dataset.status;
      renderChips(); renderLeads();
    });
    $('#filter-nowebsite').addEventListener('change', (e) => {
      state.filterNoWebsite = e.target.checked; renderLeads();
    });

    // Templates
    $('#tpl-save').addEventListener('click', () => {
      TPL.saveTemplates({
        whatsapp: $('#tpl-whatsapp').value,
        emailSubject: $('#tpl-email-subject').value,
        emailBody: $('#tpl-email-body').value,
        linkedin: $('#tpl-linkedin').value,
      });
      toast('Templates saved');
    });
    $('#tpl-reset').addEventListener('click', () => {
      TPL.resetTemplates(); loadTemplatesUI(); toast('Templates reset to defaults');
    });

    // Settings
    $('#set-save').addEventListener('click', () => {
      TPL.saveSettings({
        myName: $('#set-myname').value.trim(),
        demoLink: $('#set-demolink').value.trim(),
        countryCode: $('#set-cc').value.trim(),
        apiKey: $('#set-apikey').value.trim(),
      });
      refreshFindView();
      toast('Settings saved');
    });

    // Import
    $('#csv-import').addEventListener('click', () => {
      const text = $('#csv-text').value.trim();
      if (!text) { showImportResult('Paste some CSV text first, or upload a file.', 'err'); return; }
      doImport(text);
    });
    $('#csv-file').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => doImport(String(reader.result));
      reader.readAsText(file);
    });
    $('#csv-sample').addEventListener('click', () => { $('#csv-text').value = SAMPLE_CSV; toast('Sample loaded — hit Import'); });

    // Backup / restore
    $('#export-json').addEventListener('click', async () => {
      const data = { app: 'leadflow', version: 1, exportedAt: new Date().toISOString(), leads: await DB.all() };
      CSV.download('leadflow-backup-' + new Date().toISOString().slice(0, 10) + '.json',
        JSON.stringify(data, null, 2), 'application/json');
      toast('Backup exported');
    });
    $('#import-json').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const data = JSON.parse(String(reader.result));
          const leads = Array.isArray(data) ? data : data.leads;
          if (!Array.isArray(leads)) throw new Error('bad format');
          const n = await DB.bulkPut(leads);
          await reload();
          toast('Restored ' + n + ' leads');
        } catch (err) { toast('Invalid backup file'); }
      };
      reader.readAsText(file);
    });
    $('#wipe').addEventListener('click', async () => {
      if (confirm('Delete ALL leads permanently? Export a backup first if unsure.')) {
        await DB.clear(); await reload(); toast('All data deleted');
      }
    });
  }

  /* ---------- Service worker ---------- */
  function registerSW() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(() => { /* offline SW optional */ });
    }
  }

  /* ---------- Boot ---------- */
  async function init() {
    wire();
    registerSW();
    try {
      await reload();
    } catch (e) {
      toast('Storage error — check browser settings');
      console.error(e);
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
