  /* =====================================================================
     MODULE: TDM Daily Deep Dive  (from "SXW2 TDM Daily Deep Dive Builder" v1.0.8)
     ===================================================================== */
const TDM_MODULE = (function () {
  'use strict';

  // ==CORE START==
  // =====================================================================
  //  EDIT THESE ONCE FOR EVERYONE
  // =====================================================================
  // [HUB] values now live in CONFIG.tdm at the top of the script
  const SITE = CONFIG.tdm.SITE;
  const DEFAULT_TARGET = CONFIG.tdm.DEFAULT_TARGET;
  const DOCK_DOOR_CAP = CONFIG.tdm.DOCK_DOOR_CAP;
  const GREETING = CONFIG.tdm.GREETING;
  const UNBRIDGED_TEXT = CONFIG.tdm.UNBRIDGED_TEXT;
  const SOURCE_NOTE = CONFIG.tdm.SOURCE_NOTE;
  const PROFILE_SOURCE_NOTE = CONFIG.tdm.PROFILE_SOURCE_NOTE;
  const NO_COMMENT_TEXT = CONFIG.tdm.NO_COMMENT_TEXT;
  const NIGHT_END_HOUR = CONFIG.tdm.NIGHT_END_HOUR;
  const PROFILE_DATE_ORDER = CONFIG.tdm.PROFILE_DATE_ORDER;

  const REASON_LABELS = {
    MISSING: 'Ops to bridge (no reason logged)',
    CARRY: 'Dock Door Congestion \u2013 carry-over',
    DOCK_DOOR_CONGESTION: 'Dock Door Congestion',
    GUARD_SHACK_QUEUING: 'Gatehouse / Guard-shack Queuing',
    SCHEDULE_ERROR: 'Schedule Error (carrier tour clash / IB-OB same time)',
    LATE_ARRIVAL: 'Late Arrival',
    UPSTREAM_PROCESSING_DELAY: 'Upstream Processing / Sort Delay',
    CONTAINER_PREPARATION_DELAY: 'Container Preparation Delay',
    INCORRECT_PRIORITIZATION_FOR_LOAD: 'Incorrect Prioritisation for Load',
    INSUFFICIENT_RESOURCES: 'Insufficient Resources',
    TECHNICAL_PROBLEM_TRUCK_TRAILER_SWAP_BODY: 'Technical Problem \u2013 Truck / Trailer',
    SWAP_BODY_DELAY_YARD_DRIVER: 'Swap Body Delay',
    DRIVER_NOT_MEETING_PICKUP_SLA: 'Driver Not Meeting Pickup SLA',
    YARD_CONGESTION: 'Yard Congestion',
    OTHER_ISSUE: 'Other Issue',
    MANUAL: 'Other (bridge added by Ops)'
  };

  // Column names in the RTT raw export
  const COL = {
    week: 'Week',
    repDate: 'Reporting Date',
    vrid: 'VRID',
    route: 'Route',
    code: 'OTD Status',            // holds the reason code, e.g. DOCK_DOOR_CONGESTION
    comment: 'OTD Comment',        // holds the bridge text
    sdt: 'Scheduled Departure Time',
    adt: 'Actual Departure Time',
    asl: 'Actual Start Loading Time',
    psl: 'Planned Start Loading Time',
    afl: 'Actual Finish Loading Time',
    pfl: 'Planned Finish Loading Time',
    tdm: 'True Dock Miss'
  };

  // Heading style: 'mustard' = dark mustard with dark text, 'light' = light blue with dark text.
  // Dark text is kept on purpose - Outlook drops white text when pasting.
  const HEADING_STYLE = CONFIG.tdm.HEADING_STYLE;

  // Colours
  const INK = '#1f2937';
  const FONT = 'font-family:Segoe UI,Arial,Helvetica,sans-serif;';
  const C = {
    title: HEADING_STYLE === 'mustard' ? '#cc9a1e' : '#93c5fd', titleLine: HEADING_STYLE === 'mustard' ? '#7a5c00' : '#1d4ed8',
    section: HEADING_STYLE === 'mustard' ? '#cc9a1e' : '#bfdbfe', sectionLine: HEADING_STYLE === 'mustard' ? '#7a5c00' : '#1d4ed8',
    head: HEADING_STYLE === 'mustard' ? '#e0b84a' : '#bfdbfe', headText: INK, grid: '#d1d5db', soft: '#f3f4f6', hilite: '#fff6a8',
    redBg: '#fee2e2', red: '#b91c1c', greenBg: '#dcfce7', green: '#15803d',
    amberBg: '#fef3c7', amber: '#92400e', blueBg: '#dbeafe', link: '#1d4ed8', muted: '#4b5563'
  };

  // =====================================================================
  //  CORE LOGIC (no browser APIs - this part is tested)
  // =====================================================================
  const TDM = (function () {
    const D = '\u2014';

    function parseCSV(text) {
      text = String(text || '').replace(/^\uFEFF/, '');
      const out = []; let row = []; let f = ''; let q = false;
      for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (q) {
          if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else { q = false; } } else { f += c; }
        } else if (c === '"') { q = true; }
        else if (c === ',') { row.push(f); f = ''; }
        else if (c === '\n' || c === '\r') {
          if (c === '\r' && text[i + 1] === '\n') i++;
          row.push(f); f = ''; out.push(row); row = [];
        } else { f += c; }
      }
      if (f !== '' || row.length) { row.push(f); out.push(row); }
      const rows = out.filter(r => r.some(x => String(x).trim() !== ''));
      if (!rows.length) return [];
      const h = rows[0].map(x => String(x).trim());
      return rows.slice(1).map(r => { const o = {}; h.forEach((k, j) => { o[k] = String(r[j] == null ? '' : r[j]).trim(); }); return o; });
    }

    function pad2(n) { return String(n).padStart(2, '0'); }
    function ts(s) {
      const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(s || '').trim());
      return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) : null;
    }
    function diffMin(a, b) { const x = ts(a), y = ts(b); return (x == null || y == null) ? null : Math.floor((x - y) / 60000); }
    function addDays(d, n) { const t = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) + n * 86400000); return t.getUTCFullYear() + '-' + pad2(t.getUTCMonth() + 1) + '-' + pad2(t.getUTCDate()); }
    function ddmmyy(d) { return d.slice(8, 10) + '.' + d.slice(5, 7) + '.' + d.slice(2, 4); }
    function weekday(d) { return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))).getUTCDay()]; }
    function laneOf(route) { return String(route || '').replace(new RegExp('^' + SITE + '\\s*->\\s*', 'i'), ''); }

    function cleanComment(c) {
      return String(c || '')
        .replace(/Dock Door capacity breach\s*-\s*Dock Door Capacity Breach/gi, 'Dock Door Capacity Breach')
        .replace(/Dock Door Capacity Breach\s*-\s*Dock Door Capacity Breach/gi, 'Dock Door Capacity Breach')
        .replace(/\.{2,}/g, '.')
        .replace(/\s{2,}/g, ' ')
        .trim();
    }
    function windowStartHour(c) { const m = /(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/.exec(c || ''); return m ? pad2(+m[1]) : null; }
    // A bridge can be shared with other TDMs only if it describes a capacity breach for a time window,
    // not something specific to one driver or trailer.
    function isInheritable(code, comment) {
      if (!comment) return false;
      if (code === 'DOCK_DOOR_CONGESTION') return true;
      if (code === 'GUARD_SHACK_QUEUING') return /capacity breach/i.test(comment) && !/no capacity breach/i.test(comment) && windowStartHour(comment) != null;
      return false;
    }

    // Dock door profile: paste the table (tab separated) with a header like "Hour  11/16  11/17  11/18  Total",
    // or a simple two-column "hour  departures" list for the report day.
    function parseProfile(text, year) {
      const res = { byDate: {}, single: null, warnings: [] };
      const lines = String(text || '').split(/\r?\n/).filter(l => l.trim() !== '');
      if (!lines.length) return res;
      let dateCols = null; let headerLen = 0;
      lines.forEach(line => {
        const toks = line.indexOf('\t') >= 0 ? line.split('\t').map(t => t.trim()) : line.trim().split(/\s+/);
        const dates = [];
        toks.forEach((t, j) => { const m = /^(\d{1,2})\/(\d{1,2})$/.exec(t); if (m) dates.push({ j, a: +m[1], b: +m[2] }); });
        if (dates.length) {
          dateCols = dates.map(x => { const mo = PROFILE_DATE_ORDER === 'MD' ? x.a : x.b; const da = PROFILE_DATE_ORDER === 'MD' ? x.b : x.a; return { j: x.j, date: year + '-' + pad2(mo) + '-' + pad2(da) }; });
          headerLen = toks.length; return;
        }
        if (!/^\d{1,2}$/.test(toks[0]) || +toks[0] > 23) return;
        const h = +toks[0];
        if (dateCols) {
          if (line.indexOf('\t') < 0 && toks.length < headerLen) res.warnings.push('Row for hour ' + h + ' has blank cells. Copy the table straight from the profile (tab separated) so blank cells line up.');
          dateCols.forEach(dc => { const v = toks[dc.j]; if (v !== undefined && v !== '' && !isNaN(+v)) { (res.byDate[dc.date] = res.byDate[dc.date] || {})[h] = +v; } });
        } else {
          const v = toks[1]; if (v !== undefined && v !== '' && !isNaN(+v)) { (res.single = res.single || {})[h] = +v; }
        }
      });
      return res;
    }

    function buildModel(rows, opts) {
      opts = opts || {};
      if (!rows.length) throw new Error('No rows found in the CSV.');
      const missingCols = Object.values(COL).filter(c => !(c in rows[0]));
      if (missingCols.length) throw new Error('The CSV is missing these columns: ' + missingCols.join(', '));
      const dateCount = {};
      rows.forEach(r => { const d = (r[COL.repDate] || '').slice(0, 10); if (d) dateCount[d] = (dateCount[d] || 0) + 1; });
      const dateList = Object.keys(dateCount).sort();
      const repDate = (opts.date && dateCount[opts.date]) ? opts.date : dateList[dateList.length - 1];
      const dayRows = rows.filter(r => (r[COL.repDate] || '').slice(0, 10) === repDate);
      const byStr = (a, b) => (a[COL.sdt] < b[COL.sdt] ? -1 : a[COL.sdt] > b[COL.sdt] ? 1 : 0);
      const tdmRows = dayRows.filter(r => String(r[COL.tdm]).trim() === '1').sort(byStr);

      const toRec = r => {
        const sdt = r[COL.sdt] || ''; const over = diffMin(r[COL.adt], sdt);
        return {
          vrid: r[COL.vrid], lane: laneOf(r[COL.route]), sdt, time: sdt.slice(11, 16), hourKey: sdt.slice(0, 13),
          hourLabel: sdt.slice(11, 13) + ':00', over, status: over == null ? 'nodep' : (over > 0 ? 'after' : 'ontime'),
          code: (r[COL.code] || '').trim(), comment: cleanComment(r[COL.comment]), startDelay: diffMin(r[COL.asl], r[COL.psl]), closedLate: diffMin(r[COL.afl], r[COL.pfl])
        };
      };
      const recs = tdmRows.map(toRec);

      // Same-hour bridges: an OTD capacity-breach bridge applies to every TDM in the same SDT hour,
      // or in the hour its breach window starts. Dock door bridges win over gatehouse ones.
      const cand = {};
      const offer = (key, pri, x) => { const c = cand[key]; if (!c || pri < c.pri || (pri === c.pri && x.sdt < c.rec.sdt)) cand[key] = { pri, rec: x }; };
      dayRows.slice().sort(byStr).map(toRec).forEach(x => {
        if (!isInheritable(x.code, x.comment)) return;
        const base = x.code === 'DOCK_DOOR_CONGESTION' ? 0 : 2;
        const ws = windowStartHour(x.comment);
        if (ws != null) offer(x.sdt.slice(0, 10) + ' ' + ws, base + 1, x);
        offer(x.hourKey, base + 2, x);
      });

      // Carry-over: backlog from dock door actuals vs available doors, hour by hour.
      let dock = null;
      const prof = opts.profile;
      if (prof && (Object.keys(prof.byDate || {}).length || prof.single)) {
        const down = Math.max(0, +opts.doorsDown || 0);
        const avail = DOCK_DOOR_CAP - down;
        const byDate = Object.assign({}, prof.byDate || {});
        if (prof.single && !Object.keys(byDate).length) byDate[repDate] = prof.single;
        const ds = Object.keys(byDate).sort();
        const info = {}; let carry = 0; let origin = null;
        for (let d = ds[0]; d <= ds[ds.length - 1]; d = addDays(d, 1)) {
          for (let h = 0; h < 24; h++) {
            const key = d + ' ' + pad2(h); const v = (byDate[d] || {})[h]; const n = v == null ? 0 : v;
            const carryIn = carry; const demand = n + carryIn;
            info[key] = { date: d, hour: h, n, has: v != null, carryIn, demand, breach: n > avail, origin: carryIn > 0 ? origin : null };
            if (n > avail) origin = { label: pad2(h) + ':00', demand, n };
            carry = Math.max(0, demand - avail);
          }
        }
        const hours = Object.keys(info).filter(k => info[k].date === repDate && info[k].has).sort().map(k => Object.assign({ key: k, label: k.slice(11, 13) + ':00' }, info[k]));
        dock = { cap: DOCK_DOOR_CAP, down, avail, info, hours };
      }

      recs.forEach(x => {
        const c = cand[x.hourKey];
        if (x.comment) { x.kind = 'direct'; x.bridge = x.code ? (x.code + ' ' + D + ' ' + x.comment) : x.comment; return; }
        if (x.code && !(c && c.rec.code === x.code)) { x.kind = 'direct'; x.bridge = x.code + ' ' + D + ' ' + NO_COMMENT_TEXT; return; }
        if (c) { x.kind = 'inherited'; x.bridge = c.rec.code + ' ' + D + ' ' + c.rec.comment; x.from = c.rec.vrid; return; }
        const di = dock && dock.info[x.hourKey];
        if (di && di.carryIn > 0 && di.origin) {
          x.kind = 'carry';
          const downTxt = dock.down ? ' (' + dock.cap + '-door cap with ' + dock.down + ' door' + (dock.down > 1 ? 's' : '') + ' down)' : '';
          x.bridge = 'DOCK_DOOR_CONGESTION (carry-over) ' + D + ' Knock-on from the prior-hour dock door capacity breach. ' +
            x.hourLabel + ' had ' + di.n + ' departures vs ' + dock.avail + ' dock doors' + downTxt +
            ', but the dock was still clearing the ' + di.carryIn + '-trailer backlog carried over from the ' + di.origin.label +
            ' breach (' + di.origin.demand + ' vs ' + dock.avail + '). Late dock start' + (x.status === 'after' ? '' : ', recovered to depart on time') + '. TOMVAL.';
          return;
        }
        x.kind = 'none'; x.bridge = '';
      });

      return { site: SITE, repDate, dateList, dateCount, week: (dayRows[0] && dayRows[0][COL.week]) || '', weekday: weekday(repDate), label: ddmmyy(repDate), recs, dock, profileWarnings: (prof && prof.warnings) || [] };
    }

    function reasonOf(x) {
      const t = (x.bridge || '').trim();
      if (!t) return 'MISSING';
      if (/\(carry-over\)/i.test(t)) return 'CARRY';
      const m = /^([A-Z][A-Z_]{3,})\b/.exec(t);
      return m ? m[1] : 'MANUAL';
    }
    // Apply supervisor edits to bridge text
    function effective(m, edits) {
      const be = (edits && edits.bridge) || {};
      return m.recs.map((x, i) => {
        const y = Object.assign({}, x);
        if (be[i] != null) { const t = String(be[i]).trim(); if (t !== x.bridge) { y.bridge = t; y.kind = t ? 'edited' : 'none'; } }
        y.reason = reasonOf(y);
        return y;
      });
    }
    function stats(m, eff) {
      const s = { tot: eff.length, after: 0, ontime: 0, nodep: 0, missing: 0, direct: 0, inherited: 0, carry: 0, edited: 0, reasons: {}, hours: [] };
      const hourMap = {};
      eff.forEach(x => {
        s[x.status === 'after' ? 'after' : x.status === 'nodep' ? 'nodep' : 'ontime']++;
        if (x.reason === 'MISSING') s.missing++; else s[x.kind] = (s[x.kind] || 0) + 1;
        s.reasons[x.reason] = (s.reasons[x.reason] || 0) + 1;
        if (!(x.hourKey in hourMap)) { hourMap[x.hourKey] = { label: x.hourLabel, n: 0 }; s.hours.push(hourMap[x.hourKey]); }
        hourMap[x.hourKey].n++;
      });
      s.bridged = s.tot - s.missing;
      s.unbridged = eff.filter(x => x.reason === 'MISSING');
      s.unbridgedLate = s.unbridged.filter(x => x.status === 'after');
      s.night = eff.filter(x => +x.sdt.slice(11, 13) < NIGHT_END_HOUR).length;
      s.inheritedDD = eff.some(x => x.kind === 'inherited' && x.reason === 'DOCK_DOOR_CONGESTION');
      return s;
    }
    function reasonLabel(k, s) {
      if (k === 'DOCK_DOOR_CONGESTION' && s.inheritedDD) return REASON_LABELS[k] + ' (incl. same-hour)';
      return REASON_LABELS[k] || k.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    }
    function dockSentence(m) {
      if (!m.dock || !m.dock.hours.length) return '';
      const dk = m.dock; const capTxt = dk.down ? dk.avail + ' available doors (' + dk.cap + '-door cap with ' + dk.down + ' door' + (dk.down > 1 ? 's' : '') + ' down)' : dk.cap + '-door cap';
      const br = dk.hours.filter(h => h.breach);
      if (!br.length) { const top = dk.hours.reduce((a, b) => (b.n > a.n ? b : a)); return ' No dock door capacity breach was recorded: per the OB Dock Door Profile actuals, the busiest hour was ' + top.label + ' with ' + top.n + ' departures against the ' + capTxt + '.'; }
      return ' Per the OB Dock Door Profile actuals, ' + br.map(h => h.label + ' (' + h.n + ' vs ' + dk.avail + ')').join(', ') + ' ran over the ' + capTxt + '.';
    }
    function defaultNote(m, s) {
      let t = s.tot + ' True Dock Misses (TDM) in scope. ' + s.direct + ' ' + (s.direct === 1 ? 'has' : 'have') + ' a bridge logged in OTD';
      if (s.inherited) t += ', ' + s.inherited + ' took the bridge from an OTD capacity breach in the same hour';
      if (s.carry) t += (s.inherited ? ', and ' : ' and ') + s.carry + ' ' + (s.carry === 1 ? 'is' : 'are') + ' bridged as carry-over from the hour before';
      t += '.';
      if (s.after && !s.unbridgedLate.length) t += ' All ' + s.after + ' TDMs that left after SDT are covered.';
      t += dockSentence(m);
      t += ' That gives **' + s.bridged + ' bridged and ' + s.missing + ' with ' + UNBRIDGED_TEXT + '**.';
      if (s.nodep) t += ' ' + s.nodep + ' run' + (s.nodep > 1 ? 's have' : ' has') + ' no departure time recorded.';
      return t;
    }
    function defaultHighlight(m, s) {
      if (!s.missing) return 'All ' + s.tot + ' TDMs have a bridge.';
      if (s.unbridgedLate.length) return s.unbridgedLate.length + ' TDM' + (s.unbridgedLate.length > 1 ? 's' : '') + ' left after SDT with no reason logged (' + s.unbridgedLate.map(x => x.vrid).join(', ') + '). ' + (s.unbridgedLate.length > 1 ? 'These are' : 'This is') + ' the priority to bridge.';
      return (s.tot - s.after - s.nodep) + ' of ' + s.tot + ' TDMs still departed on time. ' + s.missing + ' TDM' + (s.missing > 1 ? 's are' : ' is') + ' with ' + UNBRIDGED_TEXT + '.';
    }
    function defaultTrends(m, s) {
      const L = [];
      const top = Object.keys(s.reasons).filter(k => k !== 'MISSING').sort((a, b) => s.reasons[b] - s.reasons[a])[0];
      if (top) L.push(reasonLabel(top, s) + ' was the main logged reason ' + D + ' ' + s.reasons[top] + ' of ' + s.tot + ' TDMs.');
      else L.push('No reason logged in OTD ' + D + ' all ' + s.tot + ' TDMs are with ' + UNBRIDGED_TEXT + '.');
      if (m.dock && m.dock.hours.length) {
        const br = m.dock.hours.filter(h => h.breach);
        if (br.length) L.push('Dock door capacity breach ' + D + ' ' + br.map(h => h.label + ' ran ' + h.n + ' vs ' + m.dock.avail).join('; ') + '.');
        else { const top2 = m.dock.hours.reduce((a, b) => (b.n > a.n ? b : a)); L.push('No dock door capacity breach ' + D + ' every hour stayed under the ' + m.dock.avail + '-door cap (busiest ' + top2.label + ' at ' + top2.n + ').'); }
      }
      if (s.night * 2 >= s.tot) L.push('Most TDMs were on the night shift ' + D + ' ' + s.night + ' of ' + s.tot + ' had an SDT before ' + pad2(NIGHT_END_HOUR) + ':00.');
      else L.push('TDMs were spread across the day ' + D + ' ' + s.night + ' of ' + s.tot + ' had an SDT before ' + pad2(NIGHT_END_HOUR) + ':00.');
      return L.join('\n');
    }

    // ---------- email-safe HTML ----------
    function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
    function linkify(e) { return e.replace(/(https?:\/\/[^\s<,)]+)/g, u => { const t = u.replace(/[.;]+$/, ''); const rest = u.slice(t.length); const name = t.split('/').filter(Boolean).pop(); return '<a href="' + t + '" style="color:' + C.link + ';"><font color="' + C.link + '">' + name + '</font></a>' + rest; }); }
    function rich(text) {
      let h = linkify(esc(text));
      h = h.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
      return h;
    }
    function td(content, o) {
      o = o || {};
      const tag = o.th ? 'th' : 'td';
      const bg = o.bg || (o.th ? C.head : '');
      const fg = o.color || (o.th ? C.headText : INK);
      let st = 'border:1px solid ' + C.grid + ';padding:6px 8px;vertical-align:top;text-align:left;' + FONT + 'font-size:12px;color:' + fg + ';';
      if (bg) st += 'background:' + bg + ';';
      if (o.bold || o.th) st += 'font-weight:700;';
      if (o.italic) st += 'font-style:italic;';
      if (o.nowrap) st += 'white-space:nowrap;';
      let inner = content;
      if (o.italic) inner = '<i>' + inner + '</i>';
      if (o.bold || o.th) inner = '<b>' + inner + '</b>';
      inner = '<font color="' + fg + '">' + inner + '</font>';
      return '<' + tag + (bg ? ' bgcolor="' + bg + '"' : '') + (o.width ? ' width="' + o.width + '"' : '') + ' style="' + st + '">' + inner + '</' + tag + '>';
    }
    const TBL = '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;">';
    function spacer(px) { return '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td style="height:' + px + 'px;line-height:' + px + 'px;font-size:1px;">&nbsp;</td></tr></table>'; }
    function section(title) {
      return spacer(14) + '<table width="100%" cellpadding="0" cellspacing="0" bgcolor="' + C.section + '" style="border-collapse:collapse;background:' + C.section + ';"><tr><td bgcolor="' + C.section + '" style="background:' + C.section + ';border-left:5px solid ' + C.sectionLine + ';padding:7px 10px;' + FONT + 'font-size:14px;font-weight:700;color:' + C.headText + ';"><font color="' + C.headText + '"><b>' + title + '</b></font></td></tr></table>' + spacer(6);
    }
    function para(html, size) { return '<p style="margin:8px 0;' + FONT + 'font-size:' + (size || 12) + 'px;color:' + INK + ';"><font color="' + INK + '">' + html + '</font></p>'; }
    function tile(n, label, bg, fg) {
      return '<td width="25%" bgcolor="' + bg + '" style="background:' + bg + ';border:3px solid #ffffff;text-align:center;padding:12px 6px;' + FONT + '">' +
        '<font color="' + fg + '"><span style="font-size:28px;font-weight:700;color:' + fg + ';line-height:1;"><b>' + n + '</b></span></font><br>' +
        '<font color="' + INK + '"><span style="font-size:11px;color:' + INK + ';">' + label + '</span></font></td>';
    }
    function statusCell(x) {
      const cl = x.closedLate == null ? td('&ndash;') : td((x.closedLate > 0 ? '+' : '') + x.closedLate + ' min', { bg: C.redBg, color: C.red, bold: true });
      if (x.status === 'after') return cl + td('+' + x.over + ' min (late)', { bg: C.redBg, color: C.red, bold: true });
      if (x.status === 'nodep') return cl + td('No departure recorded', { bg: C.soft, color: C.muted, bold: true });
      return cl + td(x.over + ' min (on time)', { bg: C.greenBg, color: C.green });
    }
    function bridgeCell(x) {
      if (x.reason === 'MISSING') return td(esc(UNBRIDGED_TEXT), { bg: C.redBg, color: C.red, italic: true });
      const tag = { inherited: ' <i>(same-hour)</i>', carry: ' <i>(carry-over)</i>' }[x.kind] || '';
      return td(rich(x.bridge) + tag);
    }

    function renderReport(m, eff, t) {
      t = t || {};
      const s = stats(m, eff);
      const actual = String(t.actual || '').trim().replace(/%$/, '');
      const target = String(t.target == null ? DEFAULT_TARGET : t.target).trim().replace(/%$/, '');
      const actualHtml = actual ? esc(actual) + '%' : '<span style="background:' + C.amberBg + ';color:' + INK + ';"><font color="' + INK + '">[X.XX]%</font></span>';
      let n = 0; const next = () => (++n) + '. ';
      let h = '<div style="max-width:960px;' + FONT + 'color:' + INK + ';font-size:13px;line-height:1.45;">';
      h += para(esc(t.greeting == null ? GREETING : t.greeting), 13);
      h += '<table width="100%" cellpadding="0" cellspacing="0" bgcolor="' + C.title + '" style="border-collapse:collapse;background:' + C.title + ';border-bottom:3px solid ' + C.titleLine + ';"><tr><td bgcolor="' + C.title + '" style="background:' + C.title + ';border-bottom:3px solid ' + C.titleLine + ';padding:10px 14px;' + FONT + 'font-size:15px;font-weight:700;color:' + C.headText + ';"><font color="' + C.headText + '"><b>TDM Deep Dive ' + m.label + ' ' + D + ' Site Target ' + esc(target) + '% actual ' + actualHtml + '</b></font></td></tr></table>';
      h += spacer(6);
      h += TBL + '<tr>' + tile(s.tot, 'Total TDM runs', C.blueBg, INK) + tile(s.after, 'Loaded after SDT', C.redBg, C.red) + tile(s.tot - s.after - s.nodep, 'Loaded on time', C.greenBg, C.green) + tile(s.missing, 'Missing bridges', C.amberBg, C.amber) + '</tr></table>';
      if (t.note) h += para('<b>Note:</b> ' + rich(t.note));
      if (t.highlight) h += '<table width="100%" cellpadding="0" cellspacing="0" bgcolor="' + C.hilite + '" style="border-collapse:collapse;background:' + C.hilite + ';margin:6px 0;"><tr><td bgcolor="' + C.hilite + '" style="background:' + C.hilite + ';padding:6px 8px;' + FONT + 'font-size:12px;color:' + INK + ';"><font color="' + INK + '">' + rich(t.highlight) + '</font></td></tr></table>';

      // 1. details
      h += section(next() + 'TDM details');
      h += TBL + '<tr>' + td('Node / lane', { th: true }) + td('VRID', { th: true }) + td('SDT', { th: true }) + td('Closed late by (vs planned finish)', { th: true }) + td('Departed vs SDT', { th: true }) + td('Bridge', { th: true }) + '</tr>';
      eff.forEach(x => { h += '<tr>' + td(esc(m.site) + '&rarr;' + esc(x.lane), { nowrap: true, bold: true }) + td(esc(x.vrid)) + td(esc(x.time)) + statusCell(x) + bridgeCell(x) + '</tr>'; });
      h += '</table>';
      h += para('<span style="font-size:11px;color:' + C.muted + ';"><font color="' + C.muted + '">' + esc(SOURCE_NOTE) + ', reporting date ' + m.label + ' (' + m.weekday + ')' + (m.week ? ', W' + esc(m.week) : '') + '.' + (m.dock ? ' ' + esc(PROFILE_SOURCE_NOTE) : '') + '<br><b>Closed late by</b> = actual finish loading minus planned finish loading (SDT &minus; 30 min). <b>Departed vs SDT</b> = actual departure minus SDT; positive means it left late.</font></span>', 11);

      // 2. when & reasons
      h += section(next() + 'When the TDMs happened &amp; reasons');
      let left = TBL + '<tr>' + td('SDT hour', { th: true }) + td('TDMs', { th: true }) + '</tr>';
      s.hours.forEach(x => { left += '<tr>' + td(x.label) + td(x.n) + '</tr>'; });
      left += '</table>';
      const keys = Object.keys(s.reasons).sort((a, b) => (a === 'MISSING' ? -1 : b === 'MISSING' ? 1 : s.reasons[b] - s.reasons[a]));
      let right = TBL + '<tr>' + td('Reason / bridge code', { th: true }) + td('Count', { th: true }) + '</tr>';
      keys.forEach(k => { right += '<tr>' + (k === 'MISSING' ? td(esc(reasonLabel(k, s)), { bg: C.redBg, color: C.red }) : td(esc(reasonLabel(k, s)))) + td(s.reasons[k]) + '</tr>'; });
      right += '<tr>' + td('Total TDMs', { bg: C.soft, bold: true }) + td(s.tot, { bg: C.soft, bold: true }) + '</tr></table>';
      if (m.dock && m.dock.hours.length) {
        right += spacer(10) + para('<b>Dock door actuals vs cap</b>');
        right += TBL + '<tr>' + td('Hour', { th: true }) + td('Departures', { th: true }) + td('Cap', { th: true }) + td('Status', { th: true }) + '</tr>';
        m.dock.hours.forEach(x => {
          let st;
          if (x.n > m.dock.avail) st = td('Over cap (+' + (x.n - m.dock.avail) + ')', { bg: C.redBg, color: C.red, bold: true });
          else if (x.n === m.dock.avail) st = td('At cap', { bg: C.amberBg, color: C.amber, bold: true });
          else st = td('Under cap', { bg: C.greenBg, color: C.green });
          right += '<tr>' + td(x.label) + td(x.n) + td(m.dock.avail) + st + '</tr>';
        });
        right += '</table>';
      }
      h += '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;"><tr><td width="40%" valign="top" style="vertical-align:top;padding-right:12px;">' + left + '</td><td width="60%" valign="top" style="vertical-align:top;">' + right + '</td></tr></table>';

      // 3. key trends
      const lines = String(t.trends || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
      if (lines.length) {
        h += section(next() + 'Key trends');
        h += '<ul style="margin:6px 0 0;padding-left:18px;' + FONT + 'font-size:12px;color:' + INK + ';">';
        lines.forEach(l => {
          let li = rich(l.replace(/^[-*\u2022]\s*/, ''));
          if (li.indexOf('<b>') < 0) { const k = li.indexOf(' ' + D + ' '); if (k > 0) li = '<b>' + li.slice(0, k) + '</b>' + li.slice(k); }
          h += '<li style="margin-bottom:6px;"><font color="' + INK + '">' + li + '</font></li>';
        });
        h += '</ul>';
      }

      // 4. Ops to bridge
      if (s.unbridged.length) {
        h += section(next() + esc(UNBRIDGED_TEXT));
        h += TBL + '<tr>' + td('Node / lane', { th: true }) + td('VRID', { th: true }) + td('SDT', { th: true }) + '</tr>';
        s.unbridged.forEach(x => {
          h += '<tr>' + td(esc(m.site) + '&rarr;' + esc(x.lane), { nowrap: true, bold: true }) + td(esc(x.vrid)) + td(esc(x.time)) + '</tr>';
        });
        h += '</table>';
      }

      // optional actions
      const acts = String(t.actions || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
      if (acts.length) {
        h += section(next() + 'Actions');
        h += TBL + '<tr>' + td('#', { th: true, width: '5%' }) + td('Action', { th: true }) + td('Owner', { th: true, width: '20%' }) + '</tr>';
        acts.forEach((a, i) => { const p = a.split('|'); h += '<tr>' + td(i + 1) + td(rich(p[0].trim())) + td(rich((p[1] || '').trim()), { nowrap: true }) + '</tr>'; });
        h += '</table>';
      }
      h += '</div>';
      return h;
    }

    return { parseCSV, parseProfile, buildModel, effective, stats, defaultNote, defaultHighlight, defaultTrends, renderReport, reasonLabel, ddmmyy };
  })();
  // ==CORE END==

  // =====================================================================
  //  BROWSER UI
  // =====================================================================
  // Outlook enforces Trusted Types: every innerHTML write goes through this helper.
  // [HUB] uses the shared setHTML() / Trusted Types policy created at the top of the script.

  const S = {
    rows: null, model: null, date: null,
    profileText: '', doorsDown: 0,
    target: GM_getValue('tdm_target', DEFAULT_TARGET), actual: '',
    edits: { bridge: {} }, chase: {}, note: '', highlight: '', trends: '', actions: '', touched: {}
  };
  let panel = null; let previewTimer = null;

  const css = `
#tdm-panel{position:absolute;top:0;right:0;bottom:0;left:0;background:#fff;font:13px Segoe UI,Arial,sans-serif;color:#1f2937;display:flex;flex-direction:column}
#tdm-panel *{box-sizing:border-box}
#tdm-panel .tdm-top{display:flex;align-items:center;gap:8px;padding:10px 14px;background:#cc9a1e;color:#1f2937;border-bottom:3px solid #7a5c00}
#tdm-panel .tdm-top b{font-size:15px;flex:1;color:#1f2937}
#tdm-panel button{font:13px Segoe UI,Arial,sans-serif;padding:6px 12px;border:1px solid #2563eb;background:#fff;color:#1f2937;border-radius:4px;cursor:pointer}
#tdm-panel button.tdm-primary{background:#2563eb;color:#fff}
#tdm-panel .tdm-body{flex:1;display:flex;min-height:0}
#tdm-panel .tdm-left{width:48%;overflow:auto;padding:12px 14px;border-right:1px solid #d1d5db}
#tdm-panel .tdm-right{width:52%;overflow:auto;padding:12px 14px;background:#f9fafb}
#tdm-panel h4{margin:14px 0 6px;padding:5px 8px;background:#cc9a1e;color:#1f2937;border-left:5px solid #7a5c00;font-size:13px}
#tdm-panel label{display:block;margin:6px 0 2px;font-weight:600;font-size:12px}
#tdm-panel input[type=text],#tdm-panel input[type=number],#tdm-panel textarea,#tdm-panel select{width:100%;font:12px Segoe UI,Arial,sans-serif;padding:5px;border:1px solid #9ca3af;border-radius:3px;color:#1f2937;background:#fff}
#tdm-panel textarea{resize:vertical}
#tdm-panel .tdm-row{display:flex;gap:8px}
#tdm-panel .tdm-row>div{flex:1}
#tdm-panel .tdm-msg{margin:8px 0;padding:6px 8px;border-radius:3px;font-size:12px}
#tdm-panel .tdm-msg.err{background:#fee2e2;color:#991b1b}
#tdm-panel .tdm-msg.warn{background:#fef3c7;color:#92400e}
#tdm-panel .tdm-msg.ok{background:#dcfce7;color:#166534}
#tdm-panel table.tdm-edit{border-collapse:collapse;width:100%;font-size:11px}
#tdm-panel table.tdm-edit td,#tdm-panel table.tdm-edit th{border:1px solid #d1d5db;padding:3px 4px;vertical-align:top;text-align:left}
#tdm-panel table.tdm-edit th{background:#e0b84a;color:#1f2937}
#tdm-panel table.tdm-edit textarea{min-height:44px;font-size:11px}
#tdm-panel .tdm-hint{font-size:11px;color:#4b5563;margin:2px 0}`;

  function addStyle() {
    if (document.getElementById('tdm-style')) return;
    const st = document.createElement('style'); st.id = 'tdm-style'; st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
  }

  const $ = id => panel.querySelector('#' + id);
  function msg(text, kind) { const el = $('tdm-msg'); if (!text) { setHTML(el, ''); return; } setHTML(el, '<div class="tdm-msg ' + (kind || 'ok') + '"></div>'); el.firstChild.textContent = text; }

  function openPanel(container) {
    addStyle();
    if (panel) { panel.style.display = 'flex'; return; }
    panel = document.createElement('div'); panel.id = 'tdm-panel';
    setHTML(panel, `
<div class="tdm-top"><b>\uD83D\uDCCA ${SITE} TDM Daily Deep Dive</b>
  <button type="button" id="tdm-copy" class="tdm-primary">\uD83D\uDCCB Copy for Outlook</button>
  <button type="button" id="tdm-dl">\u2B07 Download HTML</button></div>
<div class="tdm-body">
 <div class="tdm-left">
  <h4>1. Inputs</h4>
  <label>RTT raw export (.csv)</label>
  <input type="file" id="tdm-file" accept=".csv,text/csv">
  <div class="tdm-hint">Or paste the CSV text below.</div>
  <textarea id="tdm-csv" rows="3" placeholder="Paste the raw CSV here"></textarea>
  <div id="tdm-datewrap" style="display:none"><label>Reporting date</label><select id="tdm-date"></select></div>
  <label>OB Dock Door Profile - Actuals (optional, paste the table)</label>
  <textarea id="tdm-profile" rows="4" placeholder="Hour&#9;11/16&#9;11/17&#9;11/18&#9;Total&#10;0&#9;11&#9;10&#9;9&#9;30&#10;..."></textarea>
  <div class="tdm-hint">Used for the dock door table and carry-over bridges. The CSV's "Scheduled Trucks per SDT Hour" column is not used.</div>
  <div class="tdm-row">
   <div><label>Dock doors down</label><input type="number" id="tdm-down" min="0" value="0"></div>
   <div><label>Site target %</label><input type="text" id="tdm-target"></div>
   <div><label>Actual %</label><input type="text" id="tdm-actual" placeholder="e.g. 14.81"></div>
  </div>
  <div style="margin-top:8px"><button type="button" id="tdm-build" class="tdm-primary">Build report</button></div>
  <div id="tdm-msg"></div>
  <div id="tdm-edit"></div>
 </div>
 <div class="tdm-right"><div class="tdm-hint">Live preview - this is exactly what gets copied.</div><div id="tdm-preview"></div></div>
</div>`);
    container.appendChild(panel);
    $('tdm-target').value = S.target;
    $('tdm-file').addEventListener('change', e => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      const rd = new FileReader(); rd.onload = () => { $('tdm-csv').value = rd.result; S.date = null; build(); }; rd.readAsText(f);
    });
    $('tdm-build').addEventListener('click', () => { build(); });
    $('tdm-date').addEventListener('change', e => { S.date = e.target.value; build(); });
    $('tdm-profile').addEventListener('change', () => { if (S.rows) build(true); });
    $('tdm-down').addEventListener('change', () => { if (S.rows) build(true); });
    $('tdm-target').addEventListener('input', e => { S.target = e.target.value.trim().replace(/%$/, ''); GM_setValue('tdm_target', S.target); schedulePreview(); });
    $('tdm-actual').addEventListener('input', e => { S.actual = e.target.value; schedulePreview(); });
    $('tdm-copy').addEventListener('click', copyReport);
    $('tdm-dl').addEventListener('click', downloadReport);
    setHTML($('tdm-preview'), '<p style="color:#4b5563">Upload or paste the raw export, then click <b>Build report</b>.</p>');
  }

  function build(keepEdits) {
    try {
      const text = $('tdm-csv').value;
      if (!text.trim()) { msg('Upload or paste the raw CSV first.', 'err'); return; }
      S.rows = TDM.parseCSV(text);
      const firstDate = (S.rows.find(r => r[COL.repDate]) || {})[COL.repDate] || '';
      const year = firstDate.slice(0, 4) || String(new Date().getFullYear());
      const prof = TDM.parseProfile($('tdm-profile').value, year);
      S.doorsDown = +$('tdm-down').value || 0;
      const m = TDM.buildModel(S.rows, { date: S.date, profile: prof, doorsDown: S.doorsDown });
      S.model = m; S.date = m.repDate;
      const dw = $('tdm-datewrap'); const sel = $('tdm-date');
      if (m.dateList.length > 1) {
        dw.style.display = 'block';
        setHTML(sel, m.dateList.map(d => '<option value="' + d + '"' + (d === m.repDate ? ' selected' : '') + '>' + TDM.ddmmyy(d) + ' (' + m.dateCount[d] + ' rows)</option>').join(''));
      } else { dw.style.display = 'none'; }
      if (!keepEdits) { S.edits = { bridge: {} }; S.chase = {}; S.touched = {}; }
      regenText();
      renderEditor();
      const warn = [];
      if (m.dateList.length > 1) warn.push('This file has ' + m.dateList.length + ' reporting dates (' + m.dateList.map(TDM.ddmmyy).join(', ') + '). Showing ' + m.label + '. Check you exported the right day.');
      if (!m.recs.length) warn.push('No rows with True Dock Miss = 1 for ' + m.label + '.');
      if ($('tdm-profile').value.trim() && !m.dock) warn.push('Could not read the dock door profile. Paste it with the Hour column and date headers (e.g. 11/18).');
      if (m.dock && !m.dock.hours.length) warn.push('The dock door profile has no column for ' + m.label + '.');
      m.profileWarnings.forEach(w => warn.push(w));
      const st = TDM.stats(m, TDM.effective(m, S.edits));
      msg((warn.length ? warn.join(' ') + ' ' : '') + 'Built ' + m.label + ': ' + st.tot + ' TDMs, ' + st.after + ' after SDT, ' + st.missing + ' missing bridges.', warn.length ? 'warn' : 'ok');
      schedulePreview(true);
    } catch (e) { console.error(e); msg(e.message || String(e), 'err'); }
  }

  function regenText() {
    const m = S.model; const st = TDM.stats(m, TDM.effective(m, S.edits));
    if (!S.touched.note) S.note = TDM.defaultNote(m, st);
    if (!S.touched.highlight) S.highlight = TDM.defaultHighlight(m, st);
    if (!S.touched.trends) S.trends = TDM.defaultTrends(m, st);
  }

  function renderEditor() {
    const m = S.model; const eff = TDM.effective(m, S.edits);
    const src = { direct: 'OTD', inherited: 'Same hour', carry: 'Carry-over', none: '-', edited: 'Edited' };
    let h = '<h4>2. Bridges (edit any text - clear it to send back to ' + UNBRIDGED_TEXT + ')</h4><table class="tdm-edit"><tr><th>VRID / lane</th><th>SDT</th><th>Status</th><th>Source</th><th style="width:60%">Bridge</th></tr>';
    eff.forEach((x, i) => {
      const stt = x.status === 'after' ? 'After SDT +' + x.over : x.status === 'nodep' ? 'No departure' : 'On time ' + x.over;
      h += '<tr><td><b>' + esc(x.vrid) + '</b><br>' + esc(x.lane) + '</td><td>' + esc(x.time) + '</td><td>' + esc(stt) + '</td><td data-src="' + i + '">' + src[x.kind] + '</td><td><textarea data-bridge="' + i + '"></textarea></td></tr>';
    });
    h += '</table>';
    h += '<h4>3. Commentary</h4><label>Note (use **text** for bold)</label><textarea id="tdm-note" rows="5"></textarea>' +
      '<label>Yellow highlight line</label><textarea id="tdm-hi" rows="2"></textarea>' +
      '<label>Key trends (one bullet per line; text before " \u2014 " is bold)</label><textarea id="tdm-trends" rows="6"></textarea>' +
      '<div style="margin-top:6px"><button type="button" id="tdm-regen">Reset commentary to auto text</button></div>' +
      '<h4>4. Actions / owners (optional)</h4><div class="tdm-hint">One per line as: action | owner. Leave empty to leave the section out (current format).</div><textarea id="tdm-actions" rows="3"></textarea>';
    setHTML($('tdm-edit'), h);
    panel.querySelectorAll('textarea[data-bridge]').forEach(ta => {
      const i = +ta.getAttribute('data-bridge'); ta.value = eff[i].bridge || '';
      ta.addEventListener('input', () => { S.edits.bridge[i] = ta.value; regenText(); syncText(); updateSources(); schedulePreview(); });
    });
    syncText();
    $('tdm-note').addEventListener('input', e => { S.note = e.target.value; S.touched.note = true; schedulePreview(); });
    $('tdm-hi').addEventListener('input', e => { S.highlight = e.target.value; S.touched.highlight = true; schedulePreview(); });
    $('tdm-trends').addEventListener('input', e => { S.trends = e.target.value; S.touched.trends = true; schedulePreview(); });
    $('tdm-actions').value = S.actions;
    $('tdm-actions').addEventListener('input', e => { S.actions = e.target.value; schedulePreview(); });
    $('tdm-regen').addEventListener('click', () => { S.touched = {}; regenText(); syncText(); schedulePreview(); });
  }
  function updateSources() {
    const eff = TDM.effective(S.model, S.edits); const src = { direct: 'OTD', inherited: 'Same hour', carry: 'Carry-over', none: '-', edited: 'Edited' };
    panel.querySelectorAll('td[data-src]').forEach(td => { const x = eff[+td.getAttribute('data-src')]; td.textContent = x.reason === 'MISSING' ? '-' : src[x.kind]; });
  }
  function syncText() { $('tdm-note').value = S.note; $('tdm-hi').value = S.highlight; $('tdm-trends').value = S.trends; }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  function reportHTML() {
    if (!S.model) return '';
    return TDM.renderReport(S.model, TDM.effective(S.model, S.edits), {
      target: S.target, actual: S.actual, note: S.note, highlight: S.highlight, trends: S.trends, actions: S.actions
    });
  }
  function schedulePreview(now) {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => { if (S.model) setHTML($('tdm-preview'), reportHTML()); }, now ? 0 : 250);
  }

  async function copyReport() {
    if (!S.model) { msg('Build the report first.', 'err'); return; }
    const html = reportHTML();
    const plain = $('tdm-preview').innerText || '';
    try {
      if (typeof GM_setClipboard === 'function') {
        GM_setClipboard(html, { type: 'html', mimetype: 'text/html' });
        msg('Copied. Click into the Outlook message body and press Ctrl+V.', 'ok'); return;
      }
    } catch (e) { console.warn('[TDM] GM_setClipboard failed', e); }
    try {
      if (navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]);
        msg('Copied. Click into the Outlook message body and press Ctrl+V.', 'ok'); return;
      }
    } catch (e) { console.warn('[TDM] navigator.clipboard failed', e); }
    try {
      const onCopy = ev => { ev.clipboardData.setData('text/html', html); ev.clipboardData.setData('text/plain', plain); ev.preventDefault(); };
      document.addEventListener('copy', onCopy, { once: true });
      const ok = document.execCommand('copy');
      msg(ok ? 'Copied. Click into the Outlook message body and press Ctrl+V.' : 'Copy was blocked by the browser. Use Download HTML instead.', ok ? 'ok' : 'err');
    } catch (e) { msg('Copy failed: ' + e.message + '. Use Download HTML instead.', 'err'); }
  }

  function downloadReport() {
    if (!S.model) { msg('Build the report first.', 'err'); return; }
    const doc = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>TDM Deep Dive ' + SITE + ' ' + S.model.label + '</title></head><body style="margin:0;padding:16px;background:#ffffff;">' + reportHTML() + '</body></html>';
    const url = URL.createObjectURL(new Blob([doc], { type: 'text/html;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'TDM_Deep_Dive_' + SITE + '_' + S.model.label + '.html';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  return { core: TDM, mount: container => openPanel(container) };
})();

