  /* =====================================================================
     SETTINGS - EDIT ONCE FOR EVERYONE (grouped per report)
     ===================================================================== */
  const CONFIG = {
    hub: {
      SITE: 'SXW2',
      TITLE: 'SXW2 TOM Hub'
    },
    otd: {                                   // Daily OTD Report Builder
      SITE: 'SXW2',
      DEFAULT_TARGET: 97.17,
      FOCUS_LINE: 'We need to keep focusing on **closing trailers on time** and **making sure there is enough dock staffing to support early collections**.',
      OPS_LINE: '**Support is needed from Ops on FEDs and FENs to help drive this.**'
    },
    otdWeekly: {                             // Weekly OTD Report Builder
      SITE: 'SXW2',
      DEFAULT_TARGET: 97.17,
      FOCUS_LINE: 'We need to keep focusing on **closing trailers on time** and **making sure there is enough dock staffing to support early collections**.',
      OPS_LINE: '**Support is needed from Ops on FEDs and FENs to help drive this.**'
    },
    tdm: {                                   // TDM Daily Deep Dive Builder
      SITE: 'SXW2',
      DEFAULT_TARGET: 10,                    // % - used until a supervisor saves a different target
      DOCK_DOOR_CAP: 15,                     // OB dock doors at full capacity (per hour)
      GREETING: 'Hi all,',
      UNBRIDGED_TEXT: 'Ops to bridge',
      SOURCE_NOTE: 'Data from RTT raw export',
      PROFILE_SOURCE_NOTE: 'Dock door figures from the OB Dock Door Profile actuals.',
      NO_COMMENT_TEXT: 'Reason code logged, but no comment added. Ops to add detail.',
      NIGHT_END_HOUR: 7,                     // SDT before this hour counts as night shift
      PROFILE_DATE_ORDER: 'MD',              // dock door profile headers like 11/18 = month/day
      HEADING_STYLE: 'mustard'               // 'mustard' or 'light' (dark text either way)
    },
    nearMiss: {                              // Safety > Austin narratives > DXW3 Near Misses
      SITE: 'SXW2',
      CARRIER_DSP: 'DXW3',                   // delivery station whose drivers this narrative is for
      DEFAULT_PERSON: 'DXW3 Van Driver',
      ENTERED_BY: 'TOM',
      LOCATIONS: ['Outbound Yard', 'Inbound Yard', 'Gatehouse', 'Car Park', 'Trailer Park', 'Dock Area', 'Van Loading Area'],
      OBSERVERS: ['TOM Lead', 'TOM Associate', 'Yard Marshal', 'Security Officer', 'Area Manager', 'Shift Manager'],
      INFORMED: ['TAM', 'Area Manager', 'Shift Manager', 'Site Lead', 'WHS'],
      WEATHER: ['Fine', 'Rain', 'Heavy Rain', 'Snow', 'Ice', 'Fog', 'Strong Wind'],
      VISIBILITY: ['Good', 'Moderate', 'Poor'],
      RULES_LINE: "mandatory yard safety rules",
      ESCALATION_LINE: 'An escalation has been raised with {DSP} and will continue until a satisfactory resolution is found.'
    },
    tdmWeekly: {                             // TDM Weekly Deep Dive Builder
      SITE: 'SXW2',
      DEFAULT_TARGET: 10,
      DOCK_DOOR_CAP: 15,
      GREETING: 'Hi all,',
      UNBRIDGED_TEXT: 'Ops to bridge',
      SOURCE_NOTE: 'Data from RTT raw export',
      PROFILE_SOURCE_NOTE: 'Dock door figures from the OB Dock Door Profile actuals.',
      NO_COMMENT_TEXT: 'Reason code logged, but no comment added. Ops to add detail.',
      NIGHT_END_HOUR: 7,
      PROFILE_DATE_ORDER: 'MD',
      HEADING_STYLE: 'mustard',
      TREND_WEEKS: 5,                        // weeks shown in the weekly trend chart
      FLAG_SHARE: 40,                        // red flag a bridge reason at this % of TDMs or more
      WEEKLY_GREETING: 'Hi all,'
    }
  };

