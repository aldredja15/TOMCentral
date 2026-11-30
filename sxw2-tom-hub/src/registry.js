  /* =====================================================================
     REPORT REGISTRY - add a report by adding one entry here
     mount(container) is called once; the report then stays alive in the
     session, so its inputs and build survive switching between reports.
     ===================================================================== */
  // sections = the sub-section headings shown inside each pillar, in order.
  // Add a heading here and it appears in that pillar (with "No reports yet" until a report uses it).
  const PILLARS = [
    { id: 'Safety',   icon: '\uD83E\uDDBA', colour: '#fde68a', line: '#b45309', sections: ['Austin narratives'] },
    { id: 'Customer', icon: '\uD83D\uDCE6', colour: '#bfdbfe', line: '#2563eb', sections: ['Daily reports', 'Weekly reports'] },
    { id: 'Cost',     icon: '\uD83D\uDCB7', colour: '#bbf7d0', line: '#15803d', sections: ['Daily reports', 'Weekly reports'] }
  ];
  const REPORTS = [
    { pillar: 'Safety', section: 'Austin narratives', id: 'nm_dxw3', name: 'DXW3 Near Misses', icon: '\u26A0\uFE0F',
      description: 'Tick the issues and fill in the details to get the Austin title and narrative for a DXW3 driver near miss.',
      mount: container => NEARMISS_MODULE.mount(container) },
    { pillar: 'Customer', section: 'Daily reports', id: 'otd', name: 'Daily OTD', icon: '\uD83D\uDCCA',
      description: 'Paste the D-1 OTD bridge and get the email-ready daily OTD report.',
      mount: container => OTD_MODULE.mount(container) },
    { pillar: 'Customer', section: 'Daily reports', id: 'tdm', name: 'TDM Daily Deep Dive', icon: '\uD83D\uDE9A',
      description: 'Build the True Dock Miss deep dive from the RTT raw export and dock door profile.',
      mount: container => TDM_MODULE.mount(container) },
    { pillar: 'Customer', section: 'Weekly reports', id: 'otdw', name: 'Weekly OTD', icon: '\uD83D\uDCC8',
      description: 'Paste the weekly OTD bridge plus weekly and daily OTD SC (Carrier Excluded) % for the email-ready weekly report.',
      mount: container => OTDW_MODULE.mount(container) },
    { pillar: 'Customer', section: 'Weekly reports', id: 'tdmw', name: 'TDM Weekly Deep Dive', icon: '\uD83D\uDE9B',
      description: 'Build the weekly True Dock Miss deep dive from the week\'s RTT raw export, dock door profile and TDM % trend.',
      mount: container => TDMW_MODULE.mount(container) }
  ];

