  /* =====================================================================
     SHARED: ONE Trusted Types policy + ONE setHTML() for the whole script
     ===================================================================== */
  let HUB_TT = null;
  try {
    if (window.trustedTypes && window.trustedTypes.createPolicy) {
      HUB_TT = window.trustedTypes.createPolicy('sxw2TomHub', { createHTML: s => s });
    }
  } catch (e) { console.warn('[TOM Hub] Trusted Types policy not created:', e); HUB_TT = null; }
  function setHTML(el, html) { el.innerHTML = HUB_TT ? HUB_TT.createHTML(html) : html; }

  // Namespaced settings store: hubStore('otd_').get('target') reads 'otd_target'
  function hubStore(prefix) {
    return {
      get: (k, d) => { try { return typeof GM_getValue === 'function' ? GM_getValue(prefix + k, d) : d; } catch (e) { return d; } },
      set: (k, v) => { try { if (typeof GM_setValue === 'function') GM_setValue(prefix + k, v); } catch (e) { /* ignore */ } }
    };
  }

