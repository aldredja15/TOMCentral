  /* =====================================================================
     MODULE: Weekly OTD  (from "SXW2 Weekly OTD Report Builder" v1.0.0)
     ===================================================================== */
const OTDW_MODULE = (function () {
  'use strict';

  /* ================= SETTINGS (edit if needed) ================= */
  const SITE = CONFIG.otdWeekly.SITE;                 // edit in CONFIG at the top
  const DEFAULT_TARGET = CONFIG.otdWeekly.DEFAULT_TARGET;
  const FOCUS_LINE = CONFIG.otdWeekly.FOCUS_LINE;
  const OPS_LINE = CONFIG.otdWeekly.OPS_LINE;
  const FMC = v => 'https://trans-logistics-eu.amazon.com/fmc/execution/search/' + v;
  const C = { navy: '#232f3e', orange: '#ff9900', red: '#b91c1c', green: '#15803d', grey: '#6b7280', line: '#e5e7eb' };
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  /* ================= HELPERS ================= */
  // Outlook uses "Trusted Types", which strips HTML set by scripts. Register our own policy where allowed.
  // [HUB] uses the one shared Trusted Types policy created at the top of the script
  const TT = HUB_TT;
  const htmlOf = el => ({ set v(h) { otdSetHTML(el, h); } });
  const otdSetHTML = (el, html) => {
    try { setHTML(el, html); } catch (e) { el.textContent = 'This page blocks the report builder. Please open it on an FMC page (trans-logistics-eu.amazon.com) instead.'; }
  };
  // [HUB] same store, keys now prefixed 'otdw_'
  const store = hubStore('otdw_');
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const num = v => { if (v === null || v === undefined || v === '') return null; const n = parseFloat(String(v).replace('%', '')); return isNaN(n) ? null : n; };
  const fmt = v => v == null ? '–' : v.toFixed(2) + '%';
  const rich = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const rcCount = r => r.items.length || r.count || 0;

  /* ================= BRIDGE PARSER ================= */
  function cleanText(s) {
    return String(s)
      .replace(/\]\((https?:[^)]*)\)/g, '')       // drop markdown link URLs
      .replace(/[\[\]`]/g, '')
      .replace(/\(\s*(LLU\s*:\s*\d+)\s*\)/gi, '$1')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function parseAction(s) {
    const om = s.match(/\bOwner\s*:\s*(.+?)(?=\s*(?:[.|]\s*ETA\b|\|\||\bETA\b|$))/i);
    const em = s.match(/\bETA\s*:\s*([^|]+?)\s*\.?\s*$/i);
    let text = s.replace(/\|\|.*$/, '').replace(/\bOwner\s*:.*$/i, '').replace(/\bETA\s*:.*$/i, '');
    text = cleanText(text).replace(/[\s.|]+$/, '');
    let status = em && /complet/i.test(em[1]) ? 'Complete' : 'Ongoing';
    return { raw: s, text: text || cleanText(s), owner: om ? cleanText(om[1]).replace(/[.\s]+$/, '') : '', status };
  }

  function parseBridge(raw) {
    let t = String(raw || '')
      .replace(/\u00a0/g, ' ')
      .replace(/\\([\[\]\-_*()])/g, '$1')
      .replace(/\*{2,}/g, '');
    // put section headers and RC lines on their own line even when pasted glued together
    t = t.replace(/\s{2,}(?=[-–]\S)/g, '\n')                      // "   -Driver…" items
         .replace(/\s{2,}(?=x\s*\d+\s+[A-Z])/g, '\n')               // "   x2 Category" lines
         .replace(/\s{2,}(?=LLU\s*:)/g, '\n')
         .replace(/\s{2,}(?=(?:Dock|Yard|Entry Gate|Exit Gate)\s*\(\d+x\))/g, '\n');
    t = t.replace(/\s*((?:TOM|Site)\s+controllable\s*\(\s*\d+\s*x[^)]*\))/gi, '\n$1\n')
         .replace(/\s+((?:TOM|Site)\s+Actions\s*:)/gi, '\n$1\n')
         .replace(/\s+(RC\s*\d+\s*:)/g, '\n$1')
         .replace(/\s+(CA\s*[\w/ ]{0,12}?\s*[:\-]\s)/g, '\n$1')
         .replace(/\s+(OWNER\s*:)/g, ' $1');

    const g = re => { const m = t.match(re); return m ? m[1] : null; };
    const d = { rcs: [], actions: [], warnings: [] };
    d.otd = num(g(/\bOTD\s*:\s*([\d.]+)\s*%/i));
    d.otdCE = num(g(/\(\s*TOM\s*\+\s*Site\s*\)\s*OTD\s*:?\s*([\d.]+)\s*%/i));
    d.tdm = num(g(/TDM\s*%?\s*:?\s*([\d.]+)\s*%/i));
    d.trucks = num(g(/Total\s*Trucks?\s*:?\s*(\d+)/i));
    d.delays = num(g(/Total\s*Delays\s*:?\s*(\d+)/i));
    const b = k => {
      const m = t.match(new RegExp(k + '\\s*Controllable\\s*:?\\s*-?([\\d.]+)\\s*%\\s*\\(\\s*(\\d+)\\s*\\)', 'i'));
      return m ? { pct: +m[1], n: +m[2] } : { pct: 0, n: 0 };
    };
    d.tom = b('TOM'); d.site = b('Site'); d.carrier = b('Carrier');
    const um = t.match(/Uncontrollable\s*:?\s*-?([\d.]+)\s*%\s*\(\s*(\d+)\s*\)/i);
    d.unc = um ? { pct: +um[1], n: +um[2] } : { pct: 0, n: 0, na: true };
    d.sc = { n: d.tom.n + d.site.n, pct: +(d.tom.pct + d.site.pct).toFixed(2) };
    if (d.trucks) {
      if (d.otdCE == null) { d.otdCE = +((d.trucks - d.sc.n) / d.trucks * 100).toFixed(2); d.warnings.push('OTD SC (Carrier Excluded) not in bridge – calculated from trucks and delays.'); }
      if (d.otd == null && d.delays != null) { d.otd = +((d.trucks - d.delays) / d.trucks * 100).toFixed(2); d.warnings.push('OTD SC not in bridge – calculated from trucks and delays.'); }
    }

    let section = null, inActions = false, rc = null;
    const addItem = (text, isLLU) => {
      const links = {};
      text.replace(/([0-9A-Z]{9})\]\((https?:[^)]+)\)/g, (m, v, u) => { links[v] = u; return m; });
      const plain = cleanText(text);
      const vr = plain.match(/\b11[0-9A-Z]{7}\b/g);
      if (!vr) { rc.pending = plain; return; }
      const v = vr[vr.length - 1];                       // the late VRID is the last one on the line
      const at = plain.lastIndexOf(v);
      let ctx = (plain.slice(0, at) + plain.slice(at + v.length))
        .replace(/\bVRID\s*:?\s*(?=$|LLU|\()/i, '')
        .replace(/\(\s*\)/g, '')
        .replace(/\s+/g, ' ')
        .replace(/[\s\-–:.,]+$/, '')
        .trim();
      if (isLLU && rc.pending) ctx = rc.pending.replace(/[\s.]+$/, '') + '. ' + ctx;
      rc.items.push({ ctx, vrid: v, url: links[v] || FMC(v) });
    };

    for (const rawLine of t.split(/\r?\n/)) {
      const L = rawLine.trim();
      if (!L) continue;
      if (/^(TOM|Site)\s+controllable\s*\(\s*\d+\s*x/i.test(L)) { section = /^TOM/i.test(L) ? 'TOM' : 'Site'; inActions = false; rc = null; continue; }
      if (/^(TOM|Site)?\s*Actions\s*:/i.test(L)) { inActions = true; rc = null; continue; }
      if (inActions) {
        if (/^CA/i.test(L)) d.actions.push(parseAction(L.replace(/^CA[^:\-]*[:\-]\s*/i, '')));
        else if (d.actions.length) { const a = d.actions[d.actions.length - 1]; Object.assign(a, parseAction(a.raw + ' ' + L)); }
        continue;
      }
      const m = L.match(/^RC\s*\d+\s*:\s*(?:x\s*(\d+)|(\d+)\s*x)?\s*(.*)$/i);
      if (m) {
        let name = m[3], detail = '';
        const sp = name.split(/\s+[-–]\s+/);
        if (sp.length > 1) { name = sp.shift(); detail = sp.join(' - '); }
        name = cleanText(name.replace(/🚩.*/, ''));
        rc = { cause: name, count: +(m[1] || m[2] || 0), section, site: section === 'Site', items: [] };
        d.rcs.push(rc);
        if (detail) addItem(detail);
        continue;
      }
      if (rc && /^[-–]/.test(L)) { addItem(L.replace(/^[-–\s]+/, '')); continue; }
      if (rc && /^LLU/i.test(L)) { addItem(L, true); continue; }
    }
    const found = d.rcs.reduce((a, r) => a + rcCount(r), 0);
    if (found !== d.sc.n) d.warnings.push(`Found ${found} root-cause VRIDs but the bridge says ${d.sc.n} TOM+Site misses – check the bridge.`);
    return d;
  }

  /* ================= HEADLINE ================= */
  function autoHeadline(d, o) {
    const T = o.target;
    const hit = d.otdCE != null && d.otdCE >= T;
    const bps = d.otdCE == null ? 0 : Math.round((d.otdCE - T) * 100);
    let s = `${SITE} ${hit ? 'hit' : 'missed'} target. OTD SC (Carrier Excluded) was **${fmt(d.otdCE)}** (${bps >= 0 ? '+' : ''}${bps} bps vs ${T}% target)`;
    if (d.otd != null) s += ` and OTD SC was **${fmt(d.otd)}**`;
    s += '.';
    const w = (o.weekly || []).filter(x => num(x.v) != null);
    if (w.length >= 2) {
      const cur = num(w[w.length - 1].v), prev = num(w[w.length - 2].v);
      const wow = Math.round((cur - prev) * 100);
      s += ` WoW: **${wow >= 0 ? '+' : ''}${wow} bps** vs ${w[w.length - 2].l} (${prev.toFixed(2)}%)`;
      if (hit && w.slice(0, -1).every(x => num(x.v) < T)) s += `, and **the first week above target in the last ${w.length}**`;
      s += '.';
    }
    if (d.delays != null && d.trucks != null) s += ` There were ${d.delays} delays from ${d.trucks} trucks, and ${d.sc.n} ${d.sc.n === 1 ? 'was' : 'were'} SC (Carrier Excluded).`;
    const g = groupRcs(d).sort((a, b) => b.n - a.n);
    if (g.length) s += ` The biggest driver was **${g[0].cause.toLowerCase()} (${g[0].n} miss${g[0].n === 1 ? '' : 'es'})**.`;
    const below = (o.daily || []).map((v, i) => ({ v: num(v), l: DAYS[i] })).filter(x => x.v != null && x.v < T);
    if (below.length) s += ` ${below.map(x => `${x.l} (${x.v.toFixed(2)}%)`).join(', ')} ${below.length === 1 ? 'was the only day' : 'were the days'} below target.`;
    else if ((o.daily || []).some(v => num(v) != null)) s += ' **Every day was at or above target.**';
    return s;
  }

  function groupRcs(d) {
    const groups = {};
    d.rcs.forEach(r => {
      const k = r.cause.toLowerCase();
      groups[k] = groups[k] || { cause: r.cause, n: 0, items: [] };
      groups[k].n += rcCount(r); groups[k].items.push(...r.items);
    });
    return Object.values(groups);
  }

  /* ================= OUTLOOK-SAFE BAR CHART (pure tables) ================= */
  function barChart(title, labels, vals, T) {
    const vs = vals.map(num);
    const present = vs.filter(v => v != null);
    if (!present.length) return '';
    const step = 0.5, hi = 100;
    const lo = Math.floor(Math.min(80, ...present, T) - 1);
    const rows = [];
    for (let lv = hi; lv > lo + 1e-9; lv -= step) rows.push(+lv.toFixed(2));
    const rowH = Math.max(2, Math.round(170 / rows.length));
    let tIdx = 0;
    rows.forEach((lv, i) => { if (Math.abs(lv - step - T) < Math.abs(rows[tIdx] - step - T)) tIdx = i; });
    let h = `<div style="font-family:Arial;font-size:12px;font-weight:bold;color:#1f2937;margin:4px 0;">${esc(title)}</div>`;
    h += `<div style="font-family:Arial;font-size:11px;color:${C.grey};margin-bottom:6px;">- - - Target ${T}% &nbsp;|&nbsp; <span style="color:${C.green};">■</span> at/above target &nbsp; <span style="color:${C.red};">■</span> below target</div>`;
    h += '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;table-layout:fixed;">';
    rows.forEach((lv, i) => {
      const base = `height:${rowH}px;font-size:0;line-height:0;${i === tIdx ? `border-bottom:2px dashed ${C.navy};` : ''}`;
      h += '<tr>';
      vs.forEach(v => {
        const fill = v != null && v >= lv - step / 2;
        const col = v != null && v >= T ? C.green : C.red;
        h += `<td width="12" style="${base}"></td><td style="${base}${fill ? 'background:' + col + ';' : ''}"></td>`;
      });
      h += `<td width="12" style="${base}"></td></tr>`;
    });
    h += '<tr>' + vs.map((v, j) => `<td style="border-top:1px solid #9ca3af;"></td><td align="center" style="border-top:1px solid #9ca3af;padding-top:4px;font-family:Arial;font-size:11px;color:#1f2937;"><b style="color:${v != null && v >= T ? C.green : C.red};">${v == null ? '–' : v.toFixed(2) + '%'}</b><br>${esc(labels[j])}</td>`).join('') + '<td style="border-top:1px solid #9ca3af;"></td></tr></table>';
    return h;
  }

  /* ================= REPORT HTML ================= */
  function buildReport(d, o) {
    const T = o.target;
    const sec = title => `<tr><td style="padding:14px 24px 0 24px;"><div style="background:#dbeafe;border-left:5px solid #2563eb;color:#1f2937;font-weight:bold;font-size:13px;padding:6px 10px;">${esc(title)}</div></td></tr>`;
    const tile = (label, val, sub, state) => {
      const col = state === 'bad' ? C.red : state === 'good' ? C.green : C.grey;
      const bg = state === 'bad' ? '#fee2e2' : state === 'good' ? '#dcfce7' : '#f3f4f6';
      return `<td style="background:${bg};border-top:4px solid ${col};padding:10px;"><div style="font-size:11px;color:${C.grey};">${esc(label)}</div><div style="font-size:22px;font-weight:bold;color:${state ? col : '#1f2937'};">${val}</div><div style="font-size:11px;">${sub || '&nbsp;'}</div></td>`;
    };
    const st = v => v == null ? null : (v >= T ? 'good' : 'bad');
    const bps = d.otdCE == null ? null : Math.round((d.otdCE - T) * 100);
    const yes = `<td align="center" bgcolor="#fee2e2" style="background:#fee2e2;color:${C.red};font-weight:bold;">Yes</td>`;
    const no = `<td align="center" bgcolor="#dcfce7" style="background:#dcfce7;color:${C.green};font-weight:bold;">No</td>`;
    const tr = `style="border-bottom:1px solid ${C.line};"`;

    const titleText = o.mode === 'weekly'
      ? `${SITE} Weekly OTD Report — ${o.week}`
      : `${SITE} Daily OTD Report — ${o.dateLabel} (D-1)`;
    const sub = o.mode === 'weekly' ? `Transport | Week commencing ${esc(o.dateLabel)}` : `Transport | ${esc(o.week)}`;

    let h = `<table width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;font-family:Segoe UI,Arial,sans-serif;color:#1f2937;"><tr><td align="center" style="padding:20px 10px;">
<table width="760" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #d1d5db;">
<tr><td style="background:#bfdbfe;border-bottom:4px solid #2563eb;padding:18px 24px;color:#1f2937;"><div style="font-size:20px;font-weight:bold;color:#1f2937;">${esc(titleText)}</div><div style="font-size:13px;color:#1f2937;margin-top:4px;">${sub}</div></td></tr>
<tr><td style="padding:16px 24px 6px 24px;font-size:14px;line-height:1.5;"><b>Headline:</b> ${rich(o.headline)}</td></tr>
<tr><td style="padding:10px 24px;"><table width="100%" cellpadding="0" cellspacing="6" style="text-align:center;"><tr>`;
    h += tile('OTD SC', fmt(d.otd), '', st(d.otd));
    h += tile('OTD SC (Carrier Excl.)', fmt(d.otdCE), bps == null ? '' : `${bps >= 0 ? '+' : ''}${bps} bps vs target`, st(d.otdCE));
    if (d.tdm != null) h += tile('TDM %', d.tdm.toFixed(2) + '%', '', null);
    if (d.trucks != null) h += tile('Total Trucks', d.trucks, '', null);
    if (d.delays != null) h += tile('Total Delays', d.delays, '', null);
    h += '</tr></table></td></tr>';

    if (o.mode === 'weekly') {
      const wc = barChart(`Weekly OTD SC (Carrier Excluded) — ${o.weekly.map(x => x.l).filter(Boolean)[0] || ''} to ${o.weekly.map(x => x.l).filter(Boolean).slice(-1)[0] || ''}`, o.weekly.map(x => x.l), o.weekly.map(x => x.v), T);
      if (wc) h += sec('Weekly Trend — OTD SC (Carrier Excluded) vs ' + T + '% Target') + `<tr><td style="padding:8px 24px;">${wc}</td></tr>`;
      const dc = barChart(`${o.week} Daily OTD SC (Carrier Excluded)`, DAYS, o.daily, T);
      if (dc) h += sec('Daily Trend — OTD SC (Carrier Excluded) vs ' + T + '% Target') + `<tr><td style="padding:8px 24px;">${dc}</td></tr>`;
    }

    h += sec('Delay Summary') + `<tr><td style="padding:0 24px;"><table width="100%" cellpadding="6" cellspacing="0" style="font-size:13px;border-collapse:collapse;">
<tr style="background:${C.line};font-weight:bold;"><td>Bucket</td><td align="center">Misses</td><td align="center">OTD Impact</td></tr>
<tr ${tr}><td><b>SC (Carrier Excluded)</b></td><td align="center"><b>${d.sc.n}</b></td><td align="center"><b>-${d.sc.pct.toFixed(2)}%</b></td></tr>
<tr ${tr}><td>Carrier Controllable</td><td align="center">${d.carrier.n}</td><td align="center">-${d.carrier.pct.toFixed(2)}%</td></tr>
<tr><td>Uncontrollable</td><td align="center">${d.unc.n}</td><td align="center">${d.unc.na ? 'N/A' : '-' + d.unc.pct.toFixed(2) + '%'}</td></tr></table></td></tr>`;

    const total = d.rcs.reduce((a, r) => a + rcCount(r), 0) || d.sc.n;
    h += sec(`Root Causes (SC Carrier Excluded, ${d.sc.n} miss${d.sc.n === 1 ? '' : 'es'})`);
    h += `<tr><td style="padding:0 24px;"><table width="100%" cellpadding="6" cellspacing="0" style="font-size:12px;border-collapse:collapse;">`;
    if (o.mode === 'weekly') {
      const list = groupRcs(d).sort((a, b) => b.n - a.n);
      h += `<tr style="background:${C.line};font-weight:bold;"><td width="6%">#</td><td>Root Cause</td><td align="center" width="12%">Misses</td><td align="center" width="16%">% of SC misses</td></tr>`;
      list.forEach((gp, i) => {
        const p = total ? Math.round(gp.n / total * 100) : 0;
        h += `<tr ${tr}${p >= 40 ? ' bgcolor="#fef2f2"' : ''}><td>${i + 1}</td><td>${esc(gp.cause)}</td><td align="center"><b>${gp.n}</b></td><td align="center">${p}%${p >= 40 ? ' 🚩' : ''}</td></tr>`;
      });
      h += '</table></td></tr>';
      h += sec('Late Departure Detail (VRIDs)') + `<tr><td style="padding:0 24px;"><table width="100%" cellpadding="5" cellspacing="0" style="font-size:11px;border-collapse:collapse;"><tr style="background:${C.line};font-weight:bold;"><td width="24%">Root Cause</td><td>Context</td><td width="14%">VRID</td></tr>`;
      d.rcs.forEach(r => r.items.forEach(it => { h += `<tr ${tr}><td>${esc(r.cause)}</td><td>${esc(it.ctx)}</td><td><a href="${esc(it.url)}">${esc(it.vrid)}</a></td></tr>`; }));
      h += '</table></td></tr>';
    } else {
      h += `<tr style="background:${C.line};font-weight:bold;"><td width="22%">Root Cause</td><td>Context</td><td width="14%">VRID</td><td width="14%" align="center">Site Controllable?</td></tr>`;
      d.rcs.forEach(r => {
        if (!r.items.length) { h += `<tr ${tr}><td>${esc(r.cause)}</td><td>${esc(r.pending || '')}</td><td>–</td>${r.site ? yes : no}</tr>`; return; }
        r.items.forEach(it => { h += `<tr ${tr}><td>${esc(r.cause)}</td><td>${esc(it.ctx)}</td><td><a href="${esc(it.url)}">${esc(it.vrid)}</a></td>${r.site ? yes : no}</tr>`; });
      });
      h += '</table></td></tr>';
    }

    if (d.actions.length) {
      h += sec('Corrective Actions') + `<tr><td style="padding:0 24px 20px 24px;"><table width="100%" cellpadding="6" cellspacing="0" style="font-size:12px;border-collapse:collapse;"><tr style="background:${C.line};font-weight:bold;"><td>Action</td><td width="18%">Owner</td><td width="16%">ETA / Status</td></tr>`;
      d.actions.forEach(a => {
        const done = /complet/i.test(a.status);
        const sc = done ? ['#dcfce7', C.green] : ['#fef3c7', '#b45309'];
        h += `<tr ${tr}><td>${esc(a.text)}</td><td>${esc(a.owner || '–')}</td><td bgcolor="${sc[0]}" style="background:${sc[0]};color:${sc[1]};font-weight:bold;">${esc(a.status)}</td></tr>`;
      });
      h += '</table></td></tr>';
    }
    h += `<tr><td style="background:#f9fafb;padding:10px 24px;font-size:11px;color:${C.grey};border-top:1px solid ${C.line};">Source: ${o.mode === 'weekly' ? 'Weekly' : 'Daily'} OTD bridge. OTD SC (Carrier Excluded) target: ${T}%.</td></tr>`;
    h += '</table></td></tr></table>';
    return h;
  }

  /* ================= UI ================= */
  let D = null, headlineEdited = false, panel = null;

  function lastSundayLabel() {
    const x = new Date(); x.setDate(x.getDate() - x.getDay() - 7);
    return `${String(x.getDate()).padStart(2, '0')}-${x.toLocaleString('en-GB', { month: 'short' })}`;
  }
  function yesterdayLabel() {
    const x = new Date(Date.now() - 864e5);
    return `${DAYS[x.getDay()]} ${String(x.getDate()).padStart(2, '0')}-${x.toLocaleString('en-GB', { month: 'short' })}`;
  }

  function opts() {
    const q = s => panel.querySelector(s);
    return {
      mode: q('#otd-mode').value,
      dateLabel: q('#otd-date').value.trim(),
      week: q('#otd-week').value.trim(),
      target: num(q('#otd-target').value) || DEFAULT_TARGET,
      headline: q('#otd-headline').value,
      weekly: [...panel.querySelectorAll('.otd-wk')].map(r => ({ l: r.querySelector('.l').value.trim(), v: r.querySelector('.v').value.trim() })),
      daily: [...panel.querySelectorAll('.otd-day')].map(i => i.value.trim())
    };
  }

  function saveInputs() {
    const o = opts();
    store.set('wk_target', o.target); store.set('wk_weekly', o.weekly); store.set('wk_daily', o.daily); store.set('wk_week', o.week);
  }

  function msg(t, bad) { const m = panel.querySelector('#otd-msg'); m.style.color = bad ? C.red : C.green; htmlOf(m).v = t; }

  function refresh() {
    if (!D) return;
    const o = opts();
    if (!headlineEdited) { panel.querySelector('#otd-headline').value = autoHeadline(D, o); o.headline = panel.querySelector('#otd-headline').value; }
    htmlOf(panel.querySelector('#otd-preview')).v = buildReport(D, o);
    saveInputs();
  }

  function renderLists() {
    const rcBox = panel.querySelector('#otd-rcs');
    htmlOf(rcBox).v = D.rcs.length ? D.rcs.map((r, i) => `<label style="display:block;margin:2px 0;"><input type="checkbox" data-i="${i}" ${r.site ? 'checked' : ''}> ${esc(r.cause)} <span style="color:${C.grey}">(${rcCount(r)}, ${esc(r.section || '?')})</span></label>`).join('') : '<i>No root causes found.</i>';
    rcBox.querySelectorAll('input').forEach(cb => cb.onchange = () => { D.rcs[+cb.dataset.i].site = cb.checked; refresh(); });
    const aBox = panel.querySelector('#otd-actions');
    htmlOf(aBox).v = D.actions.length ? D.actions.map((a, i) => `<div style="border-top:1px solid ${C.line};padding:4px 0;"><div style="font-size:11px;">${esc(a.text)}</div>Owner <input data-i="${i}" data-k="owner" value="${esc(a.owner)}" style="width:110px"> Status <select data-i="${i}" data-k="status">${[...new Set([a.status, "Complete", "Ongoing"])].map(v => `<option${v === a.status ? " selected" : ""}>${esc(v)}</option>`).join("")}</select></div>`).join('') : '<i>No actions found.</i>';
    aBox.querySelectorAll('input,select').forEach(inp => inp.oninput = inp.onchange = () => { D.actions[+inp.dataset.i][inp.dataset.k] = inp.value; refresh(); });
    msg(D.warnings.length ? '⚠ ' + D.warnings.map(esc).join('<br>⚠ ') : 'Bridge read OK.', !!D.warnings.length);
  }

  function setMode() {
    const weekly = panel.querySelector('#otd-mode').value === 'weekly';
    panel.querySelector('#otd-weekly-box').style.display = weekly ? 'block' : 'none';
    panel.querySelector('#otd-date-lbl').textContent = weekly ? 'Week commencing (e.g. 15-Nov)' : 'Report date (e.g. Thu 19-Nov)';
    refresh();
  }


  /* Convert CSS colours into old-style attributes Outlook keeps when pasting */
  function outlookify(html) {
    let doc;
    try { doc = new DOMParser().parseFromString(TT ? TT.createHTML('<body>' + html + '</body>') : '<body>' + html + '</body>', 'text/html'); } catch (e) { return html; }
    const bgRe = /background(?:-color)?\s*:\s*(#[0-9a-fA-F]{3,6})/;
    const colRe = /(?:^|;)\s*color\s*:\s*(#[0-9a-fA-F]{3,6})/;
    // divs with a background become one-cell tables
    [...doc.body.querySelectorAll('div')].forEach(dv => {
      const m = (dv.getAttribute('style') || '').match(bgRe);
      if (!m) return;
      const t = doc.createElement('table'); t.setAttribute('width', '100%'); t.setAttribute('cellpadding', '0'); t.setAttribute('cellspacing', '0'); t.setAttribute('border', '0');
      const tr = doc.createElement('tr'), td = doc.createElement('td');
      td.setAttribute('bgcolor', m[1]); td.setAttribute('style', dv.getAttribute('style'));
      while (dv.firstChild) td.appendChild(dv.firstChild);
      tr.appendChild(td); t.appendChild(tr); dv.replaceWith(t);
    });
    [...doc.body.querySelectorAll('*')].forEach(el => {
      const st = el.getAttribute('style') || '';
      const bg = st.match(bgRe);
      if (bg && /^(TD|TABLE|TR)$/.test(el.tagName)) el.setAttribute('bgcolor', bg[1]);
      const c = st.match(colRe);
      if (c && el.tagName !== 'A' && el.childNodes.length) {
        const f = doc.createElement('font'); f.setAttribute('color', c[1]); f.setAttribute('style', 'color:' + c[1]);
        while (el.firstChild) f.appendChild(el.firstChild);
        el.appendChild(f);
      }
    });
    return doc.body.innerHTML;
  }

  function copyPreview() {
    if (!D) { msg('Read a bridge first.', true); return; }
    const html = outlookify(buildReport(D, opts()));
    const text = panel.querySelector('#otd-preview').innerText || '';
    const done = ok => msg(ok ? 'Copied ✔ – click in the body of a new Outlook email and press Ctrl+V.' : 'Copy failed – use ⬇ Download HTML, open the file, Ctrl+A, Ctrl+C, then paste into Outlook.', !ok);
    // 1) Tampermonkey clipboard (works even where the page blocks copying)
    try { if (typeof GM_setClipboard === 'function') { GM_setClipboard(html, { type: 'html', mimetype: 'text/html' }); done(true); return; } } catch (e) { /* fall through */ }
    // 2) Modern clipboard API with HTML
    try {
      if (navigator.clipboard && window.ClipboardItem) {
        navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]).then(() => done(true), () => legacy());
        return;
      }
    } catch (e) { /* fall through */ }
    legacy();
    // 3) Legacy copy event with HTML payload
    function legacy() {
      const h = ev => { ev.clipboardData.setData('text/html', html); ev.clipboardData.setData('text/plain', text); ev.preventDefault(); };
      document.addEventListener('copy', h, true);
      let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.removeEventListener('copy', h, true);
      done(ok);
    }
  }

  function download() {
    if (!D) { msg('Read a bridge first.', true); return; }
    const o = opts();
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${SITE} OTD Report</title></head><body style="margin:0;">${outlookify(buildReport(D, o))}</body></html>`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    a.download = `${SITE}_${o.mode === 'weekly' ? 'Weekly' : 'Daily'}_OTD_${(o.mode === 'weekly' ? o.week : o.dateLabel).replace(/\W+/g, '_')}.html`;
    document.body.appendChild(a); a.click(); a.remove();
  }

  function buildPanel(container) {
    panel = document.createElement('div');
    panel.id = 'otd-builder';
    panel.style.cssText = 'position:absolute;top:0;right:0;bottom:0;left:0;background:#fff;display:flex;font:13px Segoe UI,Arial,sans-serif;color:#1f2937;';
    const wk = store.get('wk_weekly', [{ l: 'W43', v: '93.45' }, { l: 'W44', v: '85.29' }, { l: 'W45', v: '92.14' }, { l: 'W46', v: '93.56' }, { l: 'W47', v: '97.91' }]);
    const dy = store.get('wk_daily', ['', '', '', '', '', '', '']);
    const inp = 'width:100%;box-sizing:border-box;padding:4px;margin:2px 0 8px 0;border:1px solid #9ca3af;';
    const btn = (id, txt, bg) => `<button id="${id}" style="background:${bg};color:#fff;border:0;padding:7px 10px;margin:2px;cursor:pointer;font-weight:bold;">${txt}</button>`;
    htmlOf(panel).v = `
<div style="width:400px;padding:12px;overflow:auto;border-right:1px solid #d1d5db;background:#f9fafb;">
  <div style="display:flex;justify-content:space-between;align-items:center;background:${C.navy};color:#fff;padding:8px;margin:-12px -12px 10px -12px;">
    <b>${SITE} Weekly OTD Report Builder</b></div>
  <input type="hidden" id="otd-mode" value="weekly">
  <label id="otd-date-lbl">Week commencing (e.g. 15-Nov)</label><input id="otd-date" style="${inp}" value="${esc(lastSundayLabel())}">
  <label>Week (e.g. WK47)</label><input id="otd-week" style="${inp}" value="${esc(store.get('wk_week', 'WK48'))}">
  <label>OTD SC (Carrier Excluded) target %</label><input id="otd-target" style="${inp}" value="${esc(store.get('wk_target', DEFAULT_TARGET))}">
  <label><b>1. Paste the weekly OTD bridge</b></label><textarea id="otd-bridge" style="${inp}height:140px;font-size:11px;" placeholder="Paste the full bridge text here…"></textarea>
  ${btn('otd-read', 'Read bridge', C.navy)}
  <div id="otd-msg" style="font-size:12px;margin:6px 0;"></div>
  <div id="otd-weekly-box" style="display:block;border:1px solid #d1d5db;padding:6px;margin:6px 0;background:#fff;">
    <b>Weekly trend</b> – OTD Carrier Excluded (SC) %, oldest → newest <button id="otd-roll" title="Drop the oldest week and add a new one" style="float:right;font-size:11px;cursor:pointer;">➕ New week</button>
    ${wk.map(x => `<div class="otd-wk" style="display:flex;gap:4px;margin:2px 0;"><input class="l" value="${esc(x.l)}" style="width:60px"><input class="v" value="${esc(x.v)}" placeholder="%" style="flex:1"></div>`).join('')}
    <b>Daily trend</b> – OTD Carrier Excluded (SC) %, Sun → Sat
    ${DAYS.map((n, i) => `<div style="display:flex;gap:4px;margin:2px 0;"><span style="width:60px">${n}</span><input class="otd-day" value="${esc(dy[i] || '')}" placeholder="%" style="flex:1"></div>`).join('')}
  </div>
  <div id="otd-rcs" style="display:none;"></div>
  <label><b>2. Actions</b> (status: Complete / Ongoing)</label><div id="otd-actions" style="font-size:12px;margin:4px 0 10px 0;"></div>
  <label><b>3. Headline</b> (edit freely, **text** = bold)</label><textarea id="otd-headline" style="${inp}height:120px;font-size:12px;"></textarea>
  ${btn('otd-regen', 'Reset headline', C.grey)}
  <div style="margin-top:10px;">${btn('otd-copy', '📋 Copy for Outlook', C.green)}${btn('otd-dl', '⬇ Download HTML', C.navy)}</div>
</div>
<div style="flex:1;overflow:auto;background:#f3f4f6;"><div id="otd-preview" style="background:#f3f4f6;"><div style="padding:40px;color:${C.grey};">Paste a bridge and click <b>Read bridge</b> to see the report here.</div></div></div>`;
    container.appendChild(panel);
    const q = s => panel.querySelector(s);
    q('#otd-read').onclick = () => {
      D = parseBridge(q('#otd-bridge').value);
      headlineEdited = false;
      if (D.otdCE == null && !D.rcs.length) { msg('Could not read that bridge – check it was pasted in full.', true); return; }
      const last = [...panel.querySelectorAll('.otd-wk .v')].pop();
      if (last && !last.value.trim() && D.otdCE != null) last.value = D.otdCE.toFixed(2);
      renderLists(); refresh();
    };
    q('#otd-headline').oninput = () => { headlineEdited = true; if (D) htmlOf(q('#otd-preview')).v = buildReport(D, opts()); };
    q('#otd-regen').onclick = () => { headlineEdited = false; refresh(); };
    q('#otd-mode').onchange = setMode;
    ['#otd-date', '#otd-week', '#otd-target'].forEach(s => q(s).oninput = refresh);
    panel.querySelectorAll('.otd-wk input, .otd-day').forEach(i => i.oninput = refresh);
    q('#otd-roll').onclick = ev => {
      ev.preventDefault();
      const rows = [...panel.querySelectorAll('.otd-wk')];
      for (let i = 0; i < rows.length - 1; i++) {
        rows[i].querySelector('.l').value = rows[i + 1].querySelector('.l').value;
        rows[i].querySelector('.v').value = rows[i + 1].querySelector('.v').value;
      }
      const lastL = rows[rows.length - 1].querySelector('.l');
      const m = lastL.value.match(/(\D*)(\d+)/);
      lastL.value = m ? m[1] + (+m[2] + 1) : '';
      rows[rows.length - 1].querySelector('.v').value = D && D.otdCE != null ? D.otdCE.toFixed(2) : '';
      panel.querySelectorAll('.otd-day').forEach(i => { i.value = ''; });
      const wk = q('#otd-week'); const wm = wk.value.match(/(\D*)(\d+)/); if (wm) wk.value = wm[1] + (+wm[2] + 1);
      refresh();
    };
    q('#otd-copy').onclick = copyPreview;
    q('#otd-dl').onclick = download;
  }

  return { parseBridge, autoHeadline, buildReport, outlookify, mount: container => buildPanel(container) };
})();

