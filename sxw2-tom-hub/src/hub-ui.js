  /* =====================================================================
     HUB UI
     ===================================================================== */
  const hub = hubStore('hub_');
  const INK = '#1f2937';
  let shell = null, view = null, crumbs = null, backBtn = null, homeBtn = null;
  const mounted = {};          // report id -> container (kept for the session)
  let current = { page: 'home' };

  const hubCss = `
#tomhub-panel{position:fixed;top:0;right:0;bottom:0;width:min(1240px,99vw);background:#fff;z-index:2147483647;box-shadow:-4px 0 18px rgba(0,0,0,.25);font:13px Segoe UI,Arial,sans-serif;color:#1f2937;display:flex;flex-direction:column}
#tomhub-panel .th-bar{position:relative;z-index:5;flex:0 0 auto;display:flex;align-items:center;gap:8px;padding:8px 12px;background:#bfdbfe;border-bottom:3px solid #2563eb}
#tomhub-panel .th-bar button{font:13px Segoe UI,Arial,sans-serif;padding:5px 10px;border:1px solid #2563eb;background:#fff;color:#1f2937;border-radius:4px;cursor:pointer}
#tomhub-panel .th-crumbs{flex:1;font-weight:600}
#tomhub-panel .th-crumbs a{color:#1d4ed8;cursor:pointer;text-decoration:underline}
#tomhub-panel .th-view{flex:1 1 auto;position:relative;z-index:1;min-height:0;overflow:hidden;contain:layout paint}
#tomhub-panel .th-page{position:absolute;inset:0;overflow:auto;padding:24px}
#tomhub-panel .th-tiles{display:flex;gap:18px;flex-wrap:wrap}
#tomhub-panel .th-tile{flex:1;min-width:220px;padding:28px 20px;border-radius:8px;cursor:pointer;text-align:center;color:#1f2937}
#tomhub-panel .th-card{border:1px solid #d1d5db;border-left:6px solid #2563eb;border-radius:6px;padding:14px 16px;margin:0 0 12px;cursor:pointer;background:#fff;max-width:720px}
#tomhub-panel .th-card:hover,#tomhub-panel .th-tile:hover{filter:brightness(.96)}
#tomhub-panel .th-wall{position:absolute;top:0;left:0;right:0;min-height:100%;overflow:hidden;font-size:26px;line-height:58px;letter-spacing:22px;word-break:break-all;opacity:.10;pointer-events:none;user-select:none;padding:10px;transform:rotate(-4deg) scale(1.15);transform-origin:center top}
#tomhub-panel .th-home{position:relative;z-index:1}
#tomhub-panel .th-hero{border-radius:12px;padding:22px 24px 0;margin-bottom:20px;background:linear-gradient(135deg,#bfdbfe 0%,#fde68a 55%,#bbf7d0 100%);border:2px solid #2563eb;box-shadow:0 4px 14px rgba(0,0,0,.12);overflow:hidden}
#tomhub-panel .th-road{position:relative;height:42px;margin:16px -24px 0;background:#374151;border-top:3px solid #9ca3af;overflow:hidden}
#tomhub-panel .th-road:after{content:'';position:absolute;left:0;right:0;top:19px;border-top:4px dashed #fde68a}
#tomhub-panel .th-drive{position:absolute;top:2px;font-size:28px;animation:thDrive 9s linear infinite;z-index:1}
#tomhub-panel .th-drive.d2{animation-delay:-3s}
#tomhub-panel .th-drive.d3{animation-delay:-6s}
@keyframes thDrive{from{left:100%}to{left:-60px}}   /* emoji trucks face left, so they drive right-to-left */
#tomhub-panel .th-tile{transition:transform .15s ease,box-shadow .15s ease;box-shadow:0 3px 10px rgba(0,0,0,.10)}
#tomhub-panel .th-tile:hover{transform:translateY(-4px) scale(1.02);box-shadow:0 8px 20px rgba(0,0,0,.18)}
#tomhub-panel .th-sec{max-width:720px;margin:18px 0 10px;padding:6px 10px;font-weight:700;font-size:14px;color:#1f2937}
#tomhub-panel .th-empty{border:1px dashed #9ca3af;border-radius:6px;padding:18px;color:#4b5563;max-width:720px;background:#f9fafb}`;

  function addHubStyle() {
    if (document.getElementById('tomhub-style')) return;
    const st = document.createElement('style'); st.id = 'tomhub-style'; st.textContent = hubCss;
    (document.head || document.documentElement).appendChild(st);
  }
  const hesc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const byId = id => REPORTS.find(r => r.id === id);
  const reportsIn = p => REPORTS.filter(r => r.pillar === p);

  // Inline styles for the hub's Back / Home buttons so a report's own style sheet can never restyle or hide them
  const NAVBTN = 'display:inline-block;position:relative;z-index:6;font:600 13px Segoe UI,Arial,sans-serif;padding:6px 14px;margin:0;' +
    'border:2px solid #2563eb;background:#ffffff;color:#1f2937;border-radius:4px;cursor:pointer;opacity:1;line-height:1.2;';

  function buildShell() {
    addHubStyle();
    shell = document.createElement('div'); shell.id = 'tomhub-panel';
    setHTML(shell, '<div class="th-bar"><button type="button" id="th-back" style="' + NAVBTN + '">\u2190 Back</button><button type="button" id="th-home" style="' + NAVBTN + '">\uD83C\uDFE0 Home</button>' +
      '<div class="th-crumbs" id="th-crumbs"></div><button type="button" id="th-close" title="Close (Esc)">\u2715</button></div><div class="th-view" id="th-view"></div>');
    document.body.appendChild(shell);
    view = shell.querySelector('#th-view'); crumbs = shell.querySelector('#th-crumbs');
    backBtn = shell.querySelector('#th-back'); homeBtn = shell.querySelector('#th-home');
    shell.querySelector('#th-close').addEventListener('click', closeHub);
    homeBtn.addEventListener('click', () => go({ page: 'home' }));
    backBtn.addEventListener('click', () => { if (current.page === 'report') go({ page: 'pillar', pillar: byId(current.id).pillar }); else go({ page: 'home' }); });
    const nav = document.createElement('div'); nav.className = 'th-page'; nav.id = 'th-nav'; view.appendChild(nav);
  }

  function showOnly(el) { [...view.children].forEach(c => { c.style.display = c === el ? 'block' : 'none'; }); view.scrollTop = 0; view.scrollLeft = 0; shell.scrollTop = 0; }

  function setCrumbs(parts) {
    setHTML(crumbs, parts.map((p, i) => i < parts.length - 1 ? '<a data-i="' + i + '">' + hesc(p.label) + '</a>' : hesc(p.label)).join(' \u203A '));
    crumbs.querySelectorAll('a').forEach(a => a.addEventListener('click', () => go(parts[+a.dataset.i].to)));
  }

  function go(target) {
    current = target;
    const nav = view.querySelector('#th-nav');
    const home = { label: 'Home', to: { page: 'home' } };
    if (target.page === 'home') {
      backBtn.style.visibility = 'hidden'; homeBtn.style.visibility = 'hidden';
      setCrumbs([home]);
      const last = byId(hub.get('last_report', ''));
      // Truck wallpaper (plain emoji text behind the page - no images, so nothing for Outlook to block)
      const wall = Array(700).fill('\uD83D\uDE9A\uD83D\uDE9B\uD83D\uDCE6').join('');
      const hour = new Date().getHours();
      const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
      const total = REPORTS.length;
      let h = '<div class="th-wall" aria-hidden="true">' + wall + '</div><div class="th-home">';
      h += '<div class="th-hero"><div style="font-size:30px;font-weight:800;color:' + INK + ';">\uD83C\uDFE0 ' + hesc(CONFIG.hub.TITLE) + '</div>' +
        '<div style="color:' + INK + ';margin-top:4px;font-size:14px;">' + hello + '! ' + total + ' report' + (total === 1 ? '' : 's') + ' ready to build. Pick a pillar to get going.</div>' +
        '<div class="th-road"><span class="th-drive">\uD83D\uDE9A</span><span class="th-drive d2">\uD83D\uDE9B</span><span class="th-drive d3">\uD83D\uDE9A</span></div></div>';
      if (last) h += '<div style="margin-bottom:18px;"><button type="button" id="th-reopen" style="font:600 13px Segoe UI,Arial,sans-serif;padding:8px 14px;border:1px solid #2563eb;background:#dbeafe;color:#1f2937;border-radius:4px;cursor:pointer;">\u21BB Reopen last report: ' + hesc(last.name) + '</button></div>';
      h += '<div class="th-tiles">' + PILLARS.map(p => {
        const n = reportsIn(p.id).length;
        return '<div class="th-tile" data-p="' + p.id + '" style="background:' + p.colour + ';border-bottom:5px solid ' + p.line + ';"><div style="font-size:44px;">' + p.icon + '</div><div style="font-size:20px;font-weight:700;margin-top:6px;">' + p.id + '</div><div style="margin-top:4px;">' + n + ' report' + (n === 1 ? '' : 's') + '</div></div>';
      }).join('') + '</div></div>';
      setHTML(nav, h);
      nav.querySelectorAll('.th-tile').forEach(t => t.addEventListener('click', () => go({ page: 'pillar', pillar: t.dataset.p })));
      const ro = nav.querySelector('#th-reopen'); if (ro) ro.addEventListener('click', () => go({ page: 'report', id: last.id }));
      showOnly(nav);
    } else if (target.page === 'pillar') {
      backBtn.style.visibility = 'visible'; homeBtn.style.visibility = 'visible';
      const p = PILLARS.find(x => x.id === target.pillar);
      setCrumbs([home, { label: p.id }]);
      const list = reportsIn(p.id);
      let h = '<h2 style="margin:0 0 16px;color:' + INK + ';">' + p.icon + ' ' + p.id + '</h2>';
      const card = r => '<div class="th-card" data-r="' + r.id + '" style="border-left-color:' + p.line + ';"><div style="font-size:15px;font-weight:700;">' + (r.icon || '') + ' ' + hesc(r.name) + '</div><div style="color:#4b5563;margin-top:4px;">' + hesc(r.description) + '</div></div>';
      const empty = '<div class="th-empty"><b>No reports yet</b><br>Reports for this section will appear here when they are added.</div>';
      const secs = (p.sections || []).slice();
      list.forEach(r => { const s = r.section || 'Other reports'; if (secs.indexOf(s) < 0) secs.push(s); });
      if (!secs.length) h += empty;
      secs.forEach(s => {
        const inSec = list.filter(r => (r.section || 'Other reports') === s);
        h += '<div class="th-sec" style="background:' + p.colour + ';border-left:5px solid ' + p.line + ';">' + hesc(s) + ' <span style="font-weight:400;">(' + inSec.length + ')</span></div>';
        h += inSec.length ? inSec.map(card).join('') : empty;
      });
      setHTML(nav, h);
      nav.querySelectorAll('.th-card').forEach(c => c.addEventListener('click', () => go({ page: 'report', id: c.dataset.r })));
      showOnly(nav);
    } else if (target.page === 'report') {
      const r = byId(target.id); if (!r) { go({ page: 'home' }); return; }
      backBtn.style.visibility = 'visible'; homeBtn.style.visibility = 'visible';
      setCrumbs([home, { label: r.pillar, to: { page: 'pillar', pillar: r.pillar } }].concat(r.section ? [{ label: r.section, to: { page: 'pillar', pillar: r.pillar } }] : [], [{ label: r.name }]));
      hub.set('last_report', r.id);
      if (!mounted[r.id]) {
        const box = document.createElement('div');
        box.style.cssText = 'position:absolute;top:0;right:0;bottom:0;left:0;';
        view.appendChild(box); mounted[r.id] = box;
        try { r.mount(box); } catch (e) { console.error(e); box.textContent = 'Could not open ' + r.name + ': ' + (e.message || e); }
      }
      showOnly(mounted[r.id]);
    }
  }

  function openHub() {
    if (!shell || !document.body.contains(shell)) { shell = null; Object.keys(mounted).forEach(k => delete mounted[k]); buildShell(); go({ page: 'home' }); }
    shell.style.display = 'flex';
  }
  function closeHub() { if (shell) shell.style.display = 'none'; }
  function toggleHub() { if (shell && shell.style.display !== 'none' && document.body.contains(shell)) closeHub(); else openHub(); }

  document.addEventListener('keydown', e => { if (e.key === 'Escape' && shell && shell.style.display !== 'none') closeHub(); }, true);

  function addFab() {
    if (!document.body || document.getElementById('tomhub-fab')) return;
    const b = document.createElement('button'); b.id = 'tomhub-fab'; b.type = 'button';
    b.textContent = '\uD83C\uDFE0 TOM Hub';
    // Inline styles so the button is positioned and coloured even if the page strips the style sheet
    b.style.cssText = 'position:fixed !important;right:20px !important;bottom:20px !important;z-index:2147483646 !important;' +
      'padding:10px 16px;border-radius:22px;border:2px solid #2563eb;background:#bfdbfe;color:#1f2937;' +
      'font:600 13px Segoe UI,Arial,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.35);cursor:pointer;display:block;';
    b.addEventListener('click', toggleHub);
    document.body.appendChild(b);
  }

  if (typeof GM_registerMenuCommand === 'function') GM_registerMenuCommand('\uD83C\uDFE0 Open SXW2 TOM Hub', openHub);
  if (document.body) addFab(); else window.addEventListener('DOMContentLoaded', addFab);
  // Outlook redraws the page as you move around, which can remove the button. Put it back if it goes.
  setInterval(addFab, 2000);
