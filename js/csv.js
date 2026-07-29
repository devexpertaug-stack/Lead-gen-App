/* LeadFlow CSV parser + JSON backup helpers (no dependencies) */
(function (global) {
  // Robust CSV parser: handles quoted fields, embedded commas, quotes, and newlines.
  function parse(text) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    const s = text.replace(/\r\n?/g, '\n');

    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (inQuotes) {
        if (c === '"') {
          if (s[i + 1] === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else field += c;
      } else {
        if (c === '"') inQuotes = true;
        else if (c === ',') { row.push(field); field = ''; }
        else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
        else field += c;
      }
    }
    // last field/row
    if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
    return rows.filter((r) => r.some((c) => c.trim() !== ''));
  }

  // Map known column aliases to lead fields.
  const ALIASES = {
    business: ['business', 'name', 'business name', 'company', 'title'],
    niche: ['niche', 'type', 'industry'],
    city: ['city', 'town', 'locality'],
    country: ['country', 'country code'],
    phone: ['phone', 'phone number', 'mobile', 'whatsapp', 'tel', 'telephone'],
    email: ['email', 'e-mail', 'mail'],
    website: ['website', 'site', 'url', 'web'],
    linkedin_url: ['linkedin_url', 'linkedin', 'linkedin url'],
    contactName: ['contactname', 'contact', 'contact name', 'owner', 'person'],
    notes: ['notes', 'note', 'comment', 'comments', 'address'],
    // SMM lead-scorer output columns
    instagram: ['instagram', 'instagram_handle', 'ig', 'insta', 'instagram url'],
    followers: ['followers', 'follower count', 'followers count'],
    lastPost: ['last post', 'lastpost', 'last_post'],
    score: ['score', 'lead score'],
    category: ['category', 'segment'],
    rating: ['rating', 'google rating', 'stars', 'review score'],
  };

  function resolveHeader(h) {
    const key = h.trim().toLowerCase();
    for (const field in ALIASES) {
      if (ALIASES[field].includes(key)) return field;
    }
    return null;
  }

  // Returns { leads: [...], skipped: n, columns: [...] }
  function toLeads(text) {
    const rows = parse(text);
    if (rows.length === 0) return { leads: [], skipped: 0, columns: [] };

    const header = rows[0].map(resolveHeader);
    const columns = rows[0];
    const leads = [];
    let skipped = 0;

    for (let r = 1; r < rows.length; r++) {
      const cells = rows[r];
      const obj = {};
      header.forEach((field, idx) => {
        if (field) obj[field] = (cells[idx] || '').trim();
      });
      if (!obj.business) { skipped++; continue; }
      leads.push(obj);
    }
    return { leads, skipped, columns };
  }

  function download(filename, content, mime) {
    const blob = new Blob([content], { type: mime || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  global.CSV = { parse, toLeads, download };
})(window);
