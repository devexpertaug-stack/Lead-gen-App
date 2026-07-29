/* LeadFlow message templates + variable substitution (no dependencies) */
(function (global) {
  const LS_KEY = 'leadflow_templates';
  const SET_KEY = 'leadflow_settings';

  // Honest, specific, value-first defaults. Lead with the free demo — never pose as a customer.
  // Honest, question-led HOOKS — not a direct pitch. They open a conversation
  // and invite the "no, we don't have a site" reply, without pretending to be
  // a customer. Follow up with the free demo once they respond.
  const DEFAULTS = {
    whatsapp:
      "Hi {business} 👋 I'm {my_name} — I build websites + online booking for {niche} in {city}. I went looking for your site to check your services and couldn't find one. Do you not have a website yet, or did I just miss it?",
    emailSubject: "Quick question about {business}'s website",
    emailBody:
      "Hi {business} team,\n\nI'm {my_name}, a web developer working with {niche} in {city}. I tried to look up your services online and couldn't find a website — do you have one, or is that still on the to-do list?\n\nI ask because I help businesses like yours get online (and take bookings/enquiries directly). If it'd be useful, I'm happy to put together a free demo of what a site could look like for you — no cost, no obligation.\n\nIf you'd prefer I don't follow up, just reply \"no thanks\" and I won't contact you again.\n\nBest,\n{my_name}",
    linkedin:
      "Hi {name}, I'm {my_name} — I design websites for {niche} in {city}. I came across {business} and couldn't find a website for it. Is getting online something you've been meaning to sort out? Happy to share a free demo if it'd help — no obligation.",

    // Social-media-management hooks (used from the SMM tab). Honest, question-led.
    smmWhatsapp:
      "Hi {business} 👋 I'm {my_name} — I manage Instagram for {niche} in {city}. I had a look at your page and noticed the posting's gone a bit quiet lately. Keeping socials consistent is a grind when you're busy running the place — is that something you'd want off your plate? Happy to send a couple of post ideas so you can see what I'd do.",
    smmEmailSubject: "Your Instagram — a quick idea for {business}",
    smmEmailBody:
      "Hi {business} team,\n\nI'm {my_name}, I manage social media for {niche} in {city}. I had a look at your Instagram and noticed the posting has slowed down recently — completely normal when you're busy running the business.\n\nThat's the part I take off people's plates: consistent posts, replies and steady growth, done for you. If it'd help, I can put together a short sample plan (a few post ideas tailored to you) so you can see what it'd look like — no cost or obligation.\n\nIf you'd rather I didn't follow up, just reply \"no thanks\".\n\nBest,\n{my_name}",
    smmLinkedin:
      "Hi {name}, I'm {my_name} — I manage Instagram for {niche} in {city}. I noticed {business}'s page has gone quiet lately. Is keeping it active something you'd want handled for you? Happy to share a few post ideas — no obligation.",
  };

  function loadTemplates() {
    try {
      const saved = JSON.parse(localStorage.getItem(LS_KEY));
      return Object.assign({}, DEFAULTS, saved || {});
    } catch (e) { return Object.assign({}, DEFAULTS); }
  }

  function saveTemplates(t) {
    localStorage.setItem(LS_KEY, JSON.stringify(t));
  }

  function resetTemplates() {
    localStorage.removeItem(LS_KEY);
    return Object.assign({}, DEFAULTS);
  }

  function loadSettings() {
    const cfg = (typeof window !== 'undefined' && window.LF_CONFIG) || {};
    const defs = {
      myName: '', demoLink: '', countryCode: '', apiKey: '', currency: '€', minRating: 4,
      supabaseUrl: '', supabaseKey: '', autoSync: true, scanApiUrl: '',
    };
    let s;
    try { s = Object.assign(defs, JSON.parse(localStorage.getItem(SET_KEY)) || {}); }
    catch (e) { s = Object.assign({}, defs); }
    // Centralized Supabase config always wins when the user hasn't overridden it.
    if (!s.supabaseUrl && cfg.SUPABASE_URL) s.supabaseUrl = cfg.SUPABASE_URL;
    if (!s.supabaseKey && cfg.SUPABASE_ANON_KEY) s.supabaseKey = cfg.SUPABASE_ANON_KEY;
    if (!s.scanApiUrl && cfg.SCAN_API_URL) s.scanApiUrl = cfg.SCAN_API_URL;
    return s;
  }

  // Merge partial updates so saving one section never wipes another.
  function saveSettings(patch) {
    const merged = Object.assign(loadSettings(), patch || {});
    localStorage.setItem(SET_KEY, JSON.stringify(merged));
    return merged;
  }

  // Fill {vars}. Falls back to sensible generic terms so a message never has empty holes.
  function fill(template, lead, settings) {
    const s = settings || loadSettings();
    const map = {
      business: lead.business || 'there',
      name: lead.contactName || lead.business || 'there',
      niche: (lead.niche || 'businesses like yours').toLowerCase(),
      city: lead.city || 'your area',
      demo_link: buildDemoLink(lead, s),
      my_name: s.myName || 'me',
      instagram: lead.instagram || '',
      followers: (lead.followers != null && lead.followers !== '') ? lead.followers : '',
      last_post: lead.lastPost || '',
    };
    return String(template || '').replace(/\{(\w+)\}/g, (m, key) =>
      Object.prototype.hasOwnProperty.call(map, key) ? map[key] : m
    );
  }

  function slug(str) {
    return String(str || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  function buildDemoLink(lead, s) {
    const base = (s && s.demoLink) || '';
    if (!base) return '[your demo link]';
    if (!lead.business) return base;
    const sep = base.endsWith('/') ? '' : '/';
    return base + sep + slug(lead.business);
  }

  global.TPL = {
    DEFAULTS, loadTemplates, saveTemplates, resetTemplates,
    loadSettings, saveSettings, fill, buildDemoLink,
  };
})(window);
