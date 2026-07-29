/* LeadFlow data layer — IndexedDB wrapper (no dependencies) */
(function (global) {
  const DB_NAME = 'leadflow';
  const DB_VERSION = 1;
  const STORE = 'leads';

  let _db = null;

  function open() {
    return new Promise((resolve, reject) => {
      if (_db) return resolve(_db);
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: 'id' });
          store.createIndex('status', 'status', { unique: false });
          store.createIndex('niche', 'niche', { unique: false });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
      };
      req.onsuccess = () => { _db = req.result; resolve(_db); };
      req.onerror = () => reject(req.error);
    });
  }

  function tx(mode) {
    return open().then((db) => db.transaction(STORE, mode).objectStore(STORE));
  }

  function uid() {
    return 'ld_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  const VALID_STATUS = ['New', 'Contacted', 'Replied', 'Demo Sent', 'Won', 'Lost'];

  function normalize(lead) {
    const now = Date.now();
    return {
      id: lead.id || uid(),
      placeId: (lead.placeId || '').trim(),
      business: (lead.business || '').trim(),
      niche: (lead.niche || '').trim(),
      city: (lead.city || '').trim(),
      country: (lead.country || '').trim(),
      phone: (lead.phone || '').trim(),
      email: (lead.email || '').trim(),
      website: (lead.website || '').trim(),
      linkedin_url: (lead.linkedin_url || '').trim(),
      contactName: (lead.contactName || '').trim(),
      notes: (lead.notes || '').trim(),
      status: VALID_STATUS.includes(lead.status) ? lead.status : 'New',
      lastChannel: lead.lastChannel || '',
      offerAmount: Number(lead.offerAmount) || 0,
      dealValue: Number(lead.dealValue) || 0,
      rating: lead.rating != null && lead.rating !== '' ? Number(lead.rating) : null,
      reviews: lead.reviews != null && lead.reviews !== '' ? Number(lead.reviews) : null,
      instagram: (lead.instagram || '').trim().replace(/^@/, ''),
      followers: lead.followers != null && lead.followers !== '' && !isNaN(Number(lead.followers)) ? Number(lead.followers) : 0,
      lastPost: (lead.lastPost || '').trim(),
      score: lead.score != null && lead.score !== '' && !isNaN(Number(lead.score)) ? Number(lead.score) : 0,
      category: (lead.category || '').trim(),
      deleted: !!lead.deleted,
      createdAt: lead.createdAt || now,
      updatedAt: now,
    };
  }

  const DB = {
    STORE, VALID_STATUS,

    // Every record including tombstones (deleted:true) — used by sync/backup.
    async allRaw() {
      const store = await tx('readonly');
      return new Promise((resolve, reject) => {
        const out = [];
        const req = store.openCursor();
        req.onsuccess = (e) => {
          const cur = e.target.result;
          if (cur) { out.push(cur.value); cur.continue(); }
          else resolve(out.sort((a, b) => b.updatedAt - a.updatedAt));
        };
        req.onerror = () => reject(req.error);
      });
    },

    // Active leads only (tombstones hidden) — used by the app UI.
    async all() {
      const rows = await this.allRaw();
      return rows.filter((l) => !l.deleted);
    },

    async get(id) {
      const store = await tx('readonly');
      return new Promise((resolve, reject) => {
        const req = store.get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    },

    async put(lead) {
      const rec = normalize(lead);
      const store = await tx('readwrite');
      return new Promise((resolve, reject) => {
        const req = store.put(rec);
        req.onsuccess = () => resolve(rec);
        req.onerror = () => reject(req.error);
      });
    },

    async bulkPut(leads) {
      const store = await tx('readwrite');
      return new Promise((resolve, reject) => {
        let n = 0;
        leads.forEach((l) => {
          const req = store.put(normalize(l));
          req.onsuccess = () => { n++; };
        });
        store.transaction.oncomplete = () => resolve(n);
        store.transaction.onerror = () => reject(store.transaction.error);
      });
    },

    // Write records exactly as given (preserving updatedAt) — used for leads
    // pulled from the cloud so last-write-wins comparisons stay correct.
    async bulkPutRaw(leads) {
      const store = await tx('readwrite');
      return new Promise((resolve, reject) => {
        let n = 0;
        leads.forEach((l) => {
          if (!l || !l.id) return;
          const req = store.put(l);
          req.onsuccess = () => { n++; };
        });
        store.transaction.oncomplete = () => resolve(n);
        store.transaction.onerror = () => reject(store.transaction.error);
      });
    },

    // Soft-delete: mark as a tombstone so the deletion syncs to other devices.
    async softDelete(id) {
      const lead = await this.get(id);
      if (!lead) return false;
      lead.deleted = true;
      await this.put(lead); // put() sets updatedAt=now, keeping deleted=true
      return true;
    },

    async softDeleteMany(ids) {
      let n = 0;
      for (const id of ids) { if (await this.softDelete(id)) n++; }
      return n;
    },

    // Hard delete (local only, not synced).
    async remove(id) {
      const store = await tx('readwrite');
      return new Promise((resolve, reject) => {
        const req = store.delete(id);
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
      });
    },

    async clear() {
      const store = await tx('readwrite');
      return new Promise((resolve, reject) => {
        const req = store.clear();
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
      });
    },

    stats(leads) {
      const s = {
        total: leads.length, noWebsite: 0,
        pipelineValue: 0, revenue: 0, openDeals: 0, avgDeal: 0, winRate: 0,
      };
      VALID_STATUS.forEach((st) => (s[st] = 0));
      const openStatuses = ['Contacted', 'Replied', 'Demo Sent'];
      leads.forEach((l) => {
        s[l.status] = (s[l.status] || 0) + 1;
        if (!l.website) s.noWebsite++;
        if (openStatuses.includes(l.status)) {
          s.pipelineValue += l.offerAmount || 0;
          s.openDeals++;
        }
        if (l.status === 'Won') s.revenue += l.dealValue || 0;
      });
      s.avgDeal = s.Won ? Math.round(s.revenue / s.Won) : 0;
      const decided = s.Won + s.Lost;
      s.winRate = decided ? Math.round((s.Won / decided) * 100) : 0;
      return s;
    },
  };

  global.DB = DB;
})(window);
