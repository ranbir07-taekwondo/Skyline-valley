export function CityBuilderOverlays() {
  return (
    <>
      <div id="canvas-host" aria-label="3D city builder viewport"></div>
      <div id="edge-pan-indicator"></div>

      {/* Single non-wrapping frosted top bar: Cash, Pop, Power/Water, RCI, Speed, Overflow */}
      <header className="top-bar" role="region" aria-label="City status and speed controls">
        <div className="tb-stats">
          <div className="tb-stat" title="Treasury">
            <span className="tb-key">Cash</span>
            <span className="tb-val pos" id="stat-budget">$65k</span>
          </div>
          <span className="tb-sep" aria-hidden="true"></span>
          <div className="tb-stat" title="Population">
            <span className="tb-key">Pop</span>
            <span className="tb-val" id="stat-pop">0</span>
          </div>
        </div>

        <span className="tb-sep" aria-hidden="true"></span>

        {/* Power & Water compact rounded indicator bars */}
        <div className="tb-utils" aria-label="Utility levels">
          <div className="util-mini" title="Power Grid">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="#dfb074" aria-hidden="true">
              <path d="M13.2 2.4a1 1 0 0 0-.9-.4h-.1L4.6 12.6a1 1 0 0 0 .8 1.6h5.1l-.9 7.1a1 1 0 0 0 1.8.7l8-10.6a1 1 0 0 0-.8-1.6h-5.1l.9-7.1a1 1 0 0 0-.2-.3z" />
            </svg>
            <div className="util-track"><div className="util-fill" id="hf-top-power" style={{ width: '100%', background: '#dfb074' }}></div></div>
          </div>
          <div className="util-mini" title="Water Supply">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="#84a2bc" aria-hidden="true">
              <path d="M12 2.8S5.5 10.1 5.5 14.5a6.5 6.5 0 0 0 13 0C18.5 10.1 12 2.8 12 2.8z" />
            </svg>
            <div className="util-track"><div className="util-fill" id="hf-top-water" style={{ width: '100%', background: '#84a2bc' }}></div></div>
          </div>
        </div>

        {/* Live R / C / I Vertical Demand Bars */}
        <div className="rci-meter" title="Residential / Commercial / Industrial demand">
          <div className="rci-col">
            <div className="rci-track"><div className="rci-fill r" id="bar-r"></div></div>
            <span className="rci-lbl">R</span>
          </div>
          <div className="rci-col">
            <div className="rci-track"><div className="rci-fill c" id="bar-c"></div></div>
            <span className="rci-lbl">C</span>
          </div>
          <div className="rci-col">
            <div className="rci-track"><div className="rci-fill i" id="bar-i"></div></div>
            <span className="rci-lbl">I</span>
          </div>
        </div>

        {/* Grouped Simulation Speed Controls */}
        <div className="speed-group" role="group" aria-label="Simulation speed">
          <button className="speed-btn" data-speed="0" title="Pause">II</button>
          <button className="speed-btn active" data-speed="1" title="Normal speed">1x</button>
          <button className="speed-btn" data-speed="2" title="Fast speed">2x</button>
          <button className="speed-btn" data-speed="3" title="Ultra speed">3x</button>
        </div>

        {/* Collapsible Overflow Menu Trigger */}
        <button
          className="tb-more-btn"
          id="btn-more-toggle"
          title="Menu & City Telemetry"
          aria-label="Open menu and secondary stats"
          aria-expanded="false"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <circle cx="5.5" cy="12" r="2" />
            <circle cx="12" cy="12" r="2" />
            <circle cx="18.5" cy="12" r="2" />
          </svg>
          <span className="tb-unread-dot" id="more-unread-dot" aria-hidden="true"></span>
        </button>
      </header>

      {/* Collapsible Secondary Telemetry & Settings Drawer */}
      <aside className="hud-drawer" id="more-drawer" aria-label="City menu and settings">
        <div className="drawer-head">
          <span className="drawer-title">City Menu</span>
          <button className="drawer-close" data-close="more-drawer" aria-label="Close">×</button>
        </div>

        <div className="more-summary-grid">
          <div className="more-kv">
            <span className="lbl">Net / min</span>
            <span className="val pos" id="stat-flow">+$0</span>
          </div>
          <button className="more-kv interactive" id="btn-health-toggle" title="Open City Health details">
            <span className="lbl">Happiness</span>
            <span className="val-row">
              <svg className="happy-arc" id="top-happy-svg" viewBox="0 0 24 24" fill="#9ec7a7" fillOpacity="0.18" stroke="#9ec7a7" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <circle cx="9" cy="10" r="1.1" fill="#9ec7a7" stroke="none" />
                <circle cx="15" cy="10" r="1.1" fill="#9ec7a7" stroke="none" />
                <path id="top-happy-mouth" d="M8.5 14.5Q12 17.5 15.5 14.5" fill="none" />
              </svg>
              <span id="top-happy-val" style={{ fontFamily: 'var(--font-mono)', color: '#9ec7a7' }}>78%</span>
            </span>
          </button>
        </div>

        <div className="more-stat-strip" title="City Literacy Rate (Schools, Colleges, Universities & Libraries)">
          <div className="more-stat-top">
            <span className="lbl">Literacy</span>
            <span className="val" id="more-literacy-val" style={{ color: '#9ec7a7' }}>16%</span>
          </div>
          <div className="more-stat-track"><div className="more-stat-fill" id="more-literacy-fill" style={{ width: '16%', background: '#7ea888' }}></div></div>
        </div>

        <div className="milestone-box" id="milestone-box" title="Milestone progress">
          <div className="milestone-top">
            <span id="ms-label">Lv 1</span>
            <span className="xp" id="ms-progress">0/65</span>
          </div>
          <div className="milestone-track"><div className="milestone-fill" id="ms-fill"></div></div>
        </div>

        <div className="more-actions">
          <button className="menu-row-btn" id="btn-mail-toggle" title="Citizen Mail & Requests">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="3" y="5" width="18" height="14" rx="3" fill="#cf8a68" fillOpacity="0.28" />
              <path d="M4.5 7.5l7.5 5.5 7.5-5.5" stroke="#cf8a68" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>Citizen Mail</span>
            <span className="menu-badge" id="mail-unread-badge">0</span>
          </button>

          <button className="menu-row-btn" id="btn-tax-toggle" title="Economy and taxes">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="3" y="6" width="18" height="12" rx="3" fill="#dfb074" fillOpacity="0.28" />
              <circle cx="12" cy="12" r="2.8" fill="#dfb074" />
            </svg>
            <span>Taxes &amp; Budget</span>
          </button>

          <button className="menu-row-btn" id="btn-day-toggle" title="Lighting mode: Day / Dusk / Cycle">
            <svg id="icon-day-sun" width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="5" fill="#dfb074" />
              <path d="M12 3v2M12 19v2M5.6 5.6L7 7M17 17l1.4 1.4M3 12h2M19 12h2M5.6 18.4L7 17M17 7l1.4-1.4" stroke="#dfb074" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <svg id="icon-day-moon" width="16" height="16" viewBox="0 0 24 24" fill="#b7bddf" style={{ display: 'none' }} aria-hidden="true">
              <path d="M20.4 13.4A8.5 8.5 0 1 1 10.6 3.6a6.8 6.8 0 0 0 9.8 9.8z" />
            </svg>
            <span id="day-mode-label">Lighting</span>
          </button>

          <button className="menu-row-btn active" id="btn-audio-toggle" title="Toggle spatial audio and SFX">
            <svg id="icon-audio-on" width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M11 5.5L6.5 9H3.5A1.5 1.5 0 0 0 2 10.5v3A1.5 1.5 0 0 0 3.5 15h3l4.5 3.5a1 1 0 0 0 1.6-.8V6.3a1 1 0 0 0-1.6-.8z" fill="currentColor" fillOpacity="0.88" />
              <path d="M16 9a4.5 4.5 0 0 1 0 6M19 6.2a8.5 8.5 0 0 1 0 11.6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <svg id="icon-audio-off" width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ display: 'none' }} aria-hidden="true">
              <path d="M11 5.5L6.5 9H3.5A1.5 1.5 0 0 0 2 10.5v3A1.5 1.5 0 0 0 3.5 15h3l4.5 3.5a1 1 0 0 0 1.6-.8V6.3a1 1 0 0 0-1.6-.8z" fill="currentColor" fillOpacity="0.45" />
              <path d="M21 9.5l-5 5M16 9.5l5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <span>Audio</span>
          </button>

          <div className="menu-vol-row">
            <span className="lbl">Volume</span>
            <input type="range" className="tax-slider" id="audio-volume" min="0" max="100" step="5" defaultValue="80" aria-label="Audio volume" />
            <span className="val" id="audio-vol-val">80%</span>
          </div>

          <button className="menu-row-btn" id="btn-gfx-preset" title="Cycle graphics quality">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="3" y="4" width="18" height="13" rx="3" fill="#84a2bc" fillOpacity="0.32" />
              <rect x="6" y="7" width="12" height="7" rx="1.5" fill="#84a2bc" fillOpacity="0.72" />
              <rect x="9" y="19" width="6" height="2" rx="1" fill="#84a2bc" />
            </svg>
            <span>Graphics</span>
            <span className="menu-meta">
              <span id="gfx-label">BAL</span>
              <span aria-hidden="true"> · </span>
              <span id="fps-counter">--</span>
            </span>
          </button>

          <button className="menu-row-btn" id="btn-assets-toggle" title="Custom .GLB assets">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="4" y="4" width="16" height="16" rx="4" fill="#84a2bc" fillOpacity="0.24" />
              <path d="M12 7.2l4.8 2.8v4.8L12 17.6 7.2 14.8V10L12 7.2z" fill="#84a2bc" />
            </svg>
            <span>Custom Models</span>
          </button>

          <button className="menu-row-btn" id="btn-download" title="Save city locally and export versioned JSON">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="4" y="14" width="16" height="6" rx="2.5" fill="#7ea888" fillOpacity="0.32" />
              <path d="M12 4v10M8.5 11l3.5 3.5L15.5 11" stroke="#7ea888" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>Save &amp; Export</span>
          </button>

          <label className="menu-row-btn" id="btn-import-save" title="Restore city from a saved JSON file" style={{ position: 'relative', overflow: 'hidden' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="4" y="14" width="16" height="6" rx="2.5" fill="#84a2bc" fillOpacity="0.32" />
              <path d="M12 14V4M8.5 7.5L12 4l3.5 3.5" stroke="#84a2bc" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>Import Save JSON</span>
            <input type="file" id="input-import-save" accept=".json,application/json" style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }} aria-label="Import city save JSON file" />
          </label>
        </div>
      </aside>

      {/* Expandable Economy & Granular Tax Drawer */}
      <aside className="hud-drawer" id="tax-drawer" aria-label="Economy and tax controls">
        <div className="drawer-head">
          <span className="drawer-title">Economy &amp; Taxes</span>
          <button className="drawer-close" data-close="tax-drawer" aria-label="Close">×</button>
        </div>

        <div className="tax-row">
          <div className="tax-row-top"><span>Occupation Tax</span><span className="val" id="tax-occ-val">8%</span></div>
          <input type="range" className="tax-slider" id="tax-occ" min="0" max="25" step="1" defaultValue="8" />
          <div className="tax-row-sub"><span>Citizens &amp; Wealth Tiers</span><span id="rev-occ">+$0/m</span></div>
        </div>

        <div className="tax-row">
          <div className="tax-row-top"><span>Business Tax</span><span className="val" id="tax-biz-val">9%</span></div>
          <input type="range" className="tax-slider" id="tax-biz" min="0" max="25" step="1" defaultValue="9" />
          <div className="tax-row-sub"><span>Commercial &amp; Industrial</span><span id="rev-biz">+$0/m</span></div>
        </div>

        <div className="tax-row">
          <div className="tax-row-top"><span>Marketing Tax</span><span className="val" id="tax-mkt-val">10%</span></div>
          <input type="range" className="tax-slider" id="tax-mkt" min="0" max="25" step="1" defaultValue="10" />
          <div className="tax-row-sub"><span>Malls, Tourists &amp; High-Tier C</span><span id="rev-mkt">+$0/m</span></div>
        </div>

        <div className="econ-summary">
          <div className="econ-line"><span>Tax Happiness Impact</span><span id="tax-mood-impact">+0%</span></div>
          <div className="econ-line"><span>Roads &amp; Transit Upkeep</span><span id="econ-upkeep-rt">-$0/m</span></div>
          <div className="econ-line"><span>Civic Services Upkeep</span><span id="econ-upkeep-svc">-$0/m</span></div>
          <div className="econ-line total"><span>Net Cashflow</span><span id="econ-net">+$0/m</span></div>
        </div>
      </aside>

      {/* Expandable City Health, Wealth Tiers & Citizen Pulse Overlay */}
      <aside className="hud-drawer" id="health-drawer" aria-label="City health and wealth tiers">
        <div className="drawer-head">
          <span className="drawer-title">City Health &amp; Citizens</span>
          <button className="drawer-close" data-close="health-drawer" aria-label="Close">×</button>
        </div>

        <div className="health-grid">
          <div className="h-bar-row">
            <div className="h-bar-top"><span>Happiness</span><span className="num" id="hl-happy">78%</span></div>
            <div className="h-track"><div className="h-fill" id="hf-happy" style={{ width: '78%', background: '#7ea888' }}></div></div>
          </div>
          <div className="h-bar-row">
            <div className="h-bar-top"><span>Air Pollution</span><span className="num" id="hl-poll">8%</span></div>
            <div className="h-track"><div className="h-fill" id="hf-poll" style={{ width: '8%', background: '#d6ac6a' }}></div></div>
          </div>
          <div className="h-bar-row">
            <div className="h-bar-top"><span>Crime Rate</span><span className="num" id="hl-crime">14%</span></div>
            <div className="h-track"><div className="h-fill" id="hf-crime" style={{ width: '14%', background: '#cc7e7b' }}></div></div>
          </div>
          <div className="h-bar-row">
            <div className="h-bar-top"><span>Electricity Grid</span><span className="num" id="hl-power">0 / 28 MW</span></div>
            <div className="h-track"><div className="h-fill" id="hf-power" style={{ width: '100%', background: '#dfb074' }}></div></div>
          </div>
          <div className="h-bar-row">
            <div className="h-bar-top"><span>Water Supply</span><span className="num" id="hl-water">0 / 80 kL</span></div>
            <div className="h-track"><div className="h-fill" id="hf-water" style={{ width: '100%', background: '#84a2bc' }}></div></div>
          </div>
          <div className="h-bar-row">
            <div className="h-bar-top"><span>Literacy</span><span className="num" id="hl-literacy">16%</span></div>
            <div className="h-track"><div className="h-fill" id="hf-literacy" style={{ width: '16%', background: '#7ea888' }}></div></div>
          </div>
          <div className="h-bar-row">
            <div className="h-bar-top"><span>Technician Coverage</span><span className="num" id="hl-tech">40%</span></div>
            <div className="h-track"><div className="h-fill" id="hf-tech" style={{ width: '40%', background: '#a892b8' }}></div></div>
          </div>
        </div>

        <div className="drawer-subhead">Wealth Classes</div>
        <div className="wealth-grid">
          <div className="wealth-cell"><span className="lbl">Workers</span><span className="cnt" id="wt-workers" style={{ color: '#d4cfc6' }}>0</span></div>
          <div className="wealth-cell"><span className="lbl">Middle Class</span><span className="cnt" id="wt-middle" style={{ color: '#a8c0d4' }}>0</span></div>
          <div className="wealth-cell"><span className="lbl">Businessmen</span><span className="cnt" id="wt-pro" style={{ color: '#e9cc99' }}>0</span></div>
          <div className="wealth-cell"><span className="lbl">VIPs &amp; Actors</span><span className="cnt" id="wt-vip" style={{ color: '#cbb7d9' }}>0</span></div>
        </div>

        <div className="pulse-feed" id="pulse-feed">
          <div className="pulse-item good">Citizens arrived to fill starter jobs.</div>
        </div>
      </aside>

      {/* Expandable Citizen Mail / Letters Inbox Drawer */}
      <aside className="hud-drawer mail-drawer" id="mail-drawer" aria-label="Citizen mail inbox">
        <div className="drawer-head">
          <span className="drawer-title">Citizen Mail</span>
          <span className="mail-head-meta" id="mail-head-meta">0 pending</span>
          <button className="drawer-close" data-close="mail-drawer" aria-label="Close">×</button>
        </div>
        <div className="mail-trust-strip">
          <div className="mail-trust-top">
            <span>Civic Trust</span>
            <span className="val" id="mail-trust-val">65%</span>
          </div>
          <div className="h-track"><div className="h-fill" id="mail-trust-fill" style={{ width: '65%', background: '#dfb074' }}></div></div>
        </div>
        <div className="mail-list" id="mail-list">
          <div className="mail-empty">No letters yet. Citizens will write as your city grows.</div>
        </div>
      </aside>

      <div id="measure-tag" role="status" aria-live="polite"></div>
      <div id="placement-badge" role="status" aria-live="polite"></div>
      <div id="toast" role="status" aria-live="polite"></div>

      {/* Custom .glb / .gltf Asset Loader Modal */}
      <div className="modal-backdrop" id="assets-modal" role="dialog" aria-modal="true" aria-label="Custom 3D Asset Loader">
        <div className="asset-modal">
          <div className="drawer-head">
            <span className="drawer-title">Custom Models</span>
            <button className="drawer-close" id="btn-assets-close" aria-label="Close">×</button>
          </div>
          <div className="modal-note">
            Upload local <strong>.glb</strong> or <strong>.gltf</strong> files to replace built-in meshes live.
          </div>
          <div className="asset-list" id="asset-list"></div>
        </div>
      </div>

      {/* Floating Structure Action Bar */}
      <div id="select-action-bar" role="region" aria-label="Selected structure actions">
        <div className="sel-meta">
          <span className="sel-name" id="sel-name">Building</span>
          <span className="sel-sub" id="sel-sub">OK</span>
        </div>
        <button className="sel-btn primary" id="btn-sel-move" title="Move / Relocate" aria-label="Move structure" aria-pressed="false">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3v18M3 12h18M12 3l-2.5 2.5M12 3l2.5 2.5M12 21l-2.5-2.5M12 21l2.5-2.5M3 12l2.5-2.5M3 12l2.5 2.5M21 12l-2.5-2.5M21 12l-2.5 2.5" />
          </svg>
          <span id="sel-move-label">Move</span>
        </button>
        <button className="sel-btn" id="btn-sel-rotate" title="Rotate 90°" aria-label="Rotate 90 degrees">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 12a8 8 0 1 1-2.6-5.9L20 8" />
            <path d="M20 3.5V8h-4.5" />
          </svg>
          <span className="hide-xs">90°</span>
        </button>
        <button className="sel-btn upgrade" id="btn-sel-upgrade" title="Upgrade structure" aria-label="Upgrade structure">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 19V6M6.5 11.5L12 6l5.5 5.5" />
          </svg>
          <span id="sel-up-label">Up</span>
        </button>
        <button className="sel-btn danger" id="btn-sel-demolish" title="Bulldoze (50% refund)" aria-label="Bulldoze with 50% refund">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <rect x="4" y="6" width="16" height="2.4" rx="1.2" />
            <rect x="9" y="3.5" width="6" height="2.2" rx="1" />
            <path d="M6.5 9.5h11l-.9 10a2 2 0 0 1-2 1.8H9.4a2 2 0 0 1-2-1.8l-.9-10z" fillOpacity="0.82" />
          </svg>
          <span id="sel-refund">+$0</span>
        </button>
        <button className="sel-btn icon-only" id="btn-sel-close" title="Close" aria-label="Close selection">×</button>
      </div>

      {/* One-Handed Road Confirm / Cancel Bar (single warning lives on #measure-tag) */}
      <div id="road-confirm-bar" role="region" aria-label="Confirm road segment">
        <div className="confirm-info">
          <span className="dist" id="confirm-dist">0m · $0</span>
          <span className="sub" id="confirm-sub">Ready</span>
        </div>
        <button className="cancel-btn" id="btn-road-cancel" aria-label="Cancel road">×</button>
        <button className="confirm-btn" id="btn-road-confirm" disabled aria-label="Confirm road">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </button>
      </div>

      {/* Bottom Collapsible Frosted Dock */}
      <div className="dock-shell" id="dock-shell">
        <button className="dock-toggle" id="btn-dock-toggle" type="button" aria-expanded="true" aria-label="Collapse or expand build toolbar">
          <span id="dock-toggle-label">Build</span>
          <svg className="dock-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>
        <div className="dock" role="toolbar" aria-label="City building tools">
          <div className="mode-row fade-right">
            <div className="mode-segment" role="group" aria-label="Primary tool mode">
              <button className="mode-btn active" data-mode="camera" title="Camera pan">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="12" cy="12" r="8.5" fill="currentColor" fillOpacity="0.18" />
                  <circle cx="12" cy="12" r="3" fill="currentColor" />
                  <path d="M12 4.5v2.4M12 17.1v2.4M4.5 12h2.4M17.1 12h2.4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
                <span className="hide-xs">Pan</span>
              </button>
              <button className="mode-btn select" data-mode="select" title="Select and move">
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M6.2 4.2a1 1 0 0 0-1.4 1.1l2.8 14.3a1 1 0 0 0 1.8.3l3-4.6 5.4-1a1 1 0 0 0 .4-1.8L6.2 4.2z" />
                </svg>
                <span className="hide-xs">Edit</span>
              </button>
              <button className="mode-btn" data-mode="build" title="Roads">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M7.5 4h9l3.2 16H4.3L7.5 4z" fill="currentColor" fillOpacity="0.34" />
                  <rect x="11" y="6.5" width="2" height="3.2" rx="1" fill="currentColor" />
                  <rect x="11" y="12" width="2" height="3.2" rx="1" fill="currentColor" />
                  <rect x="11" y="17.2" width="2" height="2" rx="1" fill="currentColor" />
                </svg>
                <span>Road</span>
              </button>
              <button className="mode-btn homes" data-mode="homes" title="Residential">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <rect x="5.5" y="10.5" width="13" height="9.5" rx="2.5" fill="currentColor" fillOpacity="0.35" />
                  <path d="M3.8 11.4L12 4.4l8.2 7c.5.4.2 1.2-.5 1.2H4.3c-.7 0-1-.8-.5-1.2z" fill="currentColor" />
                  <rect x="10.2" y="14.5" width="3.6" height="5.5" rx="1" fill="currentColor" />
                </svg>
                <span>Home</span>
              </button>
              <button className="mode-btn work" data-mode="work" title="Work and shops">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <rect x="4" y="4.5" width="9.5" height="15.5" rx="2.2" fill="currentColor" />
                  <rect x="13" y="9.5" width="7" height="10.5" rx="2" fill="currentColor" fillOpacity="0.4" />
                  <rect x="6.8" y="8" width="4" height="1.8" rx="0.9" fill="#1d1c21" fillOpacity="0.55" />
                  <rect x="6.8" y="12" width="4" height="1.8" rx="0.9" fill="#1d1c21" fillOpacity="0.55" />
                </svg>
                <span>Work</span>
              </button>
              <button className="mode-btn utilities" data-mode="utilities" title="Power and water">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M13.2 2.4L4.8 13h5.4l-1 8.6L19.2 11h-5.4l-.6-8.6z" fill="currentColor" />
                </svg>
                <span>Util</span>
              </button>
              <button className="mode-btn services" data-mode="services" title="Services and transit">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M12 3l7.5 3.4v5.5c0 4.6-3.2 7.8-7.5 9.1-4.3-1.3-7.5-4.5-7.5-9.1V6.4L12 3z" fill="currentColor" fillOpacity="0.34" />
                  <path d="M12 6.8l4.5 2v3.3c0 2.8-1.9 4.8-4.5 5.6-2.6-.8-4.5-2.8-4.5-5.6V8.8l4.5-2z" fill="currentColor" />
                </svg>
                <span>Svc</span>
              </button>
              <button className="mode-btn zone" data-mode="zone" title="RCI zone brush">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <rect x="4" y="4" width="7" height="7" rx="2" fill="currentColor" />
                  <rect x="13" y="4" width="7" height="7" rx="2" fill="currentColor" fillOpacity="0.42" />
                  <rect x="4" y="13" width="7" height="7" rx="2" fill="currentColor" fillOpacity="0.42" />
                  <rect x="13" y="13" width="7" height="7" rx="2" fill="currentColor" />
                </svg>
                <span>Zone</span>
              </button>
              <button className="mode-btn bulldoze" data-mode="bulldoze" title="Bulldoze">
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <rect x="4.5" y="6" width="15" height="2.4" rx="1.2" />
                  <rect x="9" y="3.5" width="6" height="2.2" rx="1" fillOpacity="0.55" />
                  <path d="M6.8 9.8h10.4l-.8 9.4a2 2 0 0 1-2 1.8H9.6a2 2 0 0 1-2-1.8l-.8-9.4z" fillOpacity="0.72" />
                </svg>
                <span className="hide-xs">Del</span>
              </button>
            </div>

            <div className="mode-tools">
              <button className="tool-btn" id="btn-rotate-ghost" title="Rotate 90°" style={{ display: 'none' }}>90°</button>
              <button className="tool-btn" id="btn-orbit-toggle" title="Switch Orbit or Pan">Orbit</button>
              <button className="tool-btn icon-only" id="btn-reset-cam" title="Reset camera" aria-label="Reset camera">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 12a8 8 0 1 0 2.6-5.9L4 8" />
                  <path d="M4 3.5V8h4.5" />
                </svg>
              </button>
            </div>
          </div>

          {/* Road Selector */}
          <div className="sub-strip" id="road-strip" role="radiogroup" aria-label="Road types"></div>

          {/* Homes Selector */}
          <div className="sub-strip" id="homes-strip" role="radiogroup" aria-label="Residential building tiers"></div>

          {/* Work & Shops Selector */}
          <div className="sub-strip" id="work-strip" role="radiogroup" aria-label="Commercial and industrial buildings"></div>

          {/* Utilities Selector */}
          <div className="sub-strip" id="utilities-strip" role="radiogroup" aria-label="Power and water utilities"></div>

          {/* Civic & Transit Services Drawer */}
          <div id="services-wrap" style={{ display: 'none', flexDirection: 'column', gap: '5px' }}>
            <div className="svc-cats" id="svc-cats">
              <button className="svc-cat-btn active" data-cat="edu">Edu</button>
              <button className="svc-cat-btn" data-cat="health">Health</button>
              <button className="svc-cat-btn" data-cat="safety">Safety</button>
              <button className="svc-cat-btn" data-cat="parks">Parks</button>
              <button className="svc-cat-btn" data-cat="civic">Civic</button>
              <button className="svc-cat-btn" data-cat="transit">Transit</button>
            </div>
            <div className="sub-strip visible" id="services-strip" role="radiogroup" aria-label="Civic service buildings"></div>
          </div>

          {/* RCI Zone Brush Selector (flat/duotone rounded glyphs) */}
          <div className="sub-strip" id="zone-strip" role="radiogroup" aria-label="Zoning brushes">
            <button className="zone-card r active" data-zone="R">
              <div className="build-thumb">
                <svg width="28" height="24" viewBox="0 0 28 24" fill="none" aria-hidden="true">
                  <rect x="6" y="10.5" width="16" height="10.5" rx="2.5" fill="#7ea888" fillOpacity="0.42" />
                  <path d="M4.2 11.4L14 3.8l9.8 7.6c.5.4.2 1.2-.5 1.2H4.7c-.7 0-1-.8-.5-1.2z" fill="#7ea888" />
                  <rect x="12" y="15" width="4" height="6" rx="1.2" fill="#ede8df" fillOpacity="0.82" />
                </svg>
              </div>
              <span className="card-name">Residential</span>
              <span className="b-cost">$25</span>
            </button>
            <button className="zone-card c" data-zone="C">
              <div className="build-thumb">
                <svg width="28" height="24" viewBox="0 0 28 24" fill="none" aria-hidden="true">
                  <rect x="5" y="4" width="11" height="17" rx="2.4" fill="#84a2bc" />
                  <rect x="15.5" y="9" width="7.5" height="12" rx="2" fill="#84a2bc" fillOpacity="0.42" />
                  <rect x="7.8" y="7.5" width="5.4" height="2" rx="1" fill="#ede8df" fillOpacity="0.78" />
                  <rect x="7.8" y="11.5" width="5.4" height="2" rx="1" fill="#ede8df" fillOpacity="0.78" />
                </svg>
              </div>
              <span className="card-name">Commercial</span>
              <span className="b-cost">$35</span>
            </button>
            <button className="zone-card i" data-zone="I">
              <div className="build-thumb">
                <svg width="28" height="24" viewBox="0 0 28 24" fill="none" aria-hidden="true">
                  <rect x="19" y="4" width="4.4" height="16.5" rx="1.5" fill="#d6ac6a" fillOpacity="0.52" />
                  <path d="M4.5 12L10.5 8v4l6-4v4l4.5-2.5V19.5c0 1-.8 1.8-1.8 1.8H6.3c-1 0-1.8-.8-1.8-1.8V12z" fill="#d6ac6a" />
                  <rect x="7.8" y="15.2" width="4.2" height="3" rx="1" fill="#ede8df" fillOpacity="0.72" />
                </svg>
              </div>
              <span className="card-name">Industrial</span>
              <span className="b-cost">$40</span>
            </button>
            <button className="zone-card none" data-zone="NONE">
              <div className="build-thumb">
                <svg width="28" height="24" viewBox="0 0 28 24" fill="none" aria-hidden="true">
                  <rect x="5" y="4.5" width="18" height="15" rx="4" fill="#cc7e7b" fillOpacity="0.22" />
                  <path d="M10.5 8.5l7 7M17.5 8.5l-7 7" stroke="#cc7e7b" strokeWidth="2.4" strokeLinecap="round" />
                </svg>
              </div>
              <span className="card-name">De-Zone</span>
              <span className="b-cost">Free</span>
            </button>
          </div>

          <div className="context-hint" id="context-hint">Drag pan · Pinch zoom</div>
        </div>
      </div>

      <div id="gl-fallback" role="alert">
        <h2 style={{ margin: '0', fontSize: '18px', fontWeight: 600 }}>WebGL Context Interrupted</h2>
        <p style={{ margin: '0', color: '#cbc6bd', maxWidth: '340px', fontSize: '13px' }}>Graphics context was paused. Reload to continue building Skyline Valley.</p>
        <button onClick={() => window.location.reload()} className="fallback-reload-btn">Reload Scene</button>
      </div>
    </>
  );
}
