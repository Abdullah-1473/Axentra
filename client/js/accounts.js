/**
 * AXENTRA - Module 2: Account Management Logic
 * Demo account creation with name/balance/leverage.
 * Edit name/balance/leverage for Demo accounts.
 * Real accounts show deposit option; Demo accounts do NOT.
 */

document.addEventListener('DOMContentLoaded', () => {
    Axentra.initLayout('accounts');
    AccountsPage.init();
});

const AccountsPage = {
    currentTab: 'demo',
    editingAccountId: null,
    editingField: null,

    async init() {
        this.bindEvents();
        this.updateModalForTab();
        await this.loadAccounts();
    },

    bindEvents() {
        const demoTabBtn = document.getElementById('tab-demo');
        const realTabBtn = document.getElementById('tab-real');

        if (demoTabBtn) {
            demoTabBtn.addEventListener('click', () => {
                this.currentTab = 'demo';
                demoTabBtn.classList.add('active');
                if (realTabBtn) realTabBtn.classList.remove('active');
                this.updateModalForTab();
                this.loadAccounts();
            });
        }

        if (realTabBtn) {
            realTabBtn.addEventListener('click', () => {
                this.currentTab = 'real';
                realTabBtn.classList.add('active');
                if (demoTabBtn) demoTabBtn.classList.remove('active');
                this.updateModalForTab();
                this.loadAccounts();
            });
        }
    },

    // Adjust modal for demo vs real
    updateModalForTab() {
        const balanceGroup = document.getElementById('modal-balance-group');
        const nameInput = document.getElementById('modal-account-name');
        if (balanceGroup) {
            balanceGroup.style.display = this.currentTab === 'demo' ? 'flex' : 'none';
        }
        if (nameInput) {
            nameInput.placeholder = this.currentTab === 'demo'
                ? 'e.g. Gold Scalping Account'
                : 'e.g. My Real Trading Account';
        }
    },

    async loadAccounts() {
        const grid = document.getElementById('accounts-cards-grid');
        if (!grid) return;

        grid.innerHTML = '<div style="color:var(--text-muted); padding:24px;">Loading accounts...</div>';

        try {
            const endpoint = this.currentTab === 'demo' ? '/account/demo' : '/account/real';
            const accounts = await Axentra.fetchAPI(endpoint) || [];

            if (accounts.length === 0) {
                grid.innerHTML = `
                    <div style="grid-column: 1/-1; text-align:center; padding:48px 24px; background:var(--bg-surface); border:1px dashed var(--border-color); border-radius:var(--radius-lg);">
                        <span class="material-symbols-outlined" style="font-size:48px; color:var(--text-muted);">no_accounts</span>
                        <h3 style="margin-top:12px;">No ${this.currentTab.toUpperCase()} Accounts Found</h3>
                        <p style="color:var(--text-muted); margin-bottom:20px; font-size:13px;">Create your first ${this.currentTab} account to start trading.</p>
                        <button onclick="AccountsPage.openCreateModal()" class="btn btn-primary">
                            + Open ${this.currentTab === 'demo' ? 'Demo' : 'Real'} Account
                        </button>
                    </div>
                `;
                return;
            }

            grid.innerHTML = accounts.map(acc => this.renderAccountCard(acc)).join('');

        } catch (e) {
            console.error('Failed to load accounts:', e);
            grid.innerHTML = '<div style="color:var(--color-sell);">Error loading accounts.</div>';
        }
    },

    renderAccountCard(acc) {
        const isDemo = acc.account_type === 'demo';
        const displayName = acc.name || `${acc.account_type.toUpperCase()} Account`;

        const demoActions = isDemo ? `
            <div style="display:flex; gap:8px; margin-top:12px; flex-wrap:wrap;">
                <button onclick="AccountsPage.openTerminal(${acc.id})" class="btn btn-primary" style="flex:1; min-width:100px;">
                    <span class="material-symbols-outlined" style="font-size:16px;">candlestick_chart</span>
                    Terminal
                </button>
                <button onclick="AccountsPage.openEdit(${acc.id}, 'name')" class="btn btn-secondary" title="Edit Account Name" style="min-width:40px;">
                    <span class="material-symbols-outlined" style="font-size:16px;">edit</span>
                </button>
                <button onclick="AccountsPage.openEdit(${acc.id}, 'balance')" class="btn btn-secondary" title="Edit Balance" style="min-width:40px;">
                    <span class="material-symbols-outlined" style="font-size:16px;">account_balance_wallet</span>
                </button>
                <button onclick="AccountsPage.openEdit(${acc.id}, 'leverage')" class="btn btn-secondary" title="Edit Leverage" style="min-width:40px;">
                    <span class="material-symbols-outlined" style="font-size:16px;">tune</span>
                </button>
            </div>
        ` : `
            <div style="display:flex; gap:10px; margin-top:12px;">
                <button onclick="AccountsPage.openTerminal(${acc.id})" class="btn btn-primary" style="flex:1;">
                    <span class="material-symbols-outlined" style="font-size:16px;">candlestick_chart</span>
                    Terminal
                </button>
                <a href="/funding" class="btn btn-secondary" title="Deposit / Manage Capital">
                    <span class="material-symbols-outlined" style="font-size:16px;">account_balance_wallet</span>
                    Deposit
                </a>
            </div>
        `;

        return `
            <div class="account-card">
                <div class="account-card-header">
                    <div>
                        <div class="account-number">${displayName}</div>
                        <div class="account-type-tag">#${acc.account_number} • ${acc.account_type.toUpperCase()} • MT5 Standard</div>
                    </div>
                    <span class="badge ${isDemo ? 'badge-demo' : 'badge-real'}">${acc.account_type.toUpperCase()}</span>
                </div>

                <div class="account-balance-box">
                    <div>
                        <div class="account-balance-label">Balance</div>
                        <div class="account-balance-val mono-font">${Axentra.formatCurrency(acc.balance, acc.currency)}</div>
                    </div>
                    <div>
                        <div class="account-balance-label" style="text-align:right;">Equity</div>
                        <div class="account-balance-val mono-font" style="color:var(--primary); font-size:16px;">${Axentra.formatCurrency(acc.equity, acc.currency)}</div>
                    </div>
                </div>

                <div class="account-details-list">
                    <div class="detail-row">
                        <span>Leverage</span>
                        <span>${acc.leverage || '1:100'}</span>
                    </div>
                    <div class="detail-row">
                        <span>Currency</span>
                        <span>${acc.currency || 'USD'}</span>
                    </div>
                    <div class="detail-row">
                        <span>Status</span>
                        <span style="color:var(--color-buy);">ACTIVE</span>
                    </div>
                    <div class="detail-row">
                        <span>Server</span>
                        <span>Axentra-Live</span>
                    </div>
                </div>

                ${demoActions}
            </div>
        `;
    },

    openTerminal(accountId) {
        Axentra.setSelectedAccountId(accountId);
        window.location.href = '/terminal';
    },

    openCreateModal() {
        const modal = document.getElementById('create-account-modal');
        if (modal) modal.classList.add('active');
        this.updateModalForTab();

        // Reset form
        const nameInput = document.getElementById('modal-account-name');
        const balanceInput = document.getElementById('modal-initial-balance');
        if (nameInput) nameInput.value = '';
        if (balanceInput) balanceInput.value = '';
    },

    closeCreateModal() {
        const modal = document.getElementById('create-account-modal');
        if (modal) modal.classList.remove('active');
    },

    async submitCreateAccount(event) {
        event.preventDefault();
        const type = this.currentTab === 'demo' ? 'demo' : 'real';
        const endpoint = type === 'demo' ? '/account/demo/create' : '/account/real/create';

        const name = (document.getElementById('modal-account-name')?.value || '').trim();
        const leverage = document.getElementById('modal-leverage')?.value || '1:100';

        if (!name) {
            Axentra.toast('Please enter an account name', 'warning');
            return;
        }

        const submitBtn = document.getElementById('create-account-submit-btn');
        if (submitBtn) submitBtn.disabled = true;

        try {
            const body = { name, leverage };

            if (type === 'demo') {
                const balance = parseFloat(document.getElementById('modal-initial-balance')?.value || 0);

                if (isNaN(balance) || balance <= 0) {
                    Axentra.toast('Please enter a valid initial balance greater than $0', 'error');
                    if (submitBtn) submitBtn.disabled = false;
                    return;
                }
                if (balance > 10000) {
                    Axentra.toast('Maximum demo balance is $10,000', 'error');
                    if (submitBtn) submitBtn.disabled = false;
                    return;
                }
                body.balance = balance;
            }

            const res = await Axentra.fetchAPI(endpoint, {
                method: 'POST',
                body: JSON.stringify(body)
            });

            if (res) {
                Axentra.toast(res.message || 'Account created successfully', 'success');
                this.closeCreateModal();
                await this.loadAccounts();
            }
        } catch (e) {
            console.error('Error creating account:', e);
        } finally {
            if (submitBtn) submitBtn.disabled = false;
        }
    },

    // Open edit modal for a specific field
    openEdit(accountId, field) {
        this.editingAccountId = accountId;
        this.editingField = field;

        const modal = document.getElementById('edit-demo-account-modal');
        const title = document.getElementById('edit-demo-modal-title');
        const body = document.getElementById('edit-demo-modal-body');
        if (!modal || !body) return;

        // Find the account from the currently loaded data
        const grid = document.getElementById('accounts-cards-grid');

        if (field === 'balance') {
            if (title) title.textContent = 'Edit Demo Balance';
            body.innerHTML = `
                <div class="form-group">
                    <label class="form-label">New Balance (USD)</label>
                    <input type="number" id="edit-field-input" class="form-control" placeholder="e.g. 5000" min="1" max="10000" step="1" autofocus>
                    <span style="font-size:11px; color:var(--text-muted); margin-top:4px; display:block;">Maximum: $10,000. This will update Balance & Equity.</span>
                </div>
            `;
        } else if (field === 'leverage') {
            if (title) title.textContent = 'Edit Demo Leverage';
            body.innerHTML = `
                <div class="form-group">
                    <label class="form-label">Leverage</label>
                    <select id="edit-field-input" class="form-control">
                        <option value="1:50">1:50</option>
                        <option value="1:100" selected>1:100</option>
                        <option value="1:200">1:200</option>
                        <option value="1:500">1:500</option>
                    </select>
                </div>
            `;
        } else if (field === 'name') {
            if (title) title.textContent = 'Rename Account';
            body.innerHTML = `
                <div class="form-group">
                    <label class="form-label">Account Name</label>
                    <input type="text" id="edit-field-input" class="form-control" placeholder="e.g. XAUUSD Scalping" maxlength="100" autofocus>
                    <span style="font-size:11px; color:var(--text-muted); margin-top:4px; display:block;">New name will appear everywhere this account is shown.</span>
                </div>
            `;
        }

        modal.classList.add('active');
        setTimeout(() => {
            const input = document.getElementById('edit-field-input');
            if (input && input.tagName === 'INPUT') input.focus();
        }, 100);
    },

    closeEditModal() {
        const modal = document.getElementById('edit-demo-account-modal');
        if (modal) modal.classList.remove('active');
        this.editingAccountId = null;
        this.editingField = null;
    },

    async saveEdit() {
        const input = document.getElementById('edit-field-input');
        if (!input || !this.editingAccountId || !this.editingField) return;

        const val = input.value.trim();
        if (!val) {
            Axentra.toast('Please enter a valid value', 'warning');
            return;
        }

        try {
            if (this.editingField === 'balance') {
                const newBal = parseFloat(val);
                if (isNaN(newBal) || newBal <= 0) {
                    Axentra.toast('Balance must be greater than $0', 'error');
                    return;
                }
                if (newBal > 10000) {
                    Axentra.toast('Maximum demo balance is $10,000', 'error');
                    return;
                }
                const res = await Axentra.fetchAPI(`/account/demo/${this.editingAccountId}/balance`, {
                    method: 'PUT',
                    body: JSON.stringify({ balance: newBal })
                });
                if (res) Axentra.toast('Balance updated successfully', 'success');

            } else if (this.editingField === 'leverage') {
                const res = await Axentra.fetchAPI(`/account/demo/${this.editingAccountId}/leverage`, {
                    method: 'PUT',
                    body: JSON.stringify({ leverage: val })
                });
                if (res) Axentra.toast('Leverage updated successfully', 'success');

            } else if (this.editingField === 'name') {
                const res = await Axentra.fetchAPI(`/account/${this.editingAccountId}/name`, {
                    method: 'PUT',
                    body: JSON.stringify({ name: val })
                });
                if (res) Axentra.toast('Account name updated successfully', 'success');
            }

            this.closeEditModal();
            await this.loadAccounts();

        } catch (e) {
            console.error('Error saving edit:', e);
        }
    }
};
