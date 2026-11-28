/**
 * AXENTRA - Module 5: Funding Logic
 */

document.addEventListener('DOMContentLoaded', () => {
    Axentra.initLayout('funding');
    FundingPage.init();
});

const FundingPage = {
    accounts: [],
    history: [],

    async init() {
        await this.loadAccounts();
        await this.loadHistory();
    },

    async loadAccounts() {
        try {
            const demo = await Axentra.fetchAPI('/account/demo') || [];
            const real = await Axentra.fetchAPI('/account/real') || [];
            this.accounts = [...real, ...demo];

            const depAccSelect = document.getElementById('deposit-account-select');
            const trfFromSelect = document.getElementById('trf-from-select');
            const trfToSelect = document.getElementById('trf-to-select');

            if (depAccSelect) {
                depAccSelect.innerHTML = this.accounts.map(a => `
                    <option value="${a.id}">#${a.account_number} (${a.account_type.toUpperCase()}) - ${Axentra.formatCurrency(a.balance)}</option>
                `).join('');
            }

            if (trfFromSelect && trfToSelect) {
                const options = this.accounts.map(a => `
                    <option value="${a.id}">#${a.account_number} (${a.account_type.toUpperCase()}) - ${Axentra.formatCurrency(a.balance)}</option>
                `).join('');
                trfFromSelect.innerHTML = options;
                trfToSelect.innerHTML = options;
            }
        } catch (e) {
            console.error('Failed to load accounts:', e);
        }
    },

    async loadHistory() {
        try {
            this.history = await Axentra.fetchAPI('/funding/history') || [];
            this.renderHistoryTable();
        } catch (e) {
            console.error('Failed to load transaction history:', e);
        }
    },

    renderHistoryTable() {
        const tbody = document.getElementById('funding-history-tbody');
        if (!tbody) return;

        if (this.history.length === 0) {
            tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:24px; color:var(--text-muted);">No funding transaction history found.</td></tr>`;
            return;
        }

        tbody.innerHTML = this.history.map(t => `
            <tr>
                <td class="mono-font">${t.reference_id}</td>
                <td><span class="badge ${t.type === 'deposit' ? 'badge-success' : 'badge-demo'}">${t.type.toUpperCase()}</span></td>
                <td class="mono-font">#${t.account_number}</td>
                <td class="mono-font" style="font-weight:700;">${Axentra.formatCurrency(t.amount)}</td>
                <td>${t.method || 'Credit Card'}</td>
                <td style="font-size:11px; color:var(--text-muted);">${new Date(t.created_at).toLocaleString()}</td>
            </tr>
        `).join('');
    },

    async submitDeposit(event) {
        event.preventDefault();
        const accountId = document.getElementById('deposit-account-select').value;
        const amount = parseFloat(document.getElementById('deposit-amount-input').value);
        const method = document.getElementById('deposit-method-select').value;

        try {
            const res = await Axentra.fetchAPI('/funding/deposit', {
                method: 'POST',
                body: JSON.stringify({ accountId, amount, method })
            });

            if (res) {
                Axentra.toast(res.message, 'success');
                await this.loadAccounts();
                await this.loadHistory();
            }
        } catch (e) {
            console.error(e);
        }
    },

    async submitTransfer(event) {
        event.preventDefault();
        const fromAccountId = document.getElementById('trf-from-select').value;
        const toAccountId = document.getElementById('trf-to-select').value;
        const amount = parseFloat(document.getElementById('trf-amount-input').value);

        try {
            const res = await Axentra.fetchAPI('/funding/transfer', {
                method: 'POST',
                body: JSON.stringify({ fromAccountId, toAccountId, amount })
            });

            if (res) {
                Axentra.toast(res.message, 'success');
                await this.loadAccounts();
                await this.loadHistory();
            }
        } catch (e) {
            console.error(e);
        }
    }
};
