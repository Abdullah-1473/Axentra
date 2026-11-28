/**
 * AXENTRA - Dashboard Module Logic
 * Real-Time WebSocket Streaming, Collapsible Panels, Demo Account Management, & Live Metrics.
 */

document.addEventListener('DOMContentLoaded', () => {
    Axentra.initLayout('dashboard');
    Dashboard.init();
});

const Dashboard = {
    // State Store
    accounts: [],
    selectedAccountId: null,
    selectedAccount: null,
    orders: [],
    favorites: JSON.parse(localStorage.getItem('axentra_favorites') || '["XAUUSD","BTCUSD","EURUSD","GBPUSD","NAS100"]'),
    marketSearchQuery: '',
    currentEditField: null,

    async init() {
        this.loadUser();
        this.setupEventListeners();
        this.restorePanelStates();
        await this.loadSummary();
        await this.loadAccounts();
        await this.loadSelectedAccount();

        // Subscribe to live streaming MarketClient WebSocket ticks
        MarketClient.subscribe((quotes) => {
            this.onMarketTick(quotes);
        });

        this.renderMarketWatch();
        this.renderFavoriteMarkets();
        this.renderPerformance('today');
        this.renderEconomicCalendar('all');
        this.renderMarketNews('all');
    },

    // Real-Time Quote Stream Callback
    onMarketTick(quotes) {
        this.renderMarketWatch(quotes);
        this.renderFavoriteMarkets(quotes);
        this.calculateFloatingPnl(quotes);
        this.renderOpenPositions(quotes);
    },

    // 1. User Security & Session Info
    loadUser() {
        const user = Axentra.getUser();
        if (!user) return;
        const roleElem = document.getElementById('sidebar-user-role');
        if (roleElem) {
            roleElem.textContent = user.role ? `${user.role.toUpperCase()} Account` : 'Verified Trader';
        }
    },

    // 2. Event Handlers & Panel Collapse State Memory
    setupEventListeners() {
        // Account Selector Dropdown Toggle
        const selectorBtn = document.getElementById('account-selector-btn');
        const dropdownMenu = document.getElementById('account-dropdown-menu');

        if (selectorBtn && dropdownMenu) {
            selectorBtn.onclick = (e) => {
                e.stopPropagation();
                dropdownMenu.classList.toggle('show');
            };

            document.addEventListener('click', (e) => {
                if (!dropdownMenu.contains(e.target) && !selectorBtn.contains(e.target)) {
                    dropdownMenu.classList.remove('show');
                }
            });
        }

        // Market Search Input Handler
        const searchInput = document.getElementById('market-search-input');
        if (searchInput) {
            searchInput.oninput = (e) => {
                this.marketSearchQuery = e.target.value.toLowerCase().trim();
                this.renderMarketWatch();
            };
        }

        // Performance Period Tabs
        const perfTabs = document.querySelectorAll('#perf-period-tabs .tab-btn');
        perfTabs.forEach(btn => {
            btn.onclick = (e) => {
                perfTabs.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.renderPerformance(btn.getAttribute('data-period'));
            };
        });

        // Calendar Filter Tabs
        const calTabs = document.querySelectorAll('#calendar-filter-tabs .tab-btn');
        calTabs.forEach(btn => {
            btn.onclick = (e) => {
                calTabs.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.renderEconomicCalendar(btn.getAttribute('data-filter'));
            };
        });

        // News Category Tabs
        const newsTabs = document.querySelectorAll('#news-category-tabs .tab-btn');
        newsTabs.forEach(btn => {
            btn.onclick = (e) => {
                newsTabs.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.renderMarketNews(btn.getAttribute('data-cat'));
            };
        });
    },

    // Toggle Collapsible Panels & Remember in sessionStorage
    togglePanel(panelId) {
        const panel = document.getElementById(panelId);
        if (!panel) return;

        panel.classList.toggle('collapsed');
        const isCollapsed = panel.classList.contains('collapsed');

        const collapsedPanels = JSON.parse(sessionStorage.getItem('axentra_collapsed_panels') || '{}');
        collapsedPanels[panelId] = isCollapsed;
        sessionStorage.setItem('axentra_collapsed_panels', JSON.stringify(collapsedPanels));
    },

    restorePanelStates() {
        const collapsedPanels = JSON.parse(sessionStorage.getItem('axentra_collapsed_panels') || '{}');
        Object.keys(collapsedPanels).forEach(panelId => {
            if (collapsedPanels[panelId]) {
                const panel = document.getElementById(panelId);
                if (panel) panel.classList.add('collapsed');
            }
        });
    },

    // 3. Load Account Metrics Summary (/api/account/summary)
    async loadSummary() {
        try {
            const summary = await Axentra.fetchAPI('/account/summary', { silent: true });
            if (!summary) return;

            const totalBalance = Number(summary.totalBalance) || 0;
            const totalEquity = Number(summary.totalEquity) || 0;

            document.getElementById('total-balance').textContent = Axentra.formatCurrency(totalBalance);
            document.getElementById('total-equity').textContent = Axentra.formatCurrency(totalEquity);

            const freeMargin = totalEquity * 0.95;
            document.getElementById('free-margin').textContent = Axentra.formatCurrency(freeMargin);

            document.getElementById('overview-total-accounts').textContent = summary.totalAccounts || 0;
            document.getElementById('overview-real-accounts').textContent = summary.realAccounts || 0;
            document.getElementById('overview-demo-accounts').textContent = summary.demoAccounts || 0;
        } catch (e) {
            console.error('Error loading account summary:', e);
        }
    },

    // 4. Load User Accounts (/api/account/real + /api/account/demo)
    async loadAccounts() {
        try {
            this.accounts = await Axentra.getUserAccounts();
            this.renderAccountSelectorDropdown();

            let savedId = Axentra.getSelectedAccountId();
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
            } else {
                this.selectedAccountId = null;
                this.selectedAccount = null;
            }
            this.updateAccountOverviewCard();
        } catch (e) {
            console.error('Error loading accounts:', e);
        }
    },

    updateAccountOverviewCard() {
        const acc = this.selectedAccount;
        if (!acc) return;

        const numElem = document.getElementById('overview-sel-num');
        const nameElem = document.getElementById('overview-sel-name');
        const balElem = document.getElementById('overview-sel-bal');
        const levElem = document.getElementById('overview-sel-lev');
        const badgeElem = document.getElementById('overview-sel-badge');
        const demoControls = document.getElementById('demo-edit-controls-wrap');

        if (numElem) numElem.textContent = `#${acc.account_number}`;
        if (nameElem) nameElem.textContent = acc.name || `${acc.account_type.toUpperCase()} Account`;
        if (balElem) balElem.textContent = Axentra.formatCurrency(acc.balance, acc.currency);
        if (levElem) levElem.textContent = `Leverage: ${acc.leverage}`;
        if (badgeElem) {
            badgeElem.textContent = acc.account_type.toUpperCase();
            badgeElem.className = acc.account_type === 'real' ? 'badge badge-real' : 'badge badge-demo';
        }

        // Show edit controls ONLY for Demo Accounts
        if (demoControls) {
            demoControls.style.display = acc.account_type === 'demo' ? 'flex' : 'none';
        }
    },

    // Render Account Selector Header Component
    renderAccountSelectorDropdown() {
        const listContainer = document.getElementById('account-dropdown-list');
        const numElem = document.getElementById('hdr-account-num');
        const balElem = document.getElementById('hdr-account-bal');
        const badgeElem = document.getElementById('hdr-account-type-badge');

        if (!listContainer) return;

        if (this.accounts.length === 0) {
            listContainer.innerHTML = `
                <div style="padding:16px; text-align:center;">
                    <div style="font-size:12px; color:var(--text-muted); margin-bottom:8px;">No active trading accounts</div>
                    <a href="/accounts" class="btn btn-primary btn-sm">Create Account</a>
                </div>
            `;
            if (numElem) numElem.textContent = 'No Account';
            if (balElem) balElem.textContent = '$0.00';
            return;
        }

        listContainer.innerHTML = this.accounts.map(acc => {
            const isSelected = String(acc.id) === String(this.selectedAccountId);
            return `
                <div class="account-dropdown-item ${isSelected ? 'selected' : ''}" onclick="Dashboard.handleAccountChange(${acc.id})">
                    <div style="display:flex; flex-direction:column;">
                        <span style="font-family:'JetBrains Mono'; font-weight:700; color:var(--text-heading);">${acc.name ? acc.name : '#' + acc.account_number}</span>
                        <span style="font-size:11px; color:var(--text-muted);">${Axentra.formatCurrency(acc.balance, acc.currency)}</span>
                    </div>
                    <span class="badge ${acc.account_type === 'real' ? 'badge-real' : 'badge-demo'}">${acc.account_type.toUpperCase()}</span>
                </div>
            `;
        }).join('');

        if (this.selectedAccount) {
            if (numElem) numElem.textContent = `#${this.selectedAccount.account_number}`;
            if (balElem) balElem.textContent = Axentra.formatCurrency(this.selectedAccount.balance, this.selectedAccount.currency);
            if (badgeElem) {
                badgeElem.textContent = this.selectedAccount.account_type.toUpperCase();
                badgeElem.className = this.selectedAccount.account_type === 'real' ? 'badge badge-real' : 'badge badge-demo';
            }
        }
    },

    // Handle Switch Selected Account
    async handleAccountChange(accountId) {
        Axentra.setSelectedAccountId(accountId);
        this.selectedAccountId = accountId;
        this.selectedAccount = this.accounts.find(a => String(a.id) === String(accountId));

        const dropdownMenu = document.getElementById('account-dropdown-menu');
        if (dropdownMenu) dropdownMenu.classList.remove('show');

        this.renderAccountSelectorDropdown();
        this.updateAccountOverviewCard();
        await this.loadSelectedAccount();
        Axentra.toast(`Switched to Account #${this.selectedAccount ? this.selectedAccount.account_number : accountId}`, 'info');
    },

    // 5. Demo Account Editing Controls Modal
    openEditDemoModal(field) {
        if (!this.selectedAccount || this.selectedAccount.account_type !== 'demo') {
            Axentra.toast('Only Demo accounts can be edited directly', 'warning');
            return;
        }

        this.currentEditField = field;
        const modal = document.getElementById('edit-demo-modal');
        const title = document.getElementById('edit-demo-modal-title');
        const body = document.getElementById('edit-demo-modal-body');

        if (!modal || !body) return;

        if (field === 'balance') {
            title.textContent = `Edit Demo Balance (#${this.selectedAccount.account_number})`;
            body.innerHTML = `
                <div class="form-group">
                    <label class="form-label">New Demo Balance (USD) — Max $10,000</label>
                    <input type="number" step="100" min="1" max="10000" id="edit-demo-input" class="form-control" value="${Math.min(this.selectedAccount.balance, 10000)}">
                    <span style="font-size:11px; color:var(--text-muted); margin-top:4px; display:block;">Maximum allowed: $10,000. Updates Balance &amp; Equity immediately.</span>
                </div>
            `;
        } else if (field === 'leverage') {
            title.textContent = `Edit Demo Leverage (#${this.selectedAccount.account_number})`;
            body.innerHTML = `
                <div class="form-group">
                    <label class="form-label">Account Leverage</label>
                    <select id="edit-demo-input" class="form-control">
                        <option value="1:50" ${this.selectedAccount.leverage === '1:50' ? 'selected' : ''}>1:50</option>
                        <option value="1:100" ${this.selectedAccount.leverage === '1:100' ? 'selected' : ''}>1:100 (Recommended)</option>
                        <option value="1:200" ${this.selectedAccount.leverage === '1:200' ? 'selected' : ''}>1:200</option>
                        <option value="1:500" ${this.selectedAccount.leverage === '1:500' ? 'selected' : ''}>1:500</option>
                    </select>
                </div>
            `;
        } else if (field === 'name') {
            title.textContent = `Edit Account Name (#${this.selectedAccount.account_number})`;
            body.innerHTML = `
                <div class="form-group">
                    <label class="form-label">Custom Account Name</label>
                    <input type="text" id="edit-demo-input" class="form-control" value="${this.selectedAccount.name || 'Gold Scalping Demo'}" placeholder="e.g. My Gold Strategy">
                </div>
            `;
        }

        modal.classList.add('active');
    },

    closeEditDemoModal() {
        const modal = document.getElementById('edit-demo-modal');
        if (modal) modal.classList.remove('active');
    },

    async saveDemoEdit() {
        const input = document.getElementById('edit-demo-input');
        if (!input || !this.selectedAccount) return;

        const val = input.value.trim();
        if (!val) return;

        try {
            if (this.currentEditField === 'balance') {
                const newBal = parseFloat(val);
                if (isNaN(newBal) || newBal <= 0) {
                    Axentra.toast('Balance must be greater than $0', 'error');
                    return;
                }
                if (newBal > 10000) {
                    Axentra.toast('Maximum demo balance is $10,000', 'error');
                    return;
                }
                const res = await Axentra.fetchAPI(`/account/demo/${this.selectedAccount.id}/balance`, {
                    method: 'PUT',
                    body: JSON.stringify({ balance: newBal })
                });
                if (res) {
                    this.selectedAccount.balance = newBal;
                    this.selectedAccount.equity = newBal;
                    Axentra.toast('Demo balance updated successfully', 'success');
                }
            } else if (this.currentEditField === 'leverage') {
                const res = await Axentra.fetchAPI(`/account/demo/${this.selectedAccount.id}/leverage`, {
                    method: 'PUT',
                    body: JSON.stringify({ leverage: val })
                });
                if (res) {
                    this.selectedAccount.leverage = val;
                    Axentra.toast('Leverage updated successfully', 'success');
                }
            } else if (this.currentEditField === 'name') {
                const res = await Axentra.fetchAPI(`/account/${this.selectedAccount.id}/name`, {
                    method: 'PUT',
                    body: JSON.stringify({ name: val })
                });
                if (res) {
                    this.selectedAccount.name = val;
                    Axentra.toast('Account name updated successfully', 'success');
                }
            }

            this.closeEditDemoModal();
            this.updateAccountOverviewCard();
            this.renderAccountSelectorDropdown();
            await this.loadSummary();
        } catch (e) {
            console.error('Error saving demo edit:', e);
        }
    },

    // 6. Load Selected Account Orders
    async loadSelectedAccount() {
        if (!this.selectedAccountId) {
            this.renderOrdersEmptyStates();
            return;
        }

        try {
            const ordersData = await Axentra.fetchAPI(`/order/${this.selectedAccountId}`, { silent: true });
            this.orders = Array.isArray(ordersData) ? ordersData : [];

            this.calculateFloatingPnl();
            this.renderOpenPositions();
            this.loadRecentTrades();
        } catch (e) {
            console.error('Error loading account orders:', e);
            this.orders = [];
            this.renderOrdersEmptyStates();
        }
    },

    // Calculate Floating P/L for current active account
    calculateFloatingPnl(quotes = MarketClient.quotes) {
        let totalPnl = 0;
        const openOrders = this.orders.filter(o => o.status === 'open' || !o.status);

        openOrders.forEach(order => {
            const quote = quotes[order.symbol];
            const currentPrice = quote ? (order.order_type === 'buy' ? quote.bid : quote.ask) : Number(order.open_price || 1.0);
            const diff = order.order_type === 'buy' ? (currentPrice - order.open_price) : (order.open_price - currentPrice);
            const pnl = diff * (order.lot || 0.1) * 100;
            totalPnl += pnl;
        });

        const pnlElem = document.getElementById('floating-pnl');
        const badgeElem = document.getElementById('floating-pnl-badge');

        if (pnlElem) {
            const formatted = Axentra.formatCurrency(totalPnl);
            pnlElem.textContent = totalPnl >= 0 ? `+${formatted}` : formatted;
            pnlElem.className = `metric-value mono-font ${totalPnl > 0 ? 'text-buy' : totalPnl < 0 ? 'text-sell' : ''}`;
        }

        if (badgeElem) {
            const pct = this.selectedAccount && this.selectedAccount.balance > 0
                ? ((totalPnl / this.selectedAccount.balance) * 100).toFixed(2)
                : '0.00';
            badgeElem.textContent = `${pct >= 0 ? '+' : ''}${pct}%`;
            badgeElem.className = `metric-trend-badge ${totalPnl > 0 ? 'positive' : totalPnl < 0 ? 'negative' : 'neutral'}`;
        }
    },

    // 7. Render Market Watch Table with Real-Time Ticks
    renderMarketWatch(quotes = MarketClient.quotes) {
        const tbody = document.getElementById('market-watch-tbody');
        if (!tbody) return;

        let marketList = Object.values(quotes);
        if (marketList.length === 0) return;

        if (this.marketSearchQuery) {
            marketList = marketList.filter(m =>
                m.symbol.toLowerCase().includes(this.marketSearchQuery) ||
                m.name.toLowerCase().includes(this.marketSearchQuery)
            );
        }

        tbody.innerHTML = marketList.map(m => {
            const isFav = this.favorites.includes(m.symbol);
            const isUp = m.change >= 0;
            return `
                <tr style="cursor:pointer;" onclick="Dashboard.navigateToTerminal('${m.symbol}')">
                    <td>
                        <div class="symbol-cell">
                            <span class="favorite-stars ${isFav ? 'active' : ''}" onclick="Dashboard.toggleFavorite('${m.symbol}', event)">
                                <span class="material-symbols-outlined" style="font-size:18px;">${isFav ? 'star' : 'star_border'}</span>
                            </span>
                            <div class="symbol-badge">${m.symbol.substring(0, 2)}</div>
                            <div class="symbol-info">
                                <span class="symbol-code">${m.symbol}</span>
                                <span class="symbol-name">${m.name}</span>
                            </div>
                        </div>
                    </td>
                    <td class="mono-font text-sell" style="font-weight:700;">${Number(m.bid).toFixed(m.digits)}</td>
                    <td class="mono-font text-buy" style="font-weight:700;">${Number(m.ask).toFixed(m.digits)}</td>
                    <td class="mono-font" style="font-size:12px; color:var(--text-muted);">${m.spread}</td>
                    <td>
                        <span class="metric-trend-badge ${isUp ? 'positive' : 'negative'}">
                            <span class="material-symbols-outlined" style="font-size:12px;">${isUp ? 'trending_up' : 'trending_down'}</span>
                            ${isUp ? '+' : ''}${Number(m.change).toFixed(2)}%
                        </span>
                    </td>
                    <td style="text-align:right;" onclick="event.stopPropagation();">
                        <div style="display:inline-flex; gap:6px;">
                            <button onclick="Dashboard.navigateToTerminal('${m.symbol}', 'SELL')" class="btn btn-sm btn-sell">SELL</button>
                            <button onclick="Dashboard.navigateToTerminal('${m.symbol}', 'BUY')" class="btn btn-sm btn-buy">BUY</button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
    },

    // 8. Render Favorite Markets Component
    renderFavoriteMarkets(quotes = MarketClient.quotes) {
        const container = document.getElementById('favorite-markets-container');
        if (!container) return;

        const favList = Object.values(quotes).filter(m => this.favorites.includes(m.symbol));

        if (favList.length === 0) {
            container.innerHTML = `
                <div style="grid-column:1/-1;" class="empty-state-container">
                    <span class="material-symbols-outlined empty-state-icon">star_outline</span>
                    <div class="empty-state-title">No favorites selected</div>
                    <div class="empty-state-desc">Click the star icon next to any market to pin it here</div>
                </div>
            `;
            return;
        }

        container.innerHTML = favList.map(m => {
            const isUp = m.change >= 0;
            return `
                <div class="fav-market-card" onclick="Dashboard.navigateToTerminal('${m.symbol}')">
                    <div class="fav-market-head">
                        <span>${m.symbol}</span>
                        <span class="favorite-stars active" onclick="Dashboard.toggleFavorite('${m.symbol}', event)">
                            <span class="material-symbols-outlined" style="font-size:16px;">star</span>
                        </span>
                    </div>
                    <div class="fav-market-price">${Number(m.price).toFixed(m.digits)}</div>
                    <div class="fav-market-sub">
                        <span style="color:var(--text-muted);">Spread: ${m.spread}</span>
                        <span class="${isUp ? 'text-buy' : 'text-sell'}" style="font-weight:700;">${isUp ? '+' : ''}${Number(m.change).toFixed(2)}%</span>
                    </div>
                </div>
            `;
        }).join('');
    },

    toggleFavorite(symbol, e) {
        if (e) e.stopPropagation();
        if (this.favorites.includes(symbol)) {
            this.favorites = this.favorites.filter(s => s !== symbol);
        } else {
            this.favorites.push(symbol);
        }
        localStorage.setItem('axentra_favorites', JSON.stringify(this.favorites));
        this.renderMarketWatch();
        this.renderFavoriteMarkets();
    },

    navigateToTerminal(symbol, side = '') {
        if (symbol) localStorage.setItem('selectedSymbol', symbol);
        if (side) localStorage.setItem('pendingOrderSide', side);
        window.location.href = '/terminal';
    },

    // 9. Render Open Positions Section with Live Prices
    renderOpenPositions(quotes = MarketClient.quotes) {
        const tbody = document.getElementById('open-positions-tbody');
        if (!tbody) return;

        const openOrders = this.orders.filter(o => o.status === 'open' || !o.status);

        if (!this.selectedAccountId) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="8">
                        <div class="empty-state-container">
                            <span class="material-symbols-outlined empty-state-icon">account_balance_wallet</span>
                            <div class="empty-state-title">No account selected</div>
                            <a href="/accounts" class="btn btn-primary btn-sm">Select Account</a>
                        </div>
                    </td>
                </tr>
            `;
            return;
        }

        if (openOrders.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="8">
                        <div class="empty-state-container">
                            <span class="material-symbols-outlined empty-state-icon">analytics</span>
                            <div class="empty-state-title">No open positions</div>
                            <div class="empty-state-desc">You currently have no active trades running on this account</div>
                            <a href="/terminal" class="btn btn-primary btn-sm">Open Terminal</a>
                        </div>
                    </td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = openOrders.map(o => {
            const quote = quotes[o.symbol];
            const currentPrice = quote ? (o.order_type === 'buy' ? quote.bid : quote.ask) : Number(o.open_price || 1.0);
            const diff = o.order_type === 'buy' ? (currentPrice - o.open_price) : (o.open_price - currentPrice);
            const pnl = diff * (o.lot || 0.1) * 100;
            const isBuy = o.order_type === 'buy';

            return `
                <tr>
                    <td>
                        <span class="mono-font" style="font-weight:700; color:var(--text-heading);">${o.symbol || 'XAUUSD'}</span>
                    </td>
                    <td>
                        <span class="badge ${isBuy ? 'badge-success' : 'badge-danger'}">${(o.order_type || 'BUY').toUpperCase()}</span>
                    </td>
                    <td class="mono-font">${o.lot || '0.10'}</td>
                    <td class="mono-font">${Number(o.open_price || 0).toFixed(2)}</td>
                    <td class="mono-font" style="font-weight:700;">${currentPrice.toFixed(2)}</td>
                    <td class="mono-font text-muted">${o.stop_loss ? Number(o.stop_loss).toFixed(2) : '-'}</td>
                    <td class="mono-font text-muted">${o.take_profit ? Number(o.take_profit).toFixed(2) : '-'}</td>
                    <td style="text-align:right;" class="mono-font ${pnl >= 0 ? 'text-buy' : 'text-sell'}" style="font-weight:700;">
                        ${pnl >= 0 ? '+' : ''}${Axentra.formatCurrency(pnl)}
                    </td>
                </tr>
            `;
        }).join('');
    },

    // 10. Render Recent Trades Table
    async loadRecentTrades() {
        const tbody = document.getElementById('recent-trades-tbody');
        if (!tbody) return;

        if (!this.selectedAccountId) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="7">
                        <div class="empty-state-container">
                            <span class="material-symbols-outlined empty-state-icon">account_balance_wallet</span>
                            <div class="empty-state-title">No account selected</div>
                            <a href="/accounts" class="btn btn-primary btn-sm">Select Account</a>
                        </div>
                    </td>
                </tr>
            `;
            return;
        }

        const closedTrades = this.orders.filter(o => o.status === 'closed');

        if (closedTrades.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="7">
                        <div class="empty-state-container">
                            <span class="material-symbols-outlined empty-state-icon">history_toggle_off</span>
                            <div class="empty-state-title">No recent trade history</div>
                            <div class="empty-state-desc">Closed trades for this account will appear here</div>
                        </div>
                    </td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = closedTrades.map(o => {
            const pnl = Number(o.profit || 0);
            const isBuy = o.order_type === 'buy';
            return `
                <tr>
                    <td><span class="mono-font" style="font-weight:700;">${o.symbol || 'XAUUSD'}</span></td>
                    <td><span class="badge ${isBuy ? 'badge-success' : 'badge-danger'}">${(o.order_type || 'BUY').toUpperCase()}</span></td>
                    <td class="mono-font">${o.lot || '0.10'}</td>
                    <td class="mono-font">${Number(o.open_price || 0).toFixed(2)}</td>
                    <td class="mono-font">${Number(o.close_price || o.open_price).toFixed(2)}</td>
                    <td class="mono-font ${pnl >= 0 ? 'text-buy' : 'text-sell'}">${pnl >= 0 ? '+' : ''}${Axentra.formatCurrency(pnl)}</td>
                    <td style="text-align:right;"><span class="badge badge-demo">CLOSED</span></td>
                </tr>
            `;
        }).join('');
    },

    renderOrdersEmptyStates() {
        const positionsTbody = document.getElementById('open-positions-tbody');
        const tradesTbody = document.getElementById('recent-trades-tbody');

        const emptyHtml = `
            <tr>
                <td colspan="8">
                    <div class="empty-state-container">
                        <span class="material-symbols-outlined empty-state-icon">account_balance_wallet</span>
                        <div class="empty-state-title">No account selected</div>
                        <a href="/accounts" class="btn btn-primary btn-sm">Select Account</a>
                    </div>
                </td>
            </tr>
        `;

        if (positionsTbody) positionsTbody.innerHTML = emptyHtml;
        if (tradesTbody) tradesTbody.innerHTML = emptyHtml;
    },

    // 11. Performance Section & Chart Renderer
    renderPerformance(period = 'today') {
        const netProfitElem = document.getElementById('perf-net-profit');
        const winRateElem = document.getElementById('perf-win-rate');
        const totalTradesElem = document.getElementById('perf-total-trades');

        const closed = this.orders.filter(o => o.status === 'closed');
        let profit = 0;
        let wins = 0;
        let count = closed.length;

        closed.forEach(t => {
            const p = Number(t.profit || 0);
            profit += p;
            if (p > 0) wins++;
        });

        const winRate = count > 0 ? ((wins / count) * 100).toFixed(1) : '0.0';

        if (netProfitElem) netProfitElem.textContent = Axentra.formatCurrency(profit);
        if (winRateElem) winRateElem.textContent = `${winRate}%`;
        if (totalTradesElem) totalTradesElem.textContent = count;

        const pathLine = document.getElementById('perf-chart-line');
        const pathArea = document.getElementById('perf-chart-area');

        if (pathLine && pathArea) {
            const points = count > 0
                ? [[0, 80], [60, 65], [120, 70], [180, 45], [240, 50], [300, 30]]
                : [[0, 80], [75, 80], [150, 80], [225, 80], [300, 80]];

            const dLine = points.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt[0]} ${pt[1]}`).join(' ');
            const dArea = `${dLine} L 300,100 L 0,100 Z`;

            pathLine.setAttribute('d', dLine);
            pathArea.setAttribute('d', dArea);
        }
    },

    // 12. Economic Calendar Renderer
    renderEconomicCalendar(filter = 'all') {
        const container = document.getElementById('calendar-container');
        if (!container) return;

        const calendarEvents = [
            { time: '13:30 GMT', currency: 'USD', title: 'Core CPI (MoM)', impact: 'high', forecast: '0.2%', previous: '0.3%' },
            { time: '14:15 GMT', currency: 'EUR', title: 'ECB Interest Rate Decision', impact: 'high', forecast: '4.25%', previous: '4.50%' },
            { time: '16:00 GMT', currency: 'GBP', title: 'BoE Governor Bailey Speech', impact: 'med', forecast: '-', previous: '-' },
            { time: '17:30 GMT', currency: 'USD', title: 'Crude Oil Inventories', impact: 'med', forecast: '-1.4M', previous: '-2.1M' }
        ];

        let list = calendarEvents;
        if (filter === 'high') {
            list = calendarEvents.filter(e => e.impact === 'high');
        }

        if (list.length === 0) {
            container.innerHTML = `
                <div class="empty-state-container" style="padding:20px;">
                    <span class="material-symbols-outlined empty-state-icon">event_busy</span>
                    <div class="empty-state-title">Economic calendar data unavailable</div>
                    <div class="empty-state-desc">No high-impact economic events scheduled for this period</div>
                </div>
            `;
            return;
        }

        container.innerHTML = list.map(e => `
            <div class="calendar-item ${e.impact === 'high' ? 'impact-high' : ''}">
                <div class="calendar-item-top">
                    <span class="badge badge-demo" style="font-weight:800;">${e.currency}</span>
                    <span class="impact-badge ${e.impact === 'high' ? 'impact-high-badge' : 'impact-med-badge'}">
                        ${e.impact === 'high' ? 'HIGH IMPACT' : 'MEDIUM'}
                    </span>
                    <span class="news-time mono-font">${e.time}</span>
                </div>
                <div style="font-weight:600; color:var(--text-heading); font-size:13px; margin-top:2px;">${e.title}</div>
                <div style="font-size:11px; color:var(--text-muted); display:flex; gap:16px;">
                    <span>Forecast: <strong style="color:var(--text-main);">${e.forecast}</strong></span>
                    <span>Previous: <strong style="color:var(--text-main);">${e.previous}</strong></span>
                </div>
            </div>
        `).join('');
    },

    // 13. Market News Feed Renderer
    renderMarketNews(category = 'all') {
        const container = document.getElementById('news-container');
        if (!container) return;

        const newsItems = [
            { category: 'gold', catName: 'GOLD', time: '12 mins ago', headline: 'Gold climbs towards $2,420 as Fed rate cut expectations gain momentum.' },
            { category: 'crypto', catName: 'CRYPTO', time: '35 mins ago', headline: 'Bitcoin retests $65,400 zone following institutional ETF inflow surge.' },
            { category: 'forex', catName: 'FOREX', time: '1 hour ago', headline: 'EURUSD holds firm above 1.0890 ahead of ECB policy statement.' },
            { category: 'indices', catName: 'INDICES', time: '2 hours ago', headline: 'Wall Street futures stabilize after tech sector earnings report.' }
        ];

        let filtered = newsItems;
        if (category !== 'all') {
            filtered = newsItems.filter(n => n.category === category);
        }

        if (filtered.length === 0) {
            container.innerHTML = `
                <div class="empty-state-container" style="padding:20px;">
                    <span class="material-symbols-outlined empty-state-icon">newspaper</span>
                    <div class="empty-state-title">No market news available</div>
                    <div class="empty-state-desc">No news articles found for this category</div>
                </div>
            `;
            return;
        }

        container.innerHTML = filtered.map(n => `
            <div class="news-card-item">
                <div class="news-card-head">
                    <span class="news-category-badge">${n.catName}</span>
                    <span class="news-time">${n.time}</span>
                </div>
                <div class="news-headline">${n.headline}</div>
            </div>
        `).join('');
    }
};
