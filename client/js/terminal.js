/**
 * AXENTRA - Professional Trading Terminal
 * Full-featured workstation: panel management, live P/L, position management,
 * partial close, SL/TP drag, account switching, chart persistence.
 */

document.addEventListener('DOMContentLoaded', () => {
    Axentra.initLayout('terminal');
    Terminal.init();
});

const Terminal = {
    // ── State ──
    accounts: [],
    selectedAccountId: null,
    selectedAccount: null,
    selectedSymbol: 'XAUUSD',
    selectedTimeframe: '5m',
    orderCategory: 'market',
    orders: [],
    historyOrders: [],
    tvWidget: null,
    quotes: {},
    activeToolboxTab: 'positions',
    activePositionModal: null, // Currently managed position ID
    _isDraggingLine: false,    // True while a SL/TP line is being dragged — suppresses overlay re-render

    // Panel state
    leftPanelWidth: 240,
    rightPanelWidth: 300,
    bottomPanelHeight: 220,

    // ═══════════════════════════════════════════════
    //  INIT
    // ═══════════════════════════════════════════════
    async init() {
        this.setupDragResizing();
        this.setupEventListeners();
        await this.loadAccounts();
        await this.loadSelectedAccount();
        await this.loadAccountChartState();

        // Subscribe to live WebSocket market data
        MarketClient.subscribe((quotes) => {
            this.onMarketTick(quotes);
        });

        // Save on page unload (handles refresh, navigation away).
        // Uses keepalive fetch so the request completes even as the page tears down.
        window.addEventListener('beforeunload', () => {
            clearTimeout(this._saveTimer);
            if (!this.selectedAccountId) return;
            const key   = this._stateKey(this.selectedAccountId, this.selectedSymbol);
            const local = this.chartStates[key] || {};
            const token = Axentra.getToken();
            if (!token) return;
            fetch(`/api/account/${this.selectedAccountId}/chart-state`, {
                method:    'POST',
                keepalive: true,
                headers:   { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body:      JSON.stringify({
                    symbol:      this.selectedSymbol,
                    timeframe:   this.selectedTimeframe,
                    chart_style: local.chart_style || 1,
                    studies:     JSON.stringify(local.studies || []),
                    drawings:    '[]'
                })
            }).catch(() => {});
        });

        this.renderMarketWatch();
        this.initTradingViewWidget();
    },

    // ═══════════════════════════════════════════════
    //  LIVE MARKET TICK HANDLER
    // ═══════════════════════════════════════════════
    onMarketTick(quotes) {
        this.quotes = quotes;
        this.renderMarketWatch(quotes);
        this.updateHeaderAndTicketPrices(quotes);
        this.calculateLivePositionsPnl(quotes);
        // Re-position SL/TP/Entry lines as price moves
        // Guard: never destroy the overlay while the user is mid-drag
        if (!this._isDraggingLine) this.renderSLTPOverlay();
    },

    // ═══════════════════════════════════════════════
    //  DRAG RESIZE ENGINE
    // ═══════════════════════════════════════════════
    setupDragResizing() {
        const root = document.documentElement;

        // Left panel drag
        const dragLeft = document.getElementById('drag-handle-left');
        if (dragLeft) {
            let isDragging = false;
            dragLeft.addEventListener('mousedown', (e) => {
                e.preventDefault();
                isDragging = true;
                dragLeft.classList.add('dragging');

                const onMove = (e) => {
                    if (!isDragging) return;
                    const newWidth = Math.max(160, Math.min(480, e.clientX));
                    this.leftPanelWidth = newWidth;
                    root.style.setProperty('--left-panel-width', `${newWidth}px`);
                };
                const onUp = () => {
                    isDragging = false;
                    dragLeft.classList.remove('dragging');
                    document.removeEventListener('mousemove', onMove);
                    document.removeEventListener('mouseup', onUp);
                };
                document.addEventListener('mousemove', onMove);
                document.addEventListener('mouseup', onUp);
            });
        }

        // Right panel drag
        const dragRight = document.getElementById('drag-handle-right');
        if (dragRight) {
            let isDragging = false;
            dragRight.addEventListener('mousedown', (e) => {
                e.preventDefault();
                isDragging = true;
                dragRight.classList.add('dragging');

                const onMove = (e) => {
                    if (!isDragging) return;
                    const newWidth = Math.max(220, Math.min(520, window.innerWidth - e.clientX));
                    this.rightPanelWidth = newWidth;
                    root.style.setProperty('--right-panel-width', `${newWidth}px`);
                };
                const onUp = () => {
                    isDragging = false;
                    dragRight.classList.remove('dragging');
                    document.removeEventListener('mousemove', onMove);
                    document.removeEventListener('mouseup', onUp);
                };
                document.addEventListener('mousemove', onMove);
                document.addEventListener('mouseup', onUp);
            });
        }

        // Bottom panel drag
        const dragBottom = document.getElementById('drag-handle-bottom');
        if (dragBottom) {
            let isDragging = false;
            dragBottom.addEventListener('mousedown', (e) => {
                e.preventDefault();
                isDragging = true;
                dragBottom.classList.add('dragging');

                const onMove = (e) => {
                    if (!isDragging) return;
                    const newHeight = Math.max(100, Math.min(600, window.innerHeight - e.clientY));
                    this.bottomPanelHeight = newHeight;
                    root.style.setProperty('--bottom-panel-height', `${newHeight}px`);
                };
                const onUp = () => {
                    isDragging = false;
                    dragBottom.classList.remove('dragging');
                    document.removeEventListener('mousemove', onMove);
                    document.removeEventListener('mouseup', onUp);
                };
                document.addEventListener('mousemove', onMove);
                document.addEventListener('mouseup', onUp);
            });
        }
    },

    // ═══════════════════════════════════════════════
    //  EVENT LISTENERS
    // ═══════════════════════════════════════════════
    setupEventListeners() {
        const bodyWorkspace = document.getElementById('terminal-body-workspace');

        // Left panel toggle
        const handleLeftToggle = () => {
            if (!bodyWorkspace) return;
            bodyWorkspace.classList.toggle('left-collapsed');
            setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
        };
        document.getElementById('btn-toggle-left')?.addEventListener('click', handleLeftToggle);
        document.getElementById('btn-close-left')?.addEventListener('click', handleLeftToggle);
        document.getElementById('restore-left-btn')?.addEventListener('click', handleLeftToggle);

        // Right panel toggle
        const handleRightToggle = () => {
            if (!bodyWorkspace) return;
            bodyWorkspace.classList.toggle('right-collapsed');
            setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
        };
        document.getElementById('btn-toggle-right')?.addEventListener('click', handleRightToggle);
        document.getElementById('btn-close-right')?.addEventListener('click', handleRightToggle);
        document.getElementById('restore-right-btn')?.addEventListener('click', handleRightToggle);

        // Bottom panel toggle
        const handleBottomToggle = () => {
            if (!bodyWorkspace) return;
            bodyWorkspace.classList.toggle('bottom-collapsed');
            setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
        };
        document.getElementById('btn-toggle-bottom')?.addEventListener('click', handleBottomToggle);
        document.getElementById('btn-close-bottom')?.addEventListener('click', handleBottomToggle);
        document.getElementById('restore-bottom-btn')?.addEventListener('click', handleBottomToggle);

        // Fullscreen toggle
        const btnFullscreen = document.getElementById('btn-fullscreen');
        const btnExitFullscreen = document.getElementById('btn-exit-fullscreen');
        const termRoot = document.getElementById('terminal-root');
        const iconFs = document.getElementById('fullscreen-icon');

        const toggleFullscreen = () => {
            if (!termRoot) return;
            termRoot.classList.toggle('fullscreen-active');
            const isFs = termRoot.classList.contains('fullscreen-active');
            if (iconFs) iconFs.textContent = isFs ? 'fullscreen_exit' : 'fullscreen';
            setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
        };

        btnFullscreen?.addEventListener('click', toggleFullscreen);
        btnExitFullscreen?.addEventListener('click', () => {
            if (termRoot) termRoot.classList.remove('fullscreen-active');
            if (iconFs) iconFs.textContent = 'fullscreen';
            setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
        });

        // Timeframe selector
        document.querySelectorAll('#timeframe-selector .tf-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('#timeframe-selector .tf-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.selectedTimeframe = btn.getAttribute('data-tf');
                this.updateChartTimeframe(this.selectedTimeframe);
            });
        });

        // Market search
        document.getElementById('terminal-market-search')?.addEventListener('input', () => this.renderMarketWatch());

        // Save chart state
        document.getElementById('btn-save-chart')?.addEventListener('click', () => this.saveAccountChartState());

        // Account dropdown
        const termAccBtn = document.getElementById('terminal-account-btn');
        const termAccDropdown = document.getElementById('terminal-account-dropdown');

        if (termAccBtn && termAccDropdown) {
            termAccBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                termAccDropdown.classList.toggle('show');
            });

            document.addEventListener('click', (e) => {
                if (!termAccDropdown.contains(e.target) && !termAccBtn.contains(e.target)) {
                    termAccDropdown.classList.remove('show');
                }
            });
        }

        // Close position modal on overlay click
        const posModal = document.getElementById('position-mgmt-modal');
        if (posModal) {
            posModal.addEventListener('click', (e) => {
                if (e.target === posModal) this.closePositionModal();
            });
        }
    },

    // ═══════════════════════════════════════════════
    //  ACCOUNT LOADING & SWITCHING
    // ═══════════════════════════════════════════════
    async loadAccounts() {
        try {
            this.accounts = await Axentra.getUserAccounts();
            this.renderAccountDropdown();

            const savedId = Axentra.getSelectedAccountId();
            if (this.accounts.length > 0) {
                const found = this.accounts.find(a => String(a.id) === String(savedId));
                if (found) {
                    this.selectedAccountId = found.id;
                    this.selectedAccount = found;
                } else {
                    this.selectedAccountId = this.accounts[0].id;
                    this.selectedAccount = this.accounts[0];
                    Axentra.setSelectedAccountId(this.accounts[0].id);
                }
            }
        } catch (e) {
            console.error('Error loading accounts:', e);
        }
    },

    renderAccountDropdown() {
        const listContainer = document.getElementById('terminal-account-list');
        const numElem = document.getElementById('term-account-num');
        const nameElem = document.getElementById('term-account-name');
        const badgeElem = document.getElementById('term-account-type-badge');

        if (!listContainer) return;

        if (this.accounts.length === 0) {
            listContainer.innerHTML = `<div style="padding:12px; text-align:center; color:var(--text-muted); font-size:12px;">No accounts found. <a href="/accounts" style="color:var(--primary);">Create one</a></div>`;
            return;
        }

        listContainer.innerHTML = this.accounts.map(acc => {
            const isSelected = String(acc.id) === String(this.selectedAccountId);
            const displayName = acc.name || `#${acc.account_number}`;
            return `
                <div class="account-dropdown-item ${isSelected ? 'selected' : ''}" onclick="Terminal.handleAccountChange(${acc.id})">
                    <div style="display:flex; flex-direction:column; gap:2px;">
                        <span style="font-family:'JetBrains Mono'; font-weight:700; color:var(--text-heading); font-size:12px;">${displayName}</span>
                        <span style="font-size:10px; color:var(--text-muted);">#${acc.account_number} • ${Axentra.formatCurrency(acc.balance, acc.currency)}</span>
                    </div>
                    <span class="badge ${acc.account_type === 'real' ? 'badge-real' : 'badge-demo'}" style="font-size:9px;">${acc.account_type.toUpperCase()}</span>
                </div>
            `;
        }).join('');

        if (this.selectedAccount) {
            const acc = this.selectedAccount;
            const displayName = acc.name || `#${acc.account_number}`;
            if (numElem) numElem.textContent = `#${acc.account_number}`;
            if (nameElem) nameElem.textContent = displayName;
            if (badgeElem) {
                badgeElem.textContent = acc.account_type.toUpperCase();
                badgeElem.className = `badge ${acc.account_type === 'real' ? 'badge-real' : 'badge-demo'}`;
                badgeElem.style.fontSize = '10px';
            }
        }
    },

    async handleAccountChange(accountId) {
        Axentra.setSelectedAccountId(accountId);
        this.selectedAccountId = accountId;
        this.selectedAccount = this.accounts.find(a => String(a.id) === String(accountId));

        document.getElementById('terminal-account-dropdown')?.classList.remove('show');

        this.renderAccountDropdown();
        await this.loadSelectedAccount();
        await this.loadAccountChartState();

        const name = this.selectedAccount ? (this.selectedAccount.name || `#${this.selectedAccount.account_number}`) : accountId;
        Axentra.toast(`Switched to ${name}`, 'info');
    },

    // ═══════════════════════════════════════════════
    //  LOAD ACCOUNT DATA (ORDERS, HISTORY)
    // ═══════════════════════════════════════════════
    async loadSelectedAccount() {
        if (!this.selectedAccountId) return;

        try {
            const [ordersData, historyData] = await Promise.all([
                Axentra.fetchAPI(`/order/${this.selectedAccountId}`, { silent: true }),
                Axentra.fetchAPI(`/order/history/${this.selectedAccountId}`, { silent: true })
            ]);

            this.orders = Array.isArray(ordersData) ? ordersData : [];
            this.historyOrders = Array.isArray(historyData) ? historyData : [];

            this.calculateLivePositionsPnl();
            this.renderPositionsTable();
            this.renderPendingOrdersTable();
            this.renderHistoryTable();
            this.renderSLTPOverlay();

            // Update risk calculator
            this.updateRiskCalculator();
        } catch (e) {
            console.error('Error loading terminal account data:', e);
        }
    },

    // Reload accounts from backend (for fresh balance after close)
    async refreshAccountData() {
        try {
            const freshAccounts = await Axentra.getUserAccounts();
            this.accounts = freshAccounts;
            const updated = freshAccounts.find(a => String(a.id) === String(this.selectedAccountId));
            if (updated) {
                this.selectedAccount = updated;
            }
            this.renderAccountDropdown();
        } catch (e) {
            console.error('Error refreshing account data:', e);
        }
    },

    // ═══════════════════════════════════════════════
    //  ACCOUNT-SPECIFIC CHART STATE
    // ═══════════════════════════════════════════════

    // chartStates: local cache — { [accountId_symbol]: { timeframe, chart_style, studies[] } }
    // This avoids a round-trip to the server on every symbol switch once loaded.
    chartStates: {},

    // Debounce timer for autosave
    _saveTimer: null,

    // Flag to suppress autosave during initial load
    _loadingState: false,

    // Build cache key for the current account + symbol
    _stateKey(accountId, symbol) {
        return `${accountId}__${symbol}`;
    },

    // Parse studies from stored value (string or array)
    _parseStudies(raw) {
        if (!raw) return [];
        if (Array.isArray(raw)) return raw;
        try { return JSON.parse(raw) || []; } catch { return []; }
    },

    // Schedule an autosave (debounced — saves 2.5 s after last change).
    // Called on timeframe change, symbol change, and chart_style change.
    _scheduleAutosave() {
        if (this._loadingState) return;
        clearTimeout(this._saveTimer);
        this._saveTimer = setTimeout(() => this._doAutosave(), 2500);
    },

    async _doAutosave() {
        if (!this.selectedAccountId) return;
        const key = this._stateKey(this.selectedAccountId, this.selectedSymbol);
        const local = this.chartStates[key] || {};
        try {
            await Axentra.fetchAPI(`/account/${this.selectedAccountId}/chart-state`, {
                method: 'POST',
                body: JSON.stringify({
                    symbol:      this.selectedSymbol,
                    timeframe:   this.selectedTimeframe,
                    chart_style: local.chart_style || 1,
                    studies:     JSON.stringify(local.studies || []),
                    drawings:    '[]'
                })
            });
        } catch (e) {
            // Silent — autosave failures are non-critical
        }
    },

    async loadAccountChartState() {
        if (!this.selectedAccountId) return;
        this._loadingState = true;
        try {
            // Load the most-recently-used symbol for this account (no ?symbol param)
            const state = await Axentra.fetchAPI(
                `/account/${this.selectedAccountId}/chart-state`,
                { silent: true }
            );
            if (state && state.symbol) {
                this.selectedSymbol    = state.symbol;
                this.selectedTimeframe = state.timeframe || '5m';

                // Cache this symbol's state locally
                const key = this._stateKey(this.selectedAccountId, state.symbol);
                this.chartStates[key] = {
                    timeframe:   state.timeframe   || '5m',
                    chart_style: state.chart_style  || 1,
                    studies:     this._parseStudies(state.studies || state.indicators),
                };

                // Update symbol display
                const symCode  = document.getElementById('active-symbol-code');
                const symTitle = document.getElementById('chart-symbol-title');
                if (symCode)  symCode.textContent  = this.selectedSymbol;
                if (symTitle) symTitle.textContent = this.selectedSymbol;

                // Update timeframe buttons
                document.querySelectorAll('#timeframe-selector .tf-btn').forEach(btn => {
                    btn.classList.toggle('active', btn.getAttribute('data-tf') === this.selectedTimeframe);
                });
                const tfTitle = document.getElementById('chart-timeframe-title');
                if (tfTitle) tfTitle.textContent = this.selectedTimeframe;
            }
        } catch (e) {
            console.error('Error loading chart state:', e);
        }
        this._loadingState = false;
        this.initTradingViewWidget();
    },

    // Load (or return cached) state for a specific symbol on this account.
    // Used when switching symbols so we restore per-symbol settings.
    async _loadSymbolState(symbol) {
        const key = this._stateKey(this.selectedAccountId, symbol);
        if (this.chartStates[key]) return this.chartStates[key]; // already cached

        try {
            const state = await Axentra.fetchAPI(
                `/account/${this.selectedAccountId}/chart-state?symbol=${encodeURIComponent(symbol)}`,
                { silent: true }
            );
            if (state) {
                this.chartStates[key] = {
                    timeframe:   state.timeframe   || '5m',
                    chart_style: state.chart_style  || 1,
                    studies:     this._parseStudies(state.studies || state.indicators),
                };
                return this.chartStates[key];
            }
        } catch (e) { /* silent */ }

        // Default state for a symbol never opened before
        const def = { timeframe: '5m', chart_style: 1, studies: [] };
        this.chartStates[key] = def;
        return def;
    },

    // Manual save triggered by the "Save Chart" button — toasts confirmation.
    async saveAccountChartState() {
        if (!this.selectedAccountId) return;
        clearTimeout(this._saveTimer); // cancel pending autosave
        const key   = this._stateKey(this.selectedAccountId, this.selectedSymbol);
        const local = this.chartStates[key] || {};
        try {
            await Axentra.fetchAPI(`/account/${this.selectedAccountId}/chart-state`, {
                method: 'POST',
                body: JSON.stringify({
                    symbol:      this.selectedSymbol,
                    timeframe:   this.selectedTimeframe,
                    chart_style: local.chart_style || 1,
                    studies:     JSON.stringify(local.studies || []),
                    drawings:    '[]'
                })
            });
            Axentra.toast('Chart state saved', 'success');
        } catch (e) {
            console.error('Error saving chart state:', e);
        }
    },

    // ═══════════════════════════════════════════════
    //  TRADINGVIEW CHART
    // ═══════════════════════════════════════════════

    // Map Axentra internal symbol -> TradingView symbol string.
    // These are the most-liquid, data-rich sources available on TradingView
    // for each asset class. Historical OHLC candles come from TradingView's
    // own data providers — no separate API key required.
    _tvSymbol(symbol) {
        const map = {
            // Metals
            'XAUUSD': 'OANDA:XAUUSD',
            // Crypto
            'BTCUSD': 'BINANCE:BTCUSDT',
            // Major Forex
            'EURUSD': 'OANDA:EURUSD',
            'GBPUSD': 'OANDA:GBPUSD',
            'USDJPY': 'OANDA:USDJPY',
            'AUDUSD': 'OANDA:AUDUSD',
            'USDCAD': 'OANDA:USDCAD',
            'USDCHF': 'OANDA:USDCHF',
            'NZDUSD': 'OANDA:NZDUSD',
            // Indices — use CME/CBOE futures which have the deepest history on TV
            'NAS100': 'CME_MINI:NQ1!',
            'US30':   'CME_MINI:YM1!',
            'SPX500': 'CME_MINI:ES1!',
            'GER40':  'EUREX:FDAX1!',
            'UK100':  'ICEUS:Z1!',
            // Bangladesh / DSE stocks — TradingView uses DSE: exchange prefix
            'GRAMEENPHONE': 'DSE:GP',
            'SQURPHARMA':   'DSE:SQURPHARMA',
            'BATBC':        'DSE:BATBC',
        };
        return map[symbol] || 'OANDA:XAUUSD';
    },

    initTradingViewWidget() {
        const container = document.getElementById('tradingview-widget-container');
        if (!container) return;

        // Show a brief loading placeholder while the widget bootstraps
        container.innerHTML = `
            <div style="display:flex; align-items:center; justify-content:center; height:100%;
                        color:var(--text-muted); flex-direction:column; gap:8px;" id="chart-loading-placeholder">
                <span class="material-symbols-outlined" style="font-size:40px; opacity:0.5;">candlestick_chart</span>
                <span style="font-size:12px; opacity:0.6;">Loading ${this.selectedSymbol} ${this.selectedTimeframe}…</span>
            </div>`;

        const tfMap = {
            '1m': '1', '5m': '5', '15m': '15', '30m': '30',
            '1h': '60', '4h': '240', '1d': 'D'
        };

        const tvSymbol = this._tvSymbol(this.selectedSymbol);
        const interval  = tfMap[this.selectedTimeframe] || '5';

        // Pull persisted state for this symbol
        const key        = this._stateKey(this.selectedAccountId, this.selectedSymbol);
        const symState   = this.chartStates[key] || {};
        const chartStyle = symState.chart_style || 1;
        const studies    = Array.isArray(symState.studies) ? symState.studies : [];

        // Detect current theme so the chart matches the app shell
        const isDark  = document.documentElement.getAttribute('data-theme') !== 'light';
        const theme   = isDark ? 'dark' : 'light';
        const bgColor = isDark ? '#080d14' : '#ffffff';
        const gridColor = isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)';

        // Defer slightly so the placeholder renders before the heavy TV bootstrap
        setTimeout(() => {
            try {
                if (typeof TradingView === 'undefined') {
                    throw new Error('TradingView library not loaded');
                }
                this.tvWidget = new TradingView.widget({
                    autosize:            true,
                    symbol:              tvSymbol,
                    interval:            interval,
                    timezone:            'Etc/UTC',
                    theme:               theme,
                    style:               String(chartStyle),
                    locale:              'en',
                    toolbar_bg:          bgColor,
                    enable_publishing:   false,
                    allow_symbol_change: false,
                    container_id:        'tradingview-widget-container',
                    hide_top_toolbar:    false,
                    save_image:          false,
                    backgroundColor:     bgColor,
                    gridColor:           gridColor,
                    withdateranges:      true,
                    hide_side_toolbar:   false,
                    // Restore previously saved indicators (study names only — TV free embed limitation)
                    studies:             studies.length > 0 ? studies : undefined,
                });

                // Listen for postMessage events from the TV iframe to detect
                // bar-type changes (the free widget fires these when the user
                // changes chart style via the toolbar).
                this._attachTvMessageListener();

            } catch (e) {
                console.warn('TradingView widget load fallback:', e.message);
                container.innerHTML = `
                    <div style="display:flex; align-items:center; justify-content:center; height:100%;
                                color:var(--text-muted); flex-direction:column; gap:8px;">
                        <span class="material-symbols-outlined" style="font-size:48px;">candlestick_chart</span>
                        <span style="font-size:13px;">Chart unavailable — check network</span>
                    </div>`;
            }
        }, 60);
    },

    // Listen for postMessage events from the TradingView iframe.
    // The free widget fires 'setSymbol' and other events we can react to.
    // We use this to detect chart_style changes and trigger autosave.
    _tvMessageHandler: null,
    _attachTvMessageListener() {
        // Remove previous listener to avoid stacking
        if (this._tvMessageHandler) {
            window.removeEventListener('message', this._tvMessageHandler);
        }
        this._tvMessageHandler = (event) => {
            // Only handle messages from TradingView domains
            if (!event.origin || !event.origin.includes('tradingview.com')) return;
            try {
                const msg = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
                if (!msg || typeof msg !== 'object') return;

                // Detect bar-style change (name: "chart_style" or "style")
                if (msg.name === 'chart_style' || msg.name === 'style') {
                    const newStyle = parseInt(msg.value) || 1;
                    const key = this._stateKey(this.selectedAccountId, this.selectedSymbol);
                    if (!this.chartStates[key]) this.chartStates[key] = {};
                    this.chartStates[key].chart_style = newStyle;
                    this._scheduleAutosave();
                }

                // Detect study added/removed (name: "study_added", "study_removed", or "studies")
                if (msg.name === 'study_added' || msg.name === 'study_removed' || msg.name === 'studies') {
                    const key = this._stateKey(this.selectedAccountId, this.selectedSymbol);
                    if (!this.chartStates[key]) this.chartStates[key] = {};
                    if (msg.name === 'study_added' && msg.value) {
                        const existing = this.chartStates[key].studies || [];
                        if (!existing.includes(msg.value)) {
                            this.chartStates[key].studies = [...existing, msg.value];
                            this._scheduleAutosave();
                        }
                    } else if (msg.name === 'study_removed' && msg.value) {
                        const existing = this.chartStates[key].studies || [];
                        this.chartStates[key].studies = existing.filter(s => s !== msg.value);
                        this._scheduleAutosave();
                    } else if (msg.name === 'studies' && Array.isArray(msg.value)) {
                        this.chartStates[key].studies = msg.value;
                        this._scheduleAutosave();
                    }
                }
            } catch { /* ignore non-JSON or unrelated messages */ }
        };
        window.addEventListener('message', this._tvMessageHandler);
    },

    updateChartTimeframe(tf) {
        this.selectedTimeframe = tf;

        // Update cached state for this symbol
        const key = this._stateKey(this.selectedAccountId, this.selectedSymbol);
        if (!this.chartStates[key]) this.chartStates[key] = {};
        this.chartStates[key].timeframe = tf;

        const tfTitle = document.getElementById('chart-timeframe-title');
        if (tfTitle) tfTitle.textContent = tf;

        this._scheduleAutosave();
        this.initTradingViewWidget();
    },

    async selectSymbol(symbol) {
        // Save current symbol's state before switching
        if (this.selectedSymbol !== symbol && this.selectedAccountId) {
            await this._doAutosave();
        }

        this.selectedSymbol = symbol;

        const symCode  = document.getElementById('active-symbol-code');
        const symTitle = document.getElementById('chart-symbol-title');
        if (symCode)  symCode.textContent  = symbol;
        if (symTitle) symTitle.textContent = symbol;

        // Update contract size info
        const contractLabels = {
            'XAUUSD': '1 Lot = 100 oz',
            'BTCUSD': '1 Lot = 1 BTC',
            'NAS100': '1 Lot = 1 Unit',
            'US30':   '1 Lot = 1 Unit',
            'SPX500': '1 Lot = 1 Unit',
            'GER40':  '1 Lot = 1 Unit',
            'UK100':  '1 Lot = 1 Unit',
            // Bangladesh / DSE stocks
            'GRAMEENPHONE': '1 Lot = 1 Share (BDT)',
            'SQURPHARMA':   '1 Lot = 1 Share (BDT)',
            'BATBC':        '1 Lot = 1 Share (BDT)',
        };
        const lotInfo = document.getElementById('lot-contract-size');
        if (lotInfo) lotInfo.textContent = contractLabels[symbol] || '1 Lot = 100,000';

        this.renderMarketWatch();
        this.updateRiskCalculator();

        // Load the previously saved state for this symbol (async — updates timeframe then renders chart)
        this._loadSymbolState(symbol).then(symState => {
            // Restore this symbol's timeframe if it differs
            const restoredTf = symState.timeframe || '5m';
            this.selectedTimeframe = restoredTf;

            document.querySelectorAll('#timeframe-selector .tf-btn').forEach(btn => {
                btn.classList.toggle('active', btn.getAttribute('data-tf') === restoredTf);
            });
            const tfTitle = document.getElementById('chart-timeframe-title');
            if (tfTitle) tfTitle.textContent = restoredTf;

            this.initTradingViewWidget();
            this._scheduleAutosave(); // record the symbol switch
        });
    },

    // ═══════════════════════════════════════════════
    //  MARKET WATCH PANEL
    // ═══════════════════════════════════════════════
    renderMarketWatch(quotes = this.quotes) {
        const container = document.getElementById('terminal-market-watch-list');
        if (!container) return;

        const query = (document.getElementById('terminal-market-search')?.value || '').toLowerCase().trim();
        let list = Object.values(quotes);

        if (list.length === 0) {
            container.innerHTML = `<div style="padding:16px; text-align:center; color:var(--text-muted); font-size:12px;">Connecting to live data...</div>`;
            return;
        }

        if (query) {
            list = list.filter(m => m.symbol.toLowerCase().includes(query) || (m.name || '').toLowerCase().includes(query));
        }

        // Group symbols by category.
        // Symbols without a category field fall into a default group rendered first.
        const CATEGORY_ORDER = ['Metals & Crypto', 'Forex', 'Indices', 'BD Stocks'];
        const SYMBOL_TO_CATEGORY = {
            XAUUSD: 'Metals & Crypto', BTCUSD: 'Metals & Crypto',
            EURUSD: 'Forex', GBPUSD: 'Forex', USDJPY: 'Forex',
            AUDUSD: 'Forex', USDCAD: 'Forex', USDCHF: 'Forex', NZDUSD: 'Forex',
            NAS100: 'Indices', US30: 'Indices', SPX500: 'Indices', GER40: 'Indices', UK100: 'Indices',
            GRAMEENPHONE: 'BD Stocks', SQURPHARMA: 'BD Stocks', BATBC: 'BD Stocks',
        };

        const groups = {};
        list.forEach(m => {
            const cat = m.category || SYMBOL_TO_CATEGORY[m.symbol] || 'Other';
            if (!groups[cat]) groups[cat] = [];
            groups[cat].push(m);
        });

        // Render in defined category order
        const orderedCats = [...CATEGORY_ORDER, ...Object.keys(groups).filter(c => !CATEGORY_ORDER.includes(c))];

        const renderSymbolRow = (m) => {
            const isSelected   = m.symbol === this.selectedSymbol;
            const isUp         = (m.change || 0) >= 0;
            const change       = Number(m.change || 0).toFixed(2);
            const isUnavail    = m.status === 'UNAVAILABLE';
            const currency     = m.currency || 'USD';
            const priceDisplay = isUnavail
                ? '—'
                : Number(m.bid || m.price).toFixed(m.digits || 2);

            // Feed status dot (only for symbols that carry an explicit status)
            let statusDot = '';
            if (m.status) {
                const dotColor = {
                    LIVE:        '#16c784',
                    STALE:       '#f5a623',
                    DISCONNECTED:'#ea3943',
                    UNAVAILABLE: '#64748b',
                }[m.status] || '#64748b';
                statusDot = `<span title="${m.status}" style="display:inline-block;width:5px;height:5px;border-radius:50%;background:${dotColor};margin-left:3px;vertical-align:middle;"></span>`;
            }

            return `
                <div class="symbol-row ${isSelected ? 'active' : ''} ${isUnavail ? 'symbol-row-unavail' : ''}"
                     onclick="Terminal.selectSymbol('${m.symbol}')">
                    <div style="display:flex; flex-direction:column; gap:2px;">
                        <span style="font-weight:800; font-family:'JetBrains Mono'; color:var(--text-heading); font-size:12px;">
                            ${m.symbol}${statusDot}
                        </span>
                        <span style="font-size:9px; color:var(--text-muted);">${m.name || ''}</span>
                    </div>
                    <div style="text-align:right;">
                        <div class="mono-font" style="font-size:12px; font-weight:700; color:${isUnavail ? 'var(--text-muted)' : (isUp ? 'var(--color-buy)' : 'var(--color-sell)')
};">
                            ${priceDisplay}${isUnavail ? '' : (currency !== 'USD' ? ` <span style="font-size:8px;opacity:0.7;">${currency}</span>` : '')}
                        </div>
                        <div style="font-size:9px; color:${isUnavail ? 'var(--text-muted)' : (isUp ? 'var(--color-buy)' : 'var(--color-sell)')
};">
                            ${isUnavail ? 'UNAVAILABLE' : ((isUp ? '+' : '') + change + '%')}
                        </div>
                    </div>
                </div>`;
        };

        let html = '';
        orderedCats.forEach(cat => {
            if (!groups[cat] || groups[cat].length === 0) return;
            // Category header — only show when not in search mode
            if (!query) {
                html += `<div class="market-category-header">${cat}</div>`;
            }
            html += groups[cat].map(renderSymbolRow).join('');
        });

        container.innerHTML = html || `<div style="padding:16px; text-align:center; color:var(--text-muted); font-size:12px;">No symbols found</div>`;
    },

    // ═══════════════════════════════════════════════
    //  LIVE PRICE UPDATES
    // ═══════════════════════════════════════════════
    updateHeaderAndTicketPrices(quotes) {
        const quote = quotes[this.selectedSymbol];
        if (!quote) return;

        const digits = quote.digits || 2;
        const ticketSell = document.getElementById('ticket-sell-price');
        const ticketBuy = document.getElementById('ticket-buy-price');
        const chartBid = document.getElementById('chart-bid-val');
        const chartAsk = document.getElementById('chart-ask-val');
        const chartSpread = document.getElementById('chart-spread-val');

        if (ticketSell) ticketSell.textContent = Number(quote.bid).toFixed(digits);
        if (ticketBuy) ticketBuy.textContent = Number(quote.ask).toFixed(digits);
        if (chartBid) chartBid.textContent = Number(quote.bid).toFixed(digits);
        if (chartAsk) chartAsk.textContent = Number(quote.ask).toFixed(digits);
        if (chartSpread) chartSpread.textContent = quote.spread;

        // Update position modal close price if open
        if (this.activePositionModal !== null) {
            const pos = this.orders.find(o => o.id === this.activePositionModal);
            if (pos) {
                const closePrice = (pos.order_type || '').toLowerCase() === 'buy' ? quote.bid : quote.ask;
                const closePriceElem = document.getElementById('mgmt-close-price');
                if (closePriceElem) closePriceElem.textContent = Number(closePrice).toFixed(digits);

                const pnl = this.computePnL(pos, quote);
                const pnlElem = document.getElementById('mgmt-est-pnl');
                if (pnlElem) {
                    pnlElem.textContent = `${pnl >= 0 ? '+' : ''}${Axentra.formatCurrency(pnl)}`;
                    pnlElem.className = `mono-font ${pnl >= 0 ? 'text-buy' : 'text-sell'}`;
                }
            }
        }

        this.updateRiskCalculator();
    },

    // ═══════════════════════════════════════════════
    //  LOT STEPPER & RISK CALCULATOR
    // ═══════════════════════════════════════════════
    stepLot(delta) {
        const input = document.getElementById('order-lot-input');
        if (!input) return;
        let current = parseFloat(input.value || 0.10);
        current = Math.max(0.01, Math.min(100.00, parseFloat((current + delta).toFixed(2))));
        input.value = current.toFixed(2);
        this.updateRiskCalculator();
    },

    // Debounce timer for margin API calls (avoid spamming on every keystroke)
    _marginTimer: null,

    updateRiskCalculator() {
        // Debounce: wait 300ms after last change before hitting the server
        clearTimeout(this._marginTimer);
        this._marginTimer = setTimeout(() => this._fetchAndRenderMargin(), 300);
    },

    async _fetchAndRenderMargin() {
        const lot   = parseFloat(document.getElementById('order-lot-input')?.value || 0.10);
        const quote = this.quotes[this.selectedSymbol] || {};
        const price = quote.ask || quote.price || 0;

        // ── Local (instant) estimates while the server call is in flight ──────
        const leverageStr = this.selectedAccount?.leverage || '1:100';
        const leverageVal = parseInt(leverageStr.replace('1:', '') || 100);
        const levElem     = document.getElementById('calc-leverage');
        if (levElem) levElem.textContent = leverageStr;

        // SL-based risk estimate (purely local, doesn't need server)
        const slPrice     = parseFloat(document.getElementById('order-sl-input')?.value || 0);
        const estRiskElem = document.getElementById('calc-est-risk');
        if (slPrice > 0 && estRiskElem && price > 0) {
            const cs      = this.getContractSize(this.selectedSymbol);
            const riskDiff = Math.abs(price - slPrice);
            estRiskElem.textContent = Axentra.formatCurrency(riskDiff * lot * cs);
        } else if (estRiskElem) {
            estRiskElem.textContent = '$0.00';
        }

        // ── Server call for authoritative margin numbers ──────────────────────
        if (!this.selectedAccountId || !price) return;

        try {
            const params = new URLSearchParams({
                symbol:    this.selectedSymbol,
                lot:       lot,
                price:     price,
                accountId: this.selectedAccountId,
            });
            const data = await Axentra.fetchAPI(`/order/margin?${params}`, { silent: true });
            if (!data) return;

            // ── Populate Risk Calculator panel ────────────────────────────────
            const r = data.rules || {};

            // Symbol trading rules
            const contractElem = document.getElementById('calc-contract-size');
            if (contractElem) {
                const cur = r.currency && r.currency !== 'USD' ? ` ${r.currency}` : '';
                contractElem.textContent = r.contractSize != null
                    ? `${r.contractSize} units${cur}`
                    : '—';
            }
            const tickElem = document.getElementById('calc-tick-info');
            if (tickElem) tickElem.textContent = r.tickSize != null
                ? `${r.tickSize} / $${r.tickValue}`
                : '—';

            const lotRulesElem = document.getElementById('calc-lot-rules');
            if (lotRulesElem) lotRulesElem.textContent = r.minLot != null
                ? `${r.minLot} / ${r.lotStep} / ${r.maxLot}`
                : '—';

            // Margin figures
            const setEl = (id, val) => {
                const el = document.getElementById(id);
                if (el) el.textContent = val;
            };
            setEl('calc-req-margin',  Axentra.formatCurrency(data.requiredMargin || 0));
            setEl('calc-used-margin', Axentra.formatCurrency(data.usedMargin     || 0));
            setEl('calc-free-margin', Axentra.formatCurrency(data.freeMargin     || 0));
            setEl('calc-leverage',    data.leverage || leverageStr);

            // Margin level with colour coding
            const mlEl = document.getElementById('calc-margin-level');
            if (mlEl) {
                if (data.marginLevel != null) {
                    mlEl.textContent = `${data.marginLevel.toFixed(1)}%`;
                    mlEl.style.color = data.marginLevel < 120
                        ? 'var(--color-sell)'
                        : data.marginLevel < 200
                            ? '#f5a623'
                            : 'var(--color-buy)';
                } else {
                    mlEl.textContent = '—';
                    mlEl.style.color = '';
                }
            }

            // ── Update header strip ───────────────────────────────────────────
            const hdrUm  = document.getElementById('hdr-used-margin');
            const hdrFm  = document.getElementById('hdr-free-margin');
            const hdrMl  = document.getElementById('hdr-margin-level');
            if (hdrUm) hdrUm.textContent = Axentra.formatCurrency(data.usedMargin || 0);
            if (hdrFm) {
                hdrFm.textContent = Axentra.formatCurrency(data.freeMargin || 0);
                hdrFm.style.color = (data.freeMargin || 0) < 0
                    ? 'var(--color-sell)' : 'var(--color-buy)';
            }
            if (hdrMl) {
                if (data.marginLevel != null) {
                    hdrMl.textContent = `${data.marginLevel.toFixed(1)}%`;
                    hdrMl.style.color = data.marginLevel < 120
                        ? 'var(--color-sell)'
                        : data.marginLevel < 200
                            ? '#f5a623'
                            : 'inherit';
                } else {
                    hdrMl.textContent = '—';
                    hdrMl.style.color = '';
                }
            }

            // ── Lot validation error ──────────────────────────────────────────
            const lotErrEl = document.getElementById('calc-lot-error');
            if (lotErrEl) {
                if (data.lotError) {
                    lotErrEl.textContent = `⚠ ${data.lotError}`;
                    lotErrEl.style.display = 'block';
                } else {
                    lotErrEl.style.display = 'none';
                }
            }

            // ── Margin warning ────────────────────────────────────────────────
            const marginWarnEl = document.getElementById('calc-margin-warn');
            if (marginWarnEl) {
                const reqM  = data.requiredMargin || 0;
                const freeM = data.freeMargin     || 0;
                if (reqM > freeM && reqM > 0) {
                    marginWarnEl.textContent = `⚠ Insufficient margin (need ${Axentra.formatCurrency(reqM)}, free ${Axentra.formatCurrency(freeM)})`;
                    marginWarnEl.style.display = 'block';
                } else {
                    marginWarnEl.style.display = 'none';
                }
            }

            // ── Session status ────────────────────────────────────────────────
            const sessionEl = document.getElementById('calc-session-status');
            if (sessionEl) {
                if (!data.sessionOk) {
                    sessionEl.textContent    = `⏰ ${data.sessionMessage || 'Market closed'}`;
                    sessionEl.style.display  = 'block';
                    sessionEl.style.background = 'rgba(234,57,67,0.12)';
                    sessionEl.style.color    = 'var(--color-sell)';
                } else {
                    sessionEl.style.display  = 'none';
                }
            }

            // ── Update lot input constraints from server rules ─────────────────
            const lotInput = document.getElementById('order-lot-input');
            if (lotInput && r.minLot != null) {
                lotInput.min  = r.minLot;
                lotInput.max  = r.maxLot;
                lotInput.step = r.lotStep;
            }

        } catch (e) {
            // Silent — margin API failure is non-critical for display
        }
    },

    // ═══════════════════════════════════════════════
    //  ORDER CATEGORY SWITCHER
    // ═══════════════════════════════════════════════
    setOrderCategory(cat) {
        this.orderCategory = cat;

        document.getElementById('tab-order-market')?.classList.toggle('active', cat === 'market');
        document.getElementById('tab-order-pending')?.classList.toggle('active', cat === 'pending');

        const pendingTypeGroup = document.getElementById('pending-type-group');
        const pendingPriceGroup = document.getElementById('pending-price-group');
        const marketBtns = document.getElementById('market-execution-buttons');
        const placePendingBtn = document.getElementById('place-pending-btn');

        if (cat === 'market') {
            if (pendingTypeGroup) pendingTypeGroup.style.display = 'none';
            if (pendingPriceGroup) pendingPriceGroup.style.display = 'none';
            if (marketBtns) marketBtns.style.display = 'grid';
            if (placePendingBtn) placePendingBtn.style.display = 'none';
        } else {
            if (pendingTypeGroup) pendingTypeGroup.style.display = 'block';
            if (pendingPriceGroup) pendingPriceGroup.style.display = 'block';
            if (marketBtns) marketBtns.style.display = 'none';
            if (placePendingBtn) placePendingBtn.style.display = 'block';
        }
    },

    // ═══════════════════════════════════════════════
    //  MARKET ORDER EXECUTION
    // ═══════════════════════════════════════════════
    async executeOrder(side) {
        if (!this.selectedAccountId) {
            Axentra.toast('Please select a trading account first', 'warning');
            return;
        }

        const quote = this.quotes[this.selectedSymbol];
        if (!quote) {
            Axentra.toast('Waiting for live market price...', 'warning');
            return;
        }

        const lot       = parseFloat(document.getElementById('order-lot-input')?.value || 0.10);
        const sl        = parseFloat(document.getElementById('order-sl-input')?.value  || 0);
        const tp        = parseFloat(document.getElementById('order-tp-input')?.value  || 0);
        const openPrice = side.toLowerCase() === 'buy' ? quote.ask : quote.bid;

        try {
            const res = await Axentra.fetchAPI('/order/create', {
                method: 'POST',
                body:   JSON.stringify({
                    accountId:  this.selectedAccountId,
                    orderType:  side.toLowerCase(),
                    symbol:     this.selectedSymbol,
                    lot,
                    openPrice,
                    stopLoss:   sl > 0 ? sl : null,
                    takeProfit: tp > 0 ? tp : null,
                })
            });

            if (res) {
                Axentra.toast(
                    `${side.toUpperCase()} ${lot} Lot ${this.selectedSymbol} @ ${Number(openPrice).toFixed(quote.digits || 2)}`,
                    'success'
                );
                await this.loadSelectedAccount();
                this.updateRiskCalculator(); // refresh margin display after new position
            }
        } catch (e) {
            // fetchAPI already toasts the server error message — no double-toast needed
            console.error('Error executing market order:', e);
        }
    },

    // ═══════════════════════════════════════════════
    //  PENDING ORDER EXECUTION
    // ═══════════════════════════════════════════════
    async executePendingOrder() {
        if (!this.selectedAccountId) {
            Axentra.toast('Please select a trading account first', 'warning');
            return;
        }

        const pendingType = document.getElementById('pending-type-select')?.value || 'buy_limit';
        const triggerPrice = parseFloat(document.getElementById('order-entry-price-input')?.value || 0);

        if (!triggerPrice || triggerPrice <= 0) {
            Axentra.toast('Please enter a valid trigger price', 'warning');
            return;
        }

        const lot = parseFloat(document.getElementById('order-lot-input')?.value || 0.10);
        const sl = parseFloat(document.getElementById('order-sl-input')?.value || 0);
        const tp = parseFloat(document.getElementById('order-tp-input')?.value || 0);

        try {
            const res = await Axentra.fetchAPI('/order/create', {
                method: 'POST',
                body: JSON.stringify({
                    accountId: this.selectedAccountId,
                    orderType: pendingType,
                    symbol: this.selectedSymbol,
                    lot,
                    openPrice: triggerPrice,
                    triggerPrice,
                    stopLoss: sl > 0 ? sl : null,
                    takeProfit: tp > 0 ? tp : null
                })
            });

            if (res) {
                Axentra.toast(`Placed ${pendingType.toUpperCase()} @ ${triggerPrice}`, 'success');
                await this.loadSelectedAccount();
                this.updateRiskCalculator();
            }
        } catch (e) {
            console.error('Error placing pending order:', e);
        }
    },

    // ═══════════════════════════════════════════════
    //  POSITION P/L CALCULATION (FRONTEND DISPLAY ONLY)
    //  Backend is source of truth for realized P/L
    // ═══════════════════════════════════════════════
    getContractSize(symbol) {
        const sizes = {
            'XAUUSD': 100, 'BTCUSD': 1,
            'NAS100': 1, 'US30': 1, 'SPX500': 1, 'GER40': 1, 'UK100': 1,
            // Bangladesh / DSE stocks: 1 lot = 1 share
            'GRAMEENPHONE': 1, 'SQURPHARMA': 1, 'BATBC': 1,
        };
        return sizes[symbol] || 100000;
    },

    computePnL(order, quote) {
        if (!quote) return 0;
        const isBuy = (order.order_type || '').toLowerCase() === 'buy';
        const currentPrice = isBuy ? (quote.bid || quote.price) : (quote.ask || quote.price);
        const diff = isBuy ? (currentPrice - order.open_price) : (order.open_price - currentPrice);
        const cs = this.getContractSize(order.symbol);
        return diff * (order.lot || 0.01) * cs;
    },

    calculateLivePositionsPnl(quotes = this.quotes) {
        let totalPnl = 0;
        const openOrders = this.orders.filter(o => o.status === 'open');

        openOrders.forEach(order => {
            const quote = quotes[order.symbol];
            totalPnl += this.computePnL(order, quote);
        });

        const bal = this.selectedAccount ? Number(this.selectedAccount.balance) : 0;
        const equity = bal + totalPnl;

        // Estimate used margin (simplified)
        let usedMargin = 0;
        const leverageVal = parseInt((this.selectedAccount?.leverage || '1:100').replace('1:', '') || 100);
        openOrders.forEach(order => {
            const cs = this.getContractSize(order.symbol);
            const q = quotes[order.symbol];
            const price = q ? q.price : Number(order.open_price);
            usedMargin += (order.lot * cs * price) / leverageVal;
        });

        const freeMargin = equity - usedMargin;

        // Update header
        const hdrBal = document.getElementById('hdr-balance');
        const hdrEq  = document.getElementById('hdr-equity');
        const hdrFm  = document.getElementById('hdr-free-margin');
        const hdrUm  = document.getElementById('hdr-used-margin');
        const hdrMl  = document.getElementById('hdr-margin-level');
        const hdrPnl = document.getElementById('hdr-floating-pnl');

        if (hdrBal) hdrBal.textContent = Axentra.formatCurrency(bal);
        if (hdrEq)  hdrEq.textContent  = Axentra.formatCurrency(equity);
        if (hdrFm) {
            hdrFm.textContent  = Axentra.formatCurrency(freeMargin);
            hdrFm.style.color  = freeMargin < 0 ? 'var(--color-sell)' : 'var(--color-buy)';
        }
        if (hdrUm) hdrUm.textContent = Axentra.formatCurrency(usedMargin);
        if (hdrMl) {
            if (usedMargin > 0) {
                const ml = (equity / usedMargin) * 100;
                hdrMl.textContent = `${ml.toFixed(1)}%`;
                hdrMl.style.color = ml < 120 ? 'var(--color-sell)' : ml < 200 ? '#f5a623' : 'inherit';
            } else {
                hdrMl.textContent = '—';
                hdrMl.style.color = '';
            }
        }
        if (hdrPnl) {
            hdrPnl.textContent = `${totalPnl >= 0 ? '+' : ''}${Axentra.formatCurrency(totalPnl)}`;
            hdrPnl.className   = totalPnl >= 0 ? 'text-buy' : 'text-sell';
        }

        // Re-render positions with live data
        this.renderPositionsTable(quotes);
    },

    // ═══════════════════════════════════════════════
    //  TOOLBOX TAB SWITCHER
    // ═══════════════════════════════════════════════
    switchToolboxTab(tab) {
        this.activeToolboxTab = tab;

        ['positions', 'pending', 'history'].forEach(t => {
            document.getElementById(`btn-tab-${t}`)?.classList.toggle('active', t === tab);
            const wrap = document.getElementById(`wrap-${t === 'positions' ? 'positions' : t === 'pending' ? 'pending' : 'history'}-table`);
            if (wrap) wrap.style.display = t === tab ? 'block' : 'none';
        });
    },

    // ═══════════════════════════════════════════════
    //  POSITIONS TABLE RENDERER
    // ═══════════════════════════════════════════════
    renderPositionsTable(quotes = this.quotes) {
        const tbody = document.getElementById('terminal-positions-tbody');
        const countBadge = document.getElementById('count-positions');
        if (!tbody) return;

        const openOrders = this.orders.filter(o => o.status === 'open');
        if (countBadge) countBadge.textContent = openOrders.length;

        if (openOrders.length === 0) {
            tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:20px; color:var(--text-muted);">No open positions</td></tr>`;
            return;
        }

        tbody.innerHTML = openOrders.map(o => {
            const quote = quotes[o.symbol];
            const isBuy = (o.order_type || '').toLowerCase() === 'buy';
            const currentPrice = quote ? (isBuy ? quote.bid : quote.ask) : Number(o.open_price);
            const pnl = this.computePnL(o, quote);
            const digits = quote?.digits || 2;

            return `
                <tr class="position-row" onclick="Terminal.openPositionModal(${o.id})" title="Click to manage this position">
                    <td class="mono-font" style="font-weight:700; color:var(--text-heading);">#${o.id}</td>
                    <td><span class="mono-font" style="font-weight:800;">${o.symbol}</span></td>
                    <td><span class="badge ${isBuy ? 'badge-success' : 'badge-danger'}">${(o.order_type || 'BUY').toUpperCase()}</span></td>
                    <td class="mono-font">${Number(o.lot).toFixed(2)}</td>
                    <td class="mono-font">${Number(o.open_price || 0).toFixed(digits)}</td>
                    <td class="mono-font" style="font-weight:700; color:${isBuy ? 'var(--color-buy)' : 'var(--color-sell)'};">${Number(currentPrice).toFixed(digits)}</td>
                    <td class="mono-font text-muted">${o.stop_loss ? Number(o.stop_loss).toFixed(digits) : '—'}</td>
                    <td class="mono-font text-muted">${o.take_profit ? Number(o.take_profit).toFixed(digits) : '—'}</td>
                    <td class="mono-font ${pnl >= 0 ? 'text-buy' : 'text-sell'}" style="font-weight:800;">
                        ${pnl >= 0 ? '+' : ''}${Axentra.formatCurrency(pnl)}
                    </td>
                    <td style="text-align:right;" onclick="event.stopPropagation()">
                        <div style="display:inline-flex; gap:6px; justify-content:flex-end;">
                            <button onclick="Terminal.closeOrder(${o.id})" class="btn btn-sm btn-close-pos-direct" style="background:rgba(234,57,67,0.15); border:1px solid rgba(234,57,67,0.4); color:var(--color-sell); border-radius:4px; padding:3px 8px; font-size:10px; font-weight:700; cursor:pointer;" title="Close position immediately at live market price">
                                CLOSE
                            </button>
                            <button onclick="Terminal.openPositionModal(${o.id})" class="btn btn-sm" style="background:rgba(91,164,245,0.1); border:1px solid rgba(91,164,245,0.3); color:var(--primary); border-radius:4px; padding:3px 8px; font-size:10px; cursor:pointer;" title="Manage SL/TP or Partial Close">
                                Manage
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
    },

    // ═══════════════════════════════════════════════
    //  PENDING ORDERS TABLE
    // ═══════════════════════════════════════════════
    renderPendingOrdersTable() {
        const tbody = document.getElementById('terminal-pending-tbody');
        const countBadge = document.getElementById('count-pending');
        if (!tbody) return;

        const pending = this.orders.filter(o => o.status === 'pending');
        if (countBadge) countBadge.textContent = pending.length;

        if (pending.length === 0) {
            tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:20px; color:var(--text-muted);">No pending orders</td></tr>`;
            return;
        }

        tbody.innerHTML = pending.map(o => {
            const tp = (o.order_type || '').toUpperCase();
            const isB = tp.includes('BUY');
            return `
                <tr>
                    <td class="mono-font" style="font-weight:700;">#${o.id}</td>
                    <td><span class="mono-font" style="font-weight:800;">${o.symbol}</span></td>
                    <td><span class="badge ${isB ? 'badge-success' : 'badge-danger'}" style="font-size:9px;">${tp}</span></td>
                    <td class="mono-font">${Number(o.lot).toFixed(2)}</td>
                    <td class="mono-font" style="font-weight:700; color:var(--primary);">${Number(o.trigger_price || o.open_price).toFixed(2)}</td>
                    <td class="mono-font text-muted">${o.stop_loss ? Number(o.stop_loss).toFixed(2) : '—'}</td>
                    <td class="mono-font text-muted">${o.take_profit ? Number(o.take_profit).toFixed(2) : '—'}</td>
                    <td><span class="badge badge-demo" style="font-size:9px;">PENDING</span></td>
                    <td style="text-align:right;">
                        <button onclick="Terminal.cancelPendingOrder(${o.id})" class="btn btn-sm" style="background:rgba(234,57,67,0.1); border:1px solid rgba(234,57,67,0.3); color:var(--color-sell); border-radius:4px; padding:3px 8px; font-size:10px; cursor:pointer;">
                            Cancel
                        </button>
                    </td>
                </tr>
            `;
        }).join('');
    },

    // ═══════════════════════════════════════════════
    //  HISTORY TABLE
    // ═══════════════════════════════════════════════
    renderHistoryTable() {
        const tbody = document.getElementById('terminal-history-tbody');
        const countBadge = document.getElementById('count-history');
        if (!tbody) return;

        const history = this.historyOrders || [];
        if (countBadge) countBadge.textContent = history.length;

        if (history.length === 0) {
            tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:20px; color:var(--text-muted);">No closed trades</td></tr>`;
            return;
        }

        tbody.innerHTML = history.map(o => {
            const pnl = Number(o.profit || 0);
            const isBuy = (o.order_type || '').toLowerCase() === 'buy';
            return `
                <tr>
                    <td class="mono-font" style="font-weight:700;">#${o.id}</td>
                    <td><span class="mono-font" style="font-weight:800;">${o.symbol}</span></td>
                    <td><span class="badge ${isBuy ? 'badge-success' : 'badge-danger'}" style="font-size:9px;">${(o.order_type || 'BUY').toUpperCase()}</span></td>
                    <td class="mono-font">${Number(o.lot).toFixed(2)}</td>
                    <td class="mono-font">${Number(o.open_price || 0).toFixed(2)}</td>
                    <td class="mono-font">${Number(o.close_price || o.open_price).toFixed(2)}</td>
                    <td class="mono-font ${pnl >= 0 ? 'text-buy' : 'text-sell'}" style="font-weight:700;">
                        ${pnl >= 0 ? '+' : ''}${Axentra.formatCurrency(pnl)}
                    </td>
                    <td><span class="badge badge-demo" style="font-size:9px;">${o.close_reason || 'MANUAL'}</span></td>
                    <td style="text-align:right; font-size:10px;" class="text-muted">${o.close_time ? o.close_time.toString().substring(0, 19).replace('T', ' ') : '—'}</td>
                </tr>
            `;
        }).join('');
    },

    // ═══════════════════════════════════════════════
    //  POSITION MANAGEMENT MODAL
    // ═══════════════════════════════════════════════
    openPositionModal(orderId) {
        const order = this.orders.find(o => String(o.id) === String(orderId) && o.status === 'open');
        if (!order) {
            Axentra.toast('Position not found or already closed', 'warning');
            return;
        }

        this.activePositionModal = order.id;

        const modal = document.getElementById('position-mgmt-modal');
        const title = document.getElementById('pos-mgmt-title');
        const infoGrid = document.getElementById('pos-mgmt-info');

        const isBuy = (order.order_type || '').toLowerCase() === 'buy';
        const quote = this.quotes[order.symbol];
        const pnl = this.computePnL(order, quote);
        const closePrice = quote ? (isBuy ? quote.bid : quote.ask) : order.open_price;
        const digits = quote?.digits || 2;

        if (title) title.textContent = `Position #${order.id} — ${order.symbol} ${(order.order_type || '').toUpperCase()}`;

        if (infoGrid) {
            infoGrid.innerHTML = `
                <div class="pos-info-item">
                    <span class="pos-info-label">Symbol</span>
                    <span class="pos-info-value">${order.symbol}</span>
                </div>
                <div class="pos-info-item">
                    <span class="pos-info-label">Type</span>
                    <span class="pos-info-value ${isBuy ? 'text-buy' : 'text-sell'}">${(order.order_type || '').toUpperCase()}</span>
                </div>
                <div class="pos-info-item">
                    <span class="pos-info-label">Volume</span>
                    <span class="pos-info-value">${Number(order.lot).toFixed(2)} Lots</span>
                </div>
                <div class="pos-info-item">
                    <span class="pos-info-label">Open Price</span>
                    <span class="pos-info-value">${Number(order.open_price).toFixed(digits)}</span>
                </div>
                <div class="pos-info-item">
                    <span class="pos-info-label">Current P/L</span>
                    <span class="pos-info-value ${pnl >= 0 ? 'text-buy' : 'text-sell'}">${pnl >= 0 ? '+' : ''}${Axentra.formatCurrency(pnl)}</span>
                </div>
                <div class="pos-info-item">
                    <span class="pos-info-label">Market Price</span>
                    <span class="pos-info-value">${Number(closePrice).toFixed(digits)}</span>
                </div>
            `;
        }

        // Pre-fill SL/TP inputs
        const slInput = document.getElementById('mgmt-sl-input');
        const tpInput = document.getElementById('mgmt-tp-input');
        if (slInput) slInput.value = order.stop_loss ? Number(order.stop_loss).toFixed(digits) : '';
        if (tpInput) tpInput.value = order.take_profit ? Number(order.take_profit).toFixed(digits) : '';

        // Pre-fill partial close
        const maxVolElem = document.getElementById('mgmt-max-vol');
        const partialVol = document.getElementById('mgmt-partial-vol');
        if (maxVolElem) maxVolElem.textContent = Number(order.lot).toFixed(2);
        if (partialVol) partialVol.value = '';
        if (partialVol) partialVol.max = order.lot;

        // Full close info
        const closePriceElem = document.getElementById('mgmt-close-price');
        const estPnlElem = document.getElementById('mgmt-est-pnl');
        if (closePriceElem) closePriceElem.textContent = Number(closePrice).toFixed(digits);
        if (estPnlElem) {
            estPnlElem.textContent = `${pnl >= 0 ? '+' : ''}${Axentra.formatCurrency(pnl)}`;
            estPnlElem.className = `mono-font ${pnl >= 0 ? 'text-buy' : 'text-sell'}`;
        }

        // Default to modify tab
        this.switchPosTab('modify');

        if (modal) modal.classList.add('active');
    },

    closePositionModal() {
        const modal = document.getElementById('position-mgmt-modal');
        if (modal) modal.classList.remove('active');
        this.activePositionModal = null;
    },

    switchPosTab(tab) {
        ['modify', 'partial', 'close'].forEach(t => {
            const btn = document.getElementById(`pos-tab-${t}`);
            const content = document.getElementById(`pos-content-${t}`);
            if (btn) btn.classList.toggle('active', t === tab);
            if (content) content.style.display = t === tab ? 'block' : 'none';
        });
    },

    // ═══════════════════════════════════════════════
    //  MODIFY SL/TP
    // ═══════════════════════════════════════════════
    async saveModifySLTP() {
        if (!this.activePositionModal) return;

        const sl = parseFloat(document.getElementById('mgmt-sl-input')?.value || 0);
        const tp = parseFloat(document.getElementById('mgmt-tp-input')?.value || 0);

        try {
            const res = await Axentra.fetchAPI('/order/update', {
                method: 'POST',
                body: JSON.stringify({
                    orderId: this.activePositionModal,
                    stopLoss: sl > 0 ? sl : null,
                    takeProfit: tp > 0 ? tp : null
                })
            });

            if (res) {
                Axentra.toast('SL/TP updated successfully', 'success');

                // Update local order object
                const order = this.orders.find(o => o.id === this.activePositionModal);
                if (order) {
                    order.stop_loss = sl > 0 ? sl : null;
                    order.take_profit = tp > 0 ? tp : null;
                }

                this.closePositionModal();
                this.renderPositionsTable();
                this.renderSLTPOverlay();
            }
        } catch (e) {
            console.error('Error updating SL/TP:', e);
        }
    },

    // ═══════════════════════════════════════════════
    //  PARTIAL CLOSE
    // ═══════════════════════════════════════════════
    async executePartialClose() {
        if (!this.activePositionModal) return;

        const closeVolume = parseFloat(document.getElementById('mgmt-partial-vol')?.value || 0);
        if (isNaN(closeVolume) || closeVolume <= 0) {
            Axentra.toast('Please enter a valid volume to close', 'warning');
            return;
        }

        const order = this.orders.find(o => String(o.id) === String(this.activePositionModal));
        if (!order) return;

        if (closeVolume > Number(order.lot)) {
            Axentra.toast(`Cannot close ${closeVolume} lots — position only has ${order.lot} lots`, 'error');
            return;
        }

        const isBuy = (order.order_type || '').toLowerCase() === 'buy';
        const quote = this.quotes[order.symbol];
        const closePrice = quote ? (isBuy ? quote.bid : quote.ask) : order.open_price;

        try {
            const res = await Axentra.fetchAPI('/order/partial-close', {
                method: 'POST',
                body: JSON.stringify({
                    orderId: this.activePositionModal,
                    closeVolume,
                    closePrice
                })
            });

            if (res) {
                Axentra.toast(res.message, 'success');
                this.closePositionModal();
                await this.refreshAccountData();
                await this.loadSelectedAccount();
            }
        } catch (e) {
            console.error('Error executing partial close:', e);
        }
    },

    // ═══════════════════════════════════════════════
    //  FULL CLOSE
    // ═══════════════════════════════════════════════
    async executeFullClose() {
        if (!this.activePositionModal) return;

        const order = this.orders.find(o => String(o.id) === String(this.activePositionModal));
        if (!order) return;

        const isBuy = (order.order_type || '').toLowerCase() === 'buy';
        const quote = this.quotes[order.symbol];
        const closePrice = quote ? (isBuy ? quote.bid : quote.ask) : order.open_price;

        try {
            const res = await Axentra.fetchAPI('/order/close', {
                method: 'POST',
                body: JSON.stringify({
                    orderId: this.activePositionModal,
                    closePrice
                })
            });

            if (res) {
                Axentra.toast(`Position #${this.activePositionModal} closed. P/L: ${Axentra.formatCurrency(res.profit)}`, 'success');
                this.closePositionModal();
                await this.refreshAccountData();
                await this.loadSelectedAccount();
            }
        } catch (e) {
            console.error('Error closing position:', e);
        }
    },

    // Direct close handler (from Close button in table)
    async closeOrder(orderId) {
        this.activePositionModal = orderId;
        await this.executeFullClose();
    },

    // ═══════════════════════════════════════════════
    //  CANCEL PENDING ORDER
    // ═══════════════════════════════════════════════
    async cancelPendingOrder(orderId) {
        try {
            const res = await Axentra.fetchAPI('/order/cancel', {
                method: 'POST',
                body: JSON.stringify({ orderId })
            });
            if (res) {
                Axentra.toast(`Cancelled pending order #${orderId}`, 'info');
                await this.loadSelectedAccount();
            }
        } catch (e) {
            console.error('Error cancelling pending order:', e);
        }
    },

    // ═══════════════════════════════════════════════
    //  SL/TP CHART OVERLAY — DRAGGABLE PRICE LINES
    // ═══════════════════════════════════════════════
    //
    // Architecture note:
    //   The TradingView free embed (tv.js) loads inside an <iframe>. We cannot read
    //   its internal visible price range from JavaScript. Instead we maintain our own
    //   _priceWindow {high, low} that is calibrated from open-position prices and
    //   recent live ticks so the overlay lines are positioned realistically.
    //   The window auto-expands on every tick so the lines track price movement.

    // Maintained price window for the currently selected symbol.
    // Updated by _updatePriceWindow() on every market tick and on init.
    _priceWindow: null,   // { high, low }  — the vertical range the overlay maps to

    // Snap a raw price to the instrument's tick size derived from digits.
    // e.g. digits=2 → 0.01, digits=5 → 0.00001
    _snapToTick(price, digits) {
        const tick = Math.pow(10, -digits);
        return Math.round(price / tick) * tick;
    },

    // Minimum pip-distance for SL/TP from entry (per symbol)
    _minDistance(symbol) {
        const m = {
            XAUUSD: 0.50, BTCUSD: 5.0,
            NAS100: 1.0,  US30: 1.0, SPX500: 0.5, GER40: 1.0, UK100: 0.5,
        };
        return m[symbol] || 0.0001;   // Forex: 0.0001 (1 pip)
    },

    // Calibrate _priceWindow from all visible data for the selected symbol.
    // Called on every tick and whenever positions change.
    _updatePriceWindow() {
        const sym   = this.selectedSymbol;
        const quote = this.quotes[sym];
        if (!quote) { this._priceWindow = null; return; }

        // Seed from live bid/ask + last 24h high/low
        let hi = Math.max(quote.high || quote.price, quote.ask || quote.price);
        let lo = Math.min(quote.low  || quote.price, quote.bid || quote.price);

        // Expand to include all open-position price levels for this symbol
        const positions = this.orders.filter(o => o.status === 'open' && o.symbol === sym);
        positions.forEach(o => {
            const prices = [
                Number(o.open_price),
                o.stop_loss   ? Number(o.stop_loss)   : null,
                o.take_profit ? Number(o.take_profit) : null,
            ].filter(Boolean);
            prices.forEach(p => { if (p > hi) hi = p; if (p < lo) lo = p; });
        });

        // Add a 15% padding on each side so lines never crowd the very edge
        const span = Math.max(hi - lo, quote.price * 0.005); // at least 0.5% span
        const pad  = span * 0.15;
        this._priceWindow = { high: hi + pad, low: Math.max(0, lo - pad) };
    },

    // Convert a price to a pixel top-offset within the overlay element.
    _priceToY(price, height) {
        if (!this._priceWindow) return null;
        const { high, low } = this._priceWindow;
        const range = high - low;
        if (range <= 0) return null;
        const pct = 1 - (price - low) / range;
        return Math.max(2, Math.min(height - 2, pct * height));
    },

    // Convert a pixel top-offset back to a price.
    _yToPrice(topPx, height) {
        if (!this._priceWindow) return null;
        const { high, low } = this._priceWindow;
        const pct   = 1 - topPx / height;
        return low + pct * (high - low);
    },

    // Full re-render of all SL/TP/Entry lines for open positions on the active symbol.
    // Skips silently if a drag is in progress (_isDraggingLine).
    renderSLTPOverlay() {
        if (this._isDraggingLine) return; // never destroy a live drag
        const layer = document.getElementById('chart-sl-tp-layer');
        if (!layer) return;
        layer.innerHTML = '';

        this._updatePriceWindow();
        if (!this._priceWindow) return;

        const viewport = document.getElementById('chart-viewport-container');
        if (!viewport) return;
        const H = viewport.clientHeight;
        if (H < 10) return;

        const positions = this.orders.filter(
            o => o.status === 'open' && o.symbol === this.selectedSymbol
        );

        positions.forEach(order => {
            const isBuy  = (order.order_type || '').toLowerCase() === 'buy';
            const digits = (this.quotes[this.selectedSymbol]?.digits) || 2;

            // ── Entry price line ──
            const entryY = this._priceToY(Number(order.open_price), H);
            if (entryY !== null) {
                const entryLine = this._makeStaticLine(
                    'entry-line',
                    entryY,
                    `#${order.id} ENTRY  ${Number(order.open_price).toFixed(digits)}`,
                    isBuy ? '#5ba4f5' : '#f5a623'
                );
                layer.appendChild(entryLine);
            }

            // ── Stop Loss line (draggable) ──
            if (order.stop_loss) {
                const slY = this._priceToY(Number(order.stop_loss), H);
                if (slY !== null) {
                    const slLine = this._makeDraggableLine(
                        'sl-line', slY, Number(order.stop_loss),
                        order, 'sl', H, digits, isBuy
                    );
                    layer.appendChild(slLine);
                }
            }

            // ── Take Profit line (draggable) ──
            if (order.take_profit) {
                const tpY = this._priceToY(Number(order.take_profit), H);
                if (tpY !== null) {
                    const tpLine = this._makeDraggableLine(
                        'tp-line', tpY, Number(order.take_profit),
                        order, 'tp', H, digits, isBuy
                    );
                    layer.appendChild(tpLine);
                }
            }
        });
    },

    // Create a non-draggable informational line (Entry).
    _makeStaticLine(cls, topPx, label, color) {
        const line = document.createElement('div');
        line.className = `chart-drag-line ${cls}`;
        line.style.cssText = `top:${topPx}px; background:linear-gradient(90deg,transparent 0%,${color}55 30%,${color} 100%); box-shadow:0 0 6px ${color}66; cursor:default; pointer-events:none;`;

        const handle = document.createElement('span');
        handle.className = 'chart-line-handle';
        handle.style.cssText = `border-color:${color}88; color:${color};`;
        handle.textContent  = label;
        line.appendChild(handle);
        return line;
    },

    // Create a draggable SL or TP line with full validation and API save on drop.
    _makeDraggableLine(cls, topPx, price, order, type, H, digits, isBuy) {
        const line = document.createElement('div');
        line.className = `chart-drag-line ${cls}`;
        line.style.top  = `${topPx}px`;

        const handle = document.createElement('span');
        handle.className = 'chart-line-handle';
        handle.textContent = `${type.toUpperCase()}  ${Number(price).toFixed(digits)}`;
        line.appendChild(handle);

        // Live price + validation badge shown during drag
        const tip = document.createElement('span');
        tip.className = 'chart-drag-tip';
        line.appendChild(tip);

        let startY        = 0;
        let startTopPx    = topPx;
        let prevPrice     = price;   // last committed price (used for rollback)
        let isDragging    = false;
        let rafId         = null;    // requestAnimationFrame handle
        let lastClientY   = 0;       // latest mouse Y tracked in rAF loop

        const validate = (newPrice, entryPrice) => {
            const minDist = this._minDistance(order.symbol);
            const diff    = newPrice - entryPrice;
            if (type === 'sl') {
                if (isBuy  && newPrice >= entryPrice) return 'SL must be below entry';
                if (!isBuy && newPrice <= entryPrice) return 'SL must be above entry';
            } else {
                if (isBuy  && newPrice <= entryPrice) return 'TP must be above entry';
                if (!isBuy && newPrice >= entryPrice) return 'TP must be below entry';
            }
            if (Math.abs(diff) < minDist) return `Min distance: ${minDist}`;
            return null; // valid
        };

        // rAF loop — runs only while dragging, updates position every frame
        const rafLoop = () => {
            if (!isDragging) return;

            const dy       = lastClientY - startY;
            const newTop   = Math.max(2, Math.min(H - 2, startTopPx + dy));
            const rawPrice = this._yToPrice(newTop, H);
            if (rawPrice !== null) {
                const snappedPrice = this._snapToTick(rawPrice, digits);
                const snappedTop   = this._priceToY(snappedPrice, H) ?? newTop;

                line.style.top     = `${snappedTop}px`;
                handle.textContent = `${type.toUpperCase()}  ${snappedPrice.toFixed(digits)}`;

                const err = validate(snappedPrice, Number(order.open_price));
                if (err) {
                    tip.textContent = `\u26A0 ${err}`;
                    tip.className   = 'chart-drag-tip tip-invalid';
                    line.classList.add('drag-invalid');
                    line.classList.remove('drag-valid');
                } else {
                    tip.textContent = `\u2713 ${snappedPrice.toFixed(digits)}`;
                    tip.className   = 'chart-drag-tip tip-valid';
                    line.classList.remove('drag-invalid');
                    line.classList.add('drag-valid');
                }
            }

            rafId = requestAnimationFrame(rafLoop);
        };

        line.addEventListener('mousedown', (e) => {
            // Only respond to primary mouse button
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();

            isDragging   = true;
            lastClientY  = e.clientY;
            startY       = e.clientY;
            startTopPx   = parseFloat(line.style.top) || topPx;

            // Prevent text selection across the whole page
            document.body.style.userSelect    = 'none';
            document.body.style.cursor        = 'ns-resize';

            // Mark the overlay layer so it captures stray hover events with correct cursor
            const overlayLayer = document.getElementById('chart-sl-tp-layer');
            if (overlayLayer) overlayLayer.classList.add('dragging-active');

            // Visual state — lock to dragging class, lift z-index
            line.classList.add('dragging');
            line.style.zIndex = '50';

            // Block renderSLTPOverlay from tearing down this DOM while dragging
            this._isDraggingLine = true;

            // Start rAF loop
            rafId = requestAnimationFrame(rafLoop);

            const onMove = (ev) => {
                // Track latest Y; the actual position update runs in the rAF loop
                lastClientY = ev.clientY;
            };

            const onUp = async (ev) => {
                if (!isDragging) return;
                isDragging = false;

                // Stop rAF loop
                if (rafId) { cancelAnimationFrame(rafId); rafId = null; }

                document.removeEventListener('mousemove', onMove);
                document.removeEventListener('mouseup',   onUp);

                // Restore body and overlay
                document.body.style.userSelect = '';
                document.body.style.cursor     = '';
                if (overlayLayer) overlayLayer.classList.remove('dragging-active');

                // Compute the final snapped price from current line position
                const currentTop   = parseFloat(line.style.top) || topPx;
                const rawPrice     = this._yToPrice(currentTop, H);
                const newPrice     = rawPrice !== null ? this._snapToTick(rawPrice, digits) : null;

                // Release drag lock — safe to re-render now
                this._isDraggingLine = false;

                // Clean up line visual state
                line.classList.remove('dragging', 'drag-valid', 'drag-invalid');
                line.style.zIndex = '';
                tip.textContent   = '';
                tip.className     = 'chart-drag-tip';

                if (newPrice === null) { this.renderSLTPOverlay(); return; }

                const err = validate(newPrice, Number(order.open_price));
                if (err) {
                    Axentra.toast(`Invalid ${type.toUpperCase()}: ${err}`, 'error');
                    this.renderSLTPOverlay(); // snap back to committed position
                    return;
                }

                // Optimistically keep line at new position while API call is in flight
                const snappedTop = this._priceToY(newPrice, H) ?? currentTop;
                line.style.top     = `${snappedTop}px`;
                handle.textContent = `${type.toUpperCase()}  ${newPrice.toFixed(digits)}`;

                const newSL = type === 'sl' ? newPrice : (order.stop_loss   ? Number(order.stop_loss)   : null);
                const newTP = type === 'tp' ? newPrice : (order.take_profit ? Number(order.take_profit) : null);

                try {
                    const res = await Axentra.fetchAPI('/order/update', {
                        method: 'POST',
                        body:   JSON.stringify({
                            orderId:    order.id,
                            stopLoss:   newSL,
                            takeProfit: newTP,
                        })
                    });

                    if (res) {
                        // Commit to local order object
                        if (type === 'sl') order.stop_loss   = newPrice;
                        else               order.take_profit = newPrice;
                        prevPrice = newPrice;

                        Axentra.toast(
                            `${type.toUpperCase()} updated \u2192 ${newPrice.toFixed(digits)}`,
                            'success'
                        );
                        // Re-render so P/L and manage-modal reflect the new value
                        this.calculateLivePositionsPnl(this.quotes);
                        this.renderSLTPOverlay();
                    } else {
                        throw new Error('No response from server');
                    }
                } catch (apiErr) {
                    // Rollback to previous committed value
                    if (type === 'sl') order.stop_loss   = prevPrice;
                    else               order.take_profit = prevPrice;
                    Axentra.toast(`Failed to update ${type.toUpperCase()} \u2014 restored`, 'error');
                    this.renderSLTPOverlay();
                }
            };

            document.addEventListener('mousemove', onMove);
            document.addEventListener('mouseup',   onUp);
        });

        return line;
    }

};