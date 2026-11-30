
  /* =====================================================================
     MODULE: DXW3 Near Misses (Safety > Austin narratives) - new in v1.4.0
     Builds the Austin title + narrative as plain text. Nothing is emailed,
     so it copies plain text (Austin text boxes don't take formatting).
     ===================================================================== */
  const NEARMISS_MODULE = (function () {
    'use strict';
    const N = CONFIG.nearMiss;
    const store = hubStore('nm_');

    // Each issue: title wording, how the breach is described, root-cause wording, what the driver was spoken to about.
    // Edit wording here once for everyone.
    const ISSUES = [
      { id: 'hazard',   label: 'Not using hazard lights',
        title: 'Hazard Lights Not In Use',
        breach: 'failing to have their hazard lights activated whilst in the yard',
        root: 'failed to activate hazard lights whilst operating in the yard',
        talk: 'hazard light requirements' },
      { id: 'seatbelt', label: 'No seatbelt',
        title: 'No Seatbelt Worn',
        breach: 'not wearing a seatbelt whilst driving in the yard',
        root: 'failed to wear a seatbelt whilst driving in the yard',
        talk: 'seatbelt requirements' },
      { id: 'speed',    label: 'Speeding',
        title: 'Speeding',
        breach: 'driving above the site\'s yard speed limit',
        root: 'drove above the site\'s yard speed limit',
        talk: 'the yard speed limit' },
      { id: 'hivis',    label: 'No Hi-Vis',
        title: 'No Hi-Vis Worn',
        breach: 'not wearing a hi-vis vest whilst out of their vehicle in the yard',
        root: 'failed to wear a hi-vis vest whilst out of their vehicle in the yard',
        talk: 'hi-vis PPE requirements' },
      { id: 'shoes',    label: 'No Safety Shoes',
        title: 'No Safety Footwear Worn',
        breach: 'not wearing safety footwear whilst out of their vehicle in the yard',
        root: 'failed to wear safety footwear whilst out of their vehicle in the yard',
        talk: 'safety footwear PPE requirements' },
      { id: 'language', label: 'Aggressive language',
        title: 'Aggressive Language Towards Site Staff',
        breach: 'using aggressive language towards site staff',
        root: 'used aggressive language towards site staff',
        talk: 'the site\'s expected standards of behaviour' },
      { id: 'ignore',   label: 'Ignoring safety instructions',
        title: 'Ignoring Safety Instructions',
        breach: 'ignoring safety instructions given by site staff',
        root: 'ignored safety instructions given by site staff',
        talk: 'following safety instructions given by site staff' },
      { id: '5s',       label: 'Not parked in 5S',
        title: 'Vehicle Not Parked in Designated Parking Space',
        breach: 'not parking their vehicle in the designated parking spaces',
        root: 'failed to park in the designated parking spaces',
        talk: 'the designated parking requirements' },
      { id: 'reverse',  label: 'Not reverse parked',
        title: 'Vehicle Not Reverse Parked',
        breach: 'not reverse parking their vehicle into the parking space',
        root: 'failed to reverse park their vehicle',
        talk: 'reverse parking requirements' },
      { id: 'overtake', label: 'Overtaking',
        title: 'Overtaking in the Yard',
        breach: 'overtaking another vehicle in the yard',
        root: 'overtook another vehicle in the yard',
        talk: 'the no-overtaking rule' }
    ];
    const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
    const ORDER = ['firstly', 'secondly', 'thirdly', 'fourthly', 'fifthly', 'sixthly', 'seventhly', 'eighthly', 'ninthly', 'tenthly'];

    function ukDate(iso) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : String(iso || ''); }
    function todayIso() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
    function listAnd(a) { return a.length <= 1 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
    function or(v, d) { v = String(v == null ? '' : v).trim(); return v || d; }

    // Pure function: inputs -> { title, narrative }. Order of issues = order they were ticked.
    function narrative(o) {
      const iss = (o.issues || []).map(id => ISSUES.find(x => x.id === id)).filter(Boolean);
      const site = N.SITE, loc = or(o.location, 'Outbound Yard'), who = or(o.person, N.DEFAULT_PERSON);
      const title = site + ' - ' + loc + ' - Near Miss (' + (iss.length ? iss.map(x => x.title).join(' / ') : '[select an issue]') + ')';
      let breach;
      if (!iss.length) breach = 'failed to comply with the site\'s ' + N.RULES_LINE + '.';
      else if (iss.length === 1) breach = 'failed to comply with the site\'s ' + N.RULES_LINE + ' by ' + iss[0].breach + '.';
      else {
        const parts = iss.map((x, i) => (i === iss.length - 1 ? 'and ' + (iss.length > 2 ? 'finally' : ORDER[i]) : ORDER[i]) + ' by ' + x.breach);
        breach = 'failed to comply with the site\'s ' + N.RULES_LINE + ' in ' + (WORDS[iss.length] || iss.length) + ' ways; ' +
          (iss.length === 2 ? parts[0] + ', ' + parts[1] : parts.slice(0, -1).join(', ') + ', ' + parts[parts.length - 1]) + '.';
      }
      const observer = or(o.observer, 'TOM Lead');
      const an = /^[aeiou]/i.test(observer) ? 'An' : 'A';
      const informed = or(o.informed, 'TAM');
      const s = [];
      s.push('On ' + or(ukDate(o.date), '[date]') + ' at ' + or(o.time, '[time]') + ' a ' + who + ' was operating in ' + site + '\'s ' + loc + '.');
      s.push('Upon arriving in the ' + (/yard/i.test(loc) ? 'yard' : loc.toLowerCase()) + ', the driver ' + breach);
      s.push(an + ' ' + observer + ' in the area observed the breach and immediately challenged the driver, informing the relevant manager.');
      if (o.extra && String(o.extra).trim()) s.push(String(o.extra).trim().replace(/([^.!?])$/, '$1.'));
      s.push('The weather conditions at the time were: ' + or(o.weather, 'Fine') + ' and visibility was ' + or(o.visibility, 'Good') + '.');
      s.push('VRID: ' + or(o.vrid, 'N/A') + ' - CARRIER: ' + or(o.carrier, 'N/A') + ' - VEHICLE TYPE: ' + or(o.vehicle, 'Van') + ' - REG: ' + or(o.reg, 'N/A').toUpperCase() + '.');
      s.push('Resulting damage: ' + or(o.damage, 'NONE') + '.');
      s.push('Root cause: ' + who + ' ' + (iss.length ? listAnd(iss.map(x => x.root)) : 'failed to comply with site rules') + ', failing to adhere to ' + site + '\'s ' + N.RULES_LINE + '.');
      const talk = iss.map(x => x.talk).concat(['yard safety rules']);
      let act = 'Immediate Actions Taken: Driver was challenged and spoken to regarding ' + listAnd(talk) + '. ' + N.ESCALATION_LINE.replace('{DSP}', N.CARRIER_DSP);
      if (o.actions && String(o.actions).trim()) act += ' ' + String(o.actions).trim().replace(/([^.!?])$/, '$1.');
      act += ' ' + observer + ' informed the ' + informed + ' of the incident.';
      s.push(act);
      s.push('Case entered into Austin by ' + or(o.enteredBy, N.ENTERED_BY) + ' on ' + or(ukDate(o.entered), '[date]') + '.');
      return { title, narrative: s.join(' ') };
    }

    let panel = null; let picked = [];
    const css = `
#nm-panel{position:absolute;top:0;right:0;bottom:0;left:0;background:#fff;display:flex;flex-direction:column;font:13px Segoe UI,Arial,sans-serif;color:#1f2937}
#nm-panel *{box-sizing:border-box}
#nm-panel .nm-top{display:flex;align-items:center;gap:8px;padding:10px 14px;background:#fde68a;border-bottom:3px solid #b45309}
#nm-panel .nm-top b{flex:1;font-size:15px}
#nm-panel button{font:13px Segoe UI,Arial,sans-serif;padding:6px 12px;border:1px solid #b45309;background:#fff;color:#1f2937;border-radius:4px;cursor:pointer}
#nm-panel button.nm-primary{background:#fde68a;font-weight:600}
#nm-panel .nm-body{flex:1;display:flex;min-height:0}
#nm-panel .nm-left{width:46%;overflow:auto;padding:12px 14px;border-right:1px solid #d1d5db}
#nm-panel .nm-right{width:54%;overflow:auto;padding:12px 14px;background:#f9fafb}
#nm-panel h4{margin:14px 0 6px;padding:5px 8px;background:#fef3c7;border-left:5px solid #b45309;font-size:13px}
#nm-panel label{display:block;margin:6px 0 2px;font-weight:600;font-size:12px}
#nm-panel input[type=text],#nm-panel input[type=date],#nm-panel input[type=time],#nm-panel select,#nm-panel textarea{width:100%;font:12px Segoe UI,Arial,sans-serif;padding:5px;border:1px solid #9ca3af;border-radius:3px;color:#1f2937;background:#fff}
#nm-panel .nm-row{display:flex;gap:8px}
#nm-panel .nm-row>div{flex:1;min-width:0}
#nm-panel .nm-issues{display:grid;grid-template-columns:1fr 1fr;gap:4px 10px}
#nm-panel .nm-issues label{font-weight:400;margin:0;display:flex;align-items:center;gap:6px;padding:4px 6px;border:1px solid #e5e7eb;border-radius:4px;cursor:pointer}
#nm-panel .nm-issues label.on{background:#fee2e2;border-color:#b91c1c}
#nm-panel .nm-out{background:#fff;border:1px solid #d1d5db;border-radius:4px;padding:10px;white-space:pre-wrap;line-height:1.5}
#nm-panel .nm-hint{font-size:11px;color:#4b5563;margin:2px 0}
#nm-panel .nm-msg{margin:8px 0;padding:6px 8px;border-radius:3px;font-size:12px}`;

    function addStyle() {
      if (document.getElementById('nm-style')) return;
      const st = document.createElement('style'); st.id = 'nm-style'; st.textContent = css;
      (document.head || document.documentElement).appendChild(st);
    }
    const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const opts = (list, sel) => list.map(v => '<option' + (v === sel ? ' selected' : '') + '>' + esc(v) + '</option>').join('');

    function read() {
      const q = id => panel.querySelector('#' + id).value;
      return { date: q('nm-date'), time: q('nm-time'), location: q('nm-loc'), person: q('nm-person'), issues: picked.slice(),
        observer: q('nm-obs'), informed: q('nm-inf'), weather: q('nm-weather'), visibility: q('nm-vis'),
        vrid: q('nm-vrid'), carrier: q('nm-carrier'), vehicle: q('nm-vehicle'), reg: q('nm-reg'), damage: q('nm-damage'),
        extra: q('nm-extra'), actions: q('nm-actions'), enteredBy: q('nm-by'), entered: q('nm-entered') };
    }
    function msg(t, bad) {
      const el = panel.querySelector('#nm-msg');
      if (!t) { setHTML(el, ''); return; }
      setHTML(el, '<div class="nm-msg" style="background:' + (bad ? '#fee2e2;color:#991b1b' : '#dcfce7;color:#166534') + ';"></div>');
      el.firstChild.textContent = t;
    }
    function refresh() {
      const o = read();
      const r = narrative(o);
      panel.querySelector('#nm-title-out').textContent = r.title;
      panel.querySelector('#nm-text-out').textContent = r.narrative;
      const miss = [];
      if (!o.date) miss.push('date'); if (!o.time) miss.push('time'); if (!picked.length) miss.push('at least one issue');
      msg(miss.length ? 'Still needed: ' + miss.join(', ') + '.' : '', true);
      ['loc', 'person', 'obs', 'inf', 'by'].forEach(k => store.set(k, panel.querySelector('#nm-' + k).value));
    }
    function copyText(text, what) {
      const done = ok => msg(ok ? what + ' copied - paste it into Austin with Ctrl+V.' : 'Copy failed - select the text in the preview and press Ctrl+C.', !ok);
      try { if (typeof GM_setClipboard === 'function') { GM_setClipboard(text, { type: 'text', mimetype: 'text/plain' }); done(true); return; } } catch (e) { /* fall through */ }
      try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(() => done(true), () => done(false)); return; } } catch (e) { /* fall through */ }
      done(false);
    }

    function mount(container) {
      addStyle();
      panel = document.createElement('div'); panel.id = 'nm-panel';
      const inp = (id, label, val, ph, type) => '<div><label>' + label + '</label><input type="' + (type || 'text') + '" id="' + id + '" value="' + esc(val || '') + '" placeholder="' + esc(ph || '') + '"></div>';
      const sel = (id, label, list, val) => '<div><label>' + label + '</label><select id="' + id + '">' + opts(list, val) + '</select></div>';
      setHTML(panel, `
<div class="nm-top"><b>\uD83E\uDDBA ${esc(N.SITE)} ${esc(N.CARRIER_DSP)} Near Miss - Austin narrative</b>
  <button type="button" id="nm-copy-title">\uD83D\uDCCB Copy title</button>
  <button type="button" id="nm-copy-text" class="nm-primary">\uD83D\uDCCB Copy narrative</button>
  <button type="button" id="nm-reset">New near miss</button></div>
<div class="nm-body">
 <div class="nm-left">
  <h4>1. When &amp; where</h4>
  <div class="nm-row">${inp('nm-date', 'Date', '', '', 'date')}${inp('nm-time', 'Time', '', '', 'time')}</div>
  <div class="nm-row">${sel('nm-loc', 'Location', N.LOCATIONS, store.get('loc', N.LOCATIONS[0]))}${inp('nm-person', 'Who', store.get('person', N.DEFAULT_PERSON))}</div>
  <h4>2. Issues (tick in the order you want them written)</h4>
  <div class="nm-issues" id="nm-issues">${ISSUES.map(x => '<label data-id="' + x.id + '"><input type="checkbox" value="' + x.id + '"> ' + esc(x.label) + '</label>').join('')}</div>
  <h4>3. Response</h4>
  <div class="nm-row">${sel('nm-obs', 'Observed / challenged by', N.OBSERVERS, store.get('obs', N.OBSERVERS[0]))}${sel('nm-inf', 'Informed', N.INFORMED, store.get('inf', N.INFORMED[0]))}</div>
  <label>Extra detail on what happened (optional)</label><textarea id="nm-extra" rows="2" placeholder="e.g. The driver was parked across the walkway next to door 12."></textarea>
  <label>Extra actions taken (optional)</label><textarea id="nm-actions" rows="2" placeholder="e.g. Driver's badge details passed to the DSP."></textarea>
  <h4>4. Conditions &amp; vehicle</h4>
  <div class="nm-row">${sel('nm-weather', 'Weather', N.WEATHER, N.WEATHER[0])}${sel('nm-vis', 'Visibility', N.VISIBILITY, N.VISIBILITY[0])}</div>
  <div class="nm-row">${inp('nm-vrid', 'VRID', 'N/A')}${inp('nm-carrier', 'Carrier', 'N/A')}</div>
  <div class="nm-row">${inp('nm-vehicle', 'Vehicle type', 'Van')}${inp('nm-reg', 'Reg', '', 'e.g. LC21 OXZ')}</div>
  ${inp('nm-damage', 'Resulting damage', 'NONE')}
  <h4>5. Austin</h4>
  <div class="nm-row">${inp('nm-by', 'Entered by', store.get('by', N.ENTERED_BY))}${inp('nm-entered', 'Date entered', todayIso(), '', 'date')}</div>
  <div id="nm-msg"></div>
 </div>
 <div class="nm-right">
  <div class="nm-hint">Austin title</div><div class="nm-out" id="nm-title-out" style="font-weight:700;"></div>
  <div class="nm-hint" style="margin-top:12px;">Austin narrative - this is exactly what gets copied</div><div class="nm-out" id="nm-text-out"></div>
 </div>
</div>`);
      container.appendChild(panel);
      panel.querySelectorAll('input,select,textarea').forEach(el => { el.addEventListener('input', refresh); el.addEventListener('change', refresh); });
      panel.querySelectorAll('#nm-issues input').forEach(cb => cb.addEventListener('change', () => {
        picked = picked.filter(x => x !== cb.value); if (cb.checked) picked.push(cb.value);
        cb.parentNode.className = cb.checked ? 'on' : ''; refresh();
      }));
      panel.querySelector('#nm-copy-title').addEventListener('click', () => copyText(narrative(read()).title, 'Title'));
      panel.querySelector('#nm-copy-text').addEventListener('click', () => copyText(narrative(read()).narrative, 'Narrative'));
      panel.querySelector('#nm-reset').addEventListener('click', () => {
        ['nm-date', 'nm-time', 'nm-reg', 'nm-extra', 'nm-actions'].forEach(id => { panel.querySelector('#' + id).value = ''; });
        panel.querySelector('#nm-vrid').value = 'N/A'; panel.querySelector('#nm-carrier').value = 'N/A'; panel.querySelector('#nm-vehicle').value = 'Van'; panel.querySelector('#nm-damage').value = 'NONE';
        panel.querySelector('#nm-weather').value = N.WEATHER[0]; panel.querySelector('#nm-vis').value = N.VISIBILITY[0];
        panel.querySelector('#nm-entered').value = todayIso();
        picked = []; panel.querySelectorAll('#nm-issues input').forEach(cb => { cb.checked = false; cb.parentNode.className = ''; });
        refresh();
      });
      refresh();
    }
    return { narrative, ISSUES, mount };
  })();

