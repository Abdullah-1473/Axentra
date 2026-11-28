/**
 * AXENTRA - Analytics Engine
 * Pulls real metrics from /api/analytics — no hardcoded/fake data.
 */

document.addEventListener('DOMContentLoaded', () => {
    Axentra.initLayout('analytics');
    AnalyticsPage.init();
});

const AnalyticsPage = {

    currentData: null,

    async init() {
        await this.populateAccountSelector();
        await this.load('combined');

        document.getElementById('an-account-selector')?.addEventListener('change', (e) => {
            this.load(e.target.value);
        });
    },

    // Fetch all demo accounts and populate the selector
    async populateAccountSelector() {
        try {
            const accounts = await Axentra.fetchAPI('/account/demo', { silent: true });
            const sel = document.getElementById('an-account-selector');
            if (!sel || !Array.isArray(accounts)) return;
            accounts.forEach(acct => {
                const opt = document.createElement('option');
                opt.value = acct.id;
                opt.textContent = `${acct.name || 'Account'} (#${acct.id})`;
                sel.appendChild(opt);
            });
        } catch (e) { /* silent */ }
    },

    async load(accountId) {
        const loading = document.getElementById('an-loading');
        if (loading) loading.style.display = 'inline';

        try {
            const data = await Axentra.fetchAPI(
                `/analytics?accountId=${encodeURIComponent(accountId)}`,
                { silent: true }
            );
            if (!data) return;
            this.currentData = data;
            this.render(data);
        } catch (e) {
            console.error('[analytics] load error:', e);
        } finally {
            if (loading) loading.style.display = 'none';
        }
    },

    // Format currency with sign
    fmt(val, showSign = false) {
        const n = Number(val) || 0;
        const formatted = Axentra.formatCurrency(Math.abs(n));
        if (showSign) return (n >= 0 ? '+' : '-') + formatted;
        return (n < 0 ? '-' : '') + formatted;
    },

    setEl(id, val) {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    },

    setColor(id, positive) {
        const el = document.getElementById(id);
        if (!el) return;
        el.style.color = positive
            ? 'var(--color-buy)'
            : positive === false
                ? 'var(--color-sell)'
                : '';
    },

    render(d) {
        // Row 1
        this.setEl('an-total-trades', d.totalTrades);
        this.setEl('an-win-rate', d.totalTrades > 0 ? d.winRate + '%' : '—');
        this.setEl('an-net-profit', this.fmt(d.netPnl, true));
        this.setColor('an-net-profit', d.netPnl >= 0 ? true : false);
        this.setEl('an-profit-factor', d.totalTrades > 0
            ? (d.profitFactor >= 9999 ? '∞' : d.profitFactor.toFixed(2))
            : '—');
        this.setColor('an-profit-factor', d.profitFactor >= 1 ? true : false);

        // Row 2
        this.setEl('an-winning-trades', d.winningTrades);
        this.setEl('an-losing-trades', d.losingTrades);
        this.setEl('an-gross-profit', '+' + Axentra.formatCurrency(d.grossProfit));
        this.setEl('an-gross-loss',   '-' + Axentra.formatCurrency(d.grossLoss));
        this.setEl('an-avg-win',  d.winningTrades > 0 ? '+' + Axentra.formatCurrency(d.avgWin)  : '—');
        this.setEl('an-avg-loss', d.losingTrades  > 0 ? '-' + Axentra.formatCurrency(d.avgLoss) : '—');
        this.setEl('an-max-drawdown', d.maxDrawdown > 0 ? '-' + Axentra.formatCurrency(d.maxDrawdown) : '$0.00');
        this.setEl('an-best-trade',  d.totalTrades > 0 ? this.fmt(d.bestTrade, true)  : '—');
        this.setEl('an-worst-trade', d.totalTrades > 0 ? this.fmt(d.worstTrade, true) : '—');
        this.setColor('an-best-trade',  d.bestTrade  >= 0 ? true : false);
        this.setColor('an-worst-trade', d.worstTrade >= 0 ? true : false);

        // Curve label
        this.setEl('an-curve-label', d.accountName || '');

        // Equity curve
        this.renderEquityCurve(d.equityCurve || []);

        // Symbol breakdown
        this.renderSymbolBreakdown(d.bySymbol || {});
    },

    renderEquityCurve(curve) {
        const canvas = document.getElementById('equity-chart-canvas');
        const noMsg  = document.getElementById('an-no-trades-msg');
        if (!canvas) return;

        if (!curve || curve.length === 0) {
            canvas.style.display = 'none';
            if (noMsg) noMsg.style.display = 'block';
            return;
        }
        canvas.style.display = 'block';
        if (noMsg) noMsg.style.display = 'none';

        const ctx  = canvas.getContext('2d');
        const rect = canvas.getBoundingClientRect();
        // Use offsetWidth/Height for reliability before layout settles
        canvas.width  = canvas.offsetWidth  || rect.width  || 800;
        canvas.height = canvas.offsetHeight || rect.height || 200;

        const W = canvas.width, H = canvas.height;
        const pad = { top: 20, right: 20, bottom: 30, left: 60 };
        const cW = W - pad.left - pad.right;
        const cH = H - pad.top  - pad.bottom;

        const vals   = curve.map(p => p.cumPnl);
        const minVal = Math.min(0, ...vals);
        const maxVal = Math.max(0, ...vals);
        const range  = maxVal - minVal || 1;

        const toX = (i) => pad.left + (i / Math.max(vals.length - 1, 1)) * cW;
        const toY = (v) => pad.top  + cH - ((v - minVal) / range) * cH;

        ctx.clearRect(0, 0, W, H);

        // Grid
        const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
        const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
        const textColor = isDark ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.4)';
        ctx.strokeStyle = gridColor;
        ctx.lineWidth = 1;
        for (let i = 0; i <= 4; i++) {
            const y = pad.top + (cH / 4) * i;
            ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(W - pad.right, y); ctx.stroke();
            const labelVal = maxVal - (range / 4) * i;
            ctx.fillStyle = textColor;
            ctx.font = '10px monospace';
            ctx.textAlign = 'right';
            ctx.fillText((labelVal >= 0 ? '+' : '') + labelVal.toFixed(0), pad.left - 4, y + 3);
        }

        // Zero line (if visible)
        if (minVal < 0 && maxVal > 0) {
            ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.15)';
            ctx.setLineDash([4, 4]);
            const y0 = toY(0);
            ctx.beginPath(); ctx.moveTo(pad.left, y0); ctx.lineTo(W - pad.right, y0); ctx.stroke();
            ctx.setLineDash([]);
        }

        // Fill below curve
        const finalY  = toY(vals[vals.length - 1]);
        const zeroY   = toY(0);
        const lineColor = vals[vals.length - 1] >= 0 ? '#16c784' : '#ea3943';

        ctx.beginPath();
        vals.forEach((v, i) => {
            const x = toX(i), y = toY(v);
            i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        });
        ctx.lineTo(toX(vals.length - 1), zeroY);
        ctx.lineTo(toX(0), zeroY);
        ctx.closePath();
        ctx.fillStyle = vals[vals.length - 1] >= 0
            ? 'rgba(22,199,132,0.12)'
            : 'rgba(234,57,67,0.12)';
        ctx.fill();

        // Main line
        ctx.beginPath();
        vals.forEach((v, i) => {
            const x = toX(i), y = toY(v);
            i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        });
        ctx.strokeStyle = lineColor;
        ctx.lineWidth = 2.5;
        ctx.lineJoin = 'round';
        ctx.stroke();

        // Endpoint dot
        ctx.beginPath();
        ctx.arc(toX(vals.length - 1), toY(vals[vals.length - 1]), 4, 0, Math.PI * 2);
        ctx.fillStyle = lineColor;
        ctx.fill();
    },

    renderSymbolBreakdown(bySymbol) {
        const tbody = document.getElementById('an-symbol-breakdown');
        if (!tbody) return;

        const symbols = Object.keys(bySymbol).sort((a, b) =>
            Math.abs(bySymbol[b].totalPnl) - Math.abs(bySymbol[a].totalPnl)
        );

        if (symbols.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:var(--text-muted); padding:20px;">No trade data</td></tr>';
            return;
        }

        tbody.innerHTML = symbols.map(sym => {
            const s   = bySymbol[sym];
            const wr  = s.trades > 0 ? ((s.wins / s.trades) * 100).toFixed(1) : '0.0';
            const pnl = Number(s.totalPnl);
            const pnlClass = pnl >= 0 ? 'text-buy' : 'text-sell';
            const pnlStr = (pnl >= 0 ? '+' : '') + Axentra.formatCurrency(pnl);
            return `<tr>
                <td><strong>${sym}</strong></td>
                <td>${s.trades}</td>
                <td class="text-buy">${s.wins}</td>
                <td class="text-sell">${s.losses}</td>
                <td>${wr}%</td>
                <td class="${pnlClass} mono-font font-bold">${pnlStr}</td>
            </tr>`;
        }).join('');
    },
};