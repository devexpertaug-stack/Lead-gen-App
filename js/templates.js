/* LeadFlow message templates + variable substitution (no dependencies) */
(function (global) {
  const LS_KEY = 'leadflow_templates';
  const SET_KEY = 'leadflow_settings';

  // Honest, specific, value-first defaults. Lead with the free demo — never pose as a customer.
  const DEFAULTS = {
    whatsapp:
      "Hi {business} 👋 I'm {my_name}, a web developer. I was looking up {niche} in {city} and noticed you don't have a website yet — so I built you a quick free demo to show what it could look like: {demo_link}\n\nNo cost, no obligation. If you like it, I can have the full site live within 48 hours. Happy to tweak the demo to match your style — want me to?",
    emailSubject: "A free website demo I made for {business}",
    emailBody:
      "Hi {business} team,\n\nI'm {my_name}, a freelance web developer. While searching for {niche} in {city}, I noticed you don't have a website (or it's hard to find online) — so I went ahead and built a quick demo to show what one could look like for you:\n\n{demo_link}\n\nIt's free and there's no obligation. If it's useful, I can deliver the full, polished site within 48 hours and tailor it to your brand.\n\nIf you'd rather I didn't follow up, just reply \"no thanks\" and I won't contact you again.\n\nBest,\n{my_name}",
    linkedin:
      "Hi {name}, I'm {my_name}, a web developer. I came across {business} and noticed there's no website yet. I actually put together a quick free demo for you: {demo_link}. If it's helpful I can have the full site live in 48 hours — no obligation either way. Would you like me to tailor it?",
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
    try {
      return Object.assign(
        { myName: '', demoLink: '', countryCode: '' },
        JSON.parse(localStorage.getItem(SET_KEY)) || {}
      );
    } catch (e) { return { myName: '', demoLink: '', countryCode: '' }; }
  }

  function saveSettings(s) {
    localStorage.setItem(SET_KEY, JSON.stringify(s));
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
