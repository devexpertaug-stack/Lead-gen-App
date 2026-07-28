/* LeadFlow outreach launchers — WhatsApp / Email / LinkedIn (manual send) */
(function (global) {
  // Normalize a phone into digits-only international format for wa.me.
  // Returns '' if it can't produce something usable.
  function normalizePhone(raw, countryCode) {
    if (!raw) return '';
    let p = String(raw).trim();
    const hadPlus = p.trim().startsWith('+');
    let digits = p.replace(/\D/g, '');
    if (!digits) return '';
    // Drop international access prefix "00".
    if (digits.startsWith('00')) digits = digits.slice(2);
    // If not clearly international and we have a default country code, prepend it.
    // Heuristic: short numbers or numbers starting with a trunk '0' are treated as local.
    const cc = (countryCode || '').replace(/\D/g, '');
    if (!hadPlus && cc) {
      if (p.replace(/\D/g, '').startsWith('0')) {
        digits = cc + digits.replace(/^0+/, '');
      } else if (digits.length <= 10) {
        // Looks local (no country code) — prepend default.
        if (!digits.startsWith(cc)) digits = cc + digits.replace(/^0+/, '');
      }
    }
    return digits;
  }

  function whatsappUrl(phoneDigits, message) {
    return 'https://wa.me/' + phoneDigits + '?text=' + encodeURIComponent(message);
  }

  function mailtoUrl(email, subject, body) {
    return (
      'mailto:' + encodeURIComponent(email) +
      '?subject=' + encodeURIComponent(subject) +
      '&body=' + encodeURIComponent(body)
    );
  }

  // Open a URL in a new tab/app. Uses an anchor to be friendly to mobile app handoff.
  function openUrl(url) {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  async function copyToClipboard(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) { /* fall through */ }
    // Fallback for older / insecure contexts.
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus(); ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  global.LAUNCH = { normalizePhone, whatsappUrl, mailtoUrl, openUrl, copyToClipboard };
})(window);
