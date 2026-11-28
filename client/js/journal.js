/**
 * AXENTRA - Module 4: Trading Journal Logic
 * Supports multiple screenshots per entry.
 */

document.addEventListener('DOMContentLoaded', () => {
    Axentra.initLayout('journal');
    JournalPage.init();
});

const JournalPage = {
    entries: [],

    // ── pending screenshots being built in the add-entry modal ──
    _pendingScreenshots: [],   // [{ image_url, caption, sort_order }]

    // ── lightbox state ──
    _lightboxShots: [],
    _lightboxIdx: 0,

    // ───────────────────────────────────────────────────────────────
    //  INIT
    // ───────────────────────────────────────────────────────────────
    async init() {
        await this.loadStats();
        await this.loadEntries();
        this._bindLightboxKeys();
    },

    // ───────────────────────────────────────────────────────────────
    //  STATS
    // ───────────────────────────────────────────────────────────────
    async loadStats() {
        try {
            const stats = await Axentra.fetchAPI('/journal/stats');
            if (stats) {
                document.getElementById('stat-total-trades').textContent = stats.totalTrades || 0;
                document.getElementById('stat-win-rate').textContent = (stats.winRate || 0) + '%';
                document.getElementById('stat-net-profit').textContent = Axentra.formatCurrency(stats.netProfit);
                document.getElementById('stat-avg-rr').textContent = '1:' + (stats.avgRiskReward || '1.0');
            }
        } catch (e) {
            console.error('Failed to load journal stats:', e);
        }
    },

    // ───────────────────────────────────────────────────────────────
    //  ENTRIES
    // ───────────────────────────────────────────────────────────────
    async loadEntries() {
        try {
            this.entries = await Axentra.fetchAPI('/journal') || [];
            this.renderTable();
        } catch (e) {
            console.error('Failed to load journal entries:', e);
        }
    },

    renderTable() {
        const tbody = document.getElementById('journal-tbody');
        if (!tbody) return;

        if (!this.entries.length) {
            tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:32px; color:var(--text-muted);">No journal entries logged yet. Click "+ Log New Trade" to analyse your psychology!</td></tr>`;
            return;
        }

        tbody.innerHTML = this.entries.map(e => {
            const shots = e.screenshots || [];
            const shotStrip = this._renderThumbStrip(shots, e.id);

            return `
            <tr class="journal-row-clickable" onclick="JournalPage.openViewModal(${e.id})">
                <td style="font-size:12px; color:var(--text-muted);">${new Date(e.trade_date || e.created_at).toLocaleDateString()}</td>
                <td><strong>${this._esc(e.symbol)}</strong></td>
                <td><span class="badge ${e.trade_type === 'BUY' ? 'badge-success' : 'badge-danger'}">${e.trade_type}</span></td>
                <td class="mono-font">${e.entry_price || '0'} → ${e.exit_price || 'Open'}</td>
                <td class="mono-font">1:${e.risk_reward || '1.0'}</td>
                <td class="mono-font ${e.pnl >= 0 ? 'text-buy' : 'text-sell'}" style="font-weight:700;">
                    ${e.pnl >= 0 ? '+' : ''}${Axentra.formatCurrency(e.pnl)}
                </td>
                <td>
                    <span class="emotion-badge emotion-${(e.emotion || 'disciplined').toLowerCase()}">${e.emotion || 'Disciplined'}</span>
                </td>
                <td>
                    <div style="font-size:12px; max-width:200px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${this._esc(e.psychology_notes || e.lessons || '-')}</div>
                    ${e.tags ? `<span class="tag-chip">${this._esc(e.tags)}</span>` : ''}
                    ${shotStrip}
                </td>
                <td style="text-align:right; white-space:nowrap;">
                    <button onclick="JournalPage.openViewModal(${e.id}); event.stopPropagation();" class="btn btn-sm btn-secondary" title="View Details" style="margin-right:4px;">
                        <span class="material-symbols-outlined" style="font-size:16px;">visibility</span>
                    </button>
                    <button onclick="JournalPage.deleteEntry(${e.id}); event.stopPropagation();" class="btn btn-sm btn-secondary" title="Delete Entry">
                        <span class="material-symbols-outlined" style="font-size:16px;">delete</span>
                    </button>
                </td>
            </tr>`;
        }).join('');
    },

    /** Render a compact thumbnail strip for a row. Shows up to 3 thumbs + overflow badge. */
    _renderThumbStrip(shots, entryId) {
        if (!shots.length) return '';

        const SHOW = 3;
        const shown = shots.slice(0, SHOW);
        const extra = shots.length - SHOW;
        const allJson = this._escapeJson(shots);

        let html = `<div class="screenshot-strip" onclick="event.stopPropagation();">`;
        shown.forEach((s, i) => {
            const captionAttr = s.caption ? ` title="${this._esc(s.caption)}"` : '';
            html += `<img src="${this._esc(s.image_url)}" class="screenshot-thumb" alt="screenshot"${captionAttr}
                        onerror="this.outerHTML='<span class=\\'screenshot-thumb-broken\\' onclick=\\'JournalPage._openLightboxFromStrip(${this._escapeJson(shots)}, ${i}); event.stopPropagation();\\'>🖼</span>'"
                        onclick="openImageModal('${this._esc(s.image_url)}'); JournalPage._openLightboxFromStrip(${allJson}, ${i}); event.stopPropagation();">`;
        });
        if (extra > 0) {
            html += `<span class="screenshot-more-badge" onclick="JournalPage._openLightboxFromStrip(${allJson}, ${SHOW}); event.stopPropagation();" title="View all ${shots.length} screenshots">+${extra}</span>`;
        }
        html += `</div>`;
        return html;
    },

    // ───────────────────────────────────────────────────────────────
    //  ADD ENTRY MODAL
    // ───────────────────────────────────────────────────────────────
    handleSymbolChange(event) {
        const customInput = document.getElementById('j-symbol-custom');
        if (!customInput) return;
        if (event.target.value === 'OTHER') {
            customInput.style.display = 'block';
            customInput.focus();
        } else {
            customInput.style.display = 'none';
            customInput.value = '';
        }
    },

    openAddModal() {
        this._pendingScreenshots = [];
        this._refreshScreenshotList();
        const modal = document.getElementById('add-journal-modal');
        if (modal) modal.classList.add('active');

        // Reset Pair Select & Custom Input
        const symbolSelect = document.getElementById('j-symbol-select');
        const symbolCustom = document.getElementById('j-symbol-custom');
        if (symbolSelect) symbolSelect.value = 'XAU/USD';
        if (symbolCustom) {
            symbolCustom.style.display = 'none';
            symbolCustom.value = '';
        }

        // Clear URL / caption inputs
        const urlInput = document.getElementById('j-screenshot-url');
        const capInput = document.getElementById('j-screenshot-caption');
        if (urlInput) urlInput.value = '';
        if (capInput) capInput.value = '';
        // Allow Enter in URL field to trigger add
        if (urlInput) {
            urlInput.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); this.addScreenshot(); } };
        }
    },

    closeAddModal() {
        const modal = document.getElementById('add-journal-modal');
        if (modal) modal.classList.remove('active');
    },

    // ───────────────────────────────────────────────────────────────
    //  VIEW TRADE DETAILS MODAL
    // ───────────────────────────────────────────────────────────────
    openViewModal(entryId) {
        const entry = this.entries.find(e => e.id === entryId);
        if (!entry) return;

        const modal = document.getElementById('view-journal-modal');
        if (!modal) return;

        // Header
        const symTitle = document.getElementById('v-symbol-title');
        const typeBadge = document.getElementById('v-type-badge');
        if (symTitle) symTitle.textContent = `${entry.symbol} Trade Details`;
        if (typeBadge) {
            typeBadge.textContent = entry.trade_type;
            typeBadge.className = `badge ${entry.trade_type === 'BUY' ? 'badge-success' : 'badge-danger'}`;
        }

        // Metrics
        const entryEl = document.getElementById('v-entry');
        const exitEl = document.getElementById('v-exit');
        const rrEl = document.getElementById('v-rr');
        const pnlEl = document.getElementById('v-pnl');

        if (entryEl) entryEl.textContent = entry.entry_price !== null && entry.entry_price !== undefined ? entry.entry_price : '-';
        if (exitEl) exitEl.textContent = entry.exit_price !== null && entry.exit_price !== undefined ? entry.exit_price : 'Open';
        if (rrEl) rrEl.textContent = `1:${entry.risk_reward || '1.0'}`;
        if (pnlEl) {
            pnlEl.textContent = `${entry.pnl >= 0 ? '+' : ''}${Axentra.formatCurrency(entry.pnl)}`;
            pnlEl.className = `mono-font ${entry.pnl >= 0 ? 'text-buy' : 'text-sell'}`;
        }

        // Secondary Info
        const dateEl = document.getElementById('v-date');
        const lotEl = document.getElementById('v-lot');
        const emotionEl = document.getElementById('v-emotion');
        const tagsEl = document.getElementById('v-tags');

        if (dateEl) dateEl.textContent = new Date(entry.trade_date || entry.created_at).toLocaleString();
        if (lotEl) lotEl.textContent = entry.lot !== null && entry.lot !== undefined ? entry.lot : '-';
        if (emotionEl) {
            emotionEl.textContent = entry.emotion || 'Disciplined';
            emotionEl.className = `emotion-badge emotion-${(entry.emotion || 'disciplined').toLowerCase()}`;
        }
        if (tagsEl) {
            tagsEl.innerHTML = entry.tags
                ? entry.tags.split(',').map(t => `<span class="tag-chip">${this._esc(t.trim())}</span>`).join(' ')
                : '-';
        }

        // Notes & Lessons
        const notesEl = document.getElementById('v-notes');
        const lessonsEl = document.getElementById('v-lessons');
        if (notesEl) notesEl.textContent = entry.psychology_notes || 'No psychology notes recorded.';
        if (lessonsEl) lessonsEl.textContent = entry.lessons || entry.mistakes || 'No mistakes or lessons listed.';

        // Screenshots Grid
        const container = document.getElementById('v-screenshots-container');
        if (container) {
            const shots = entry.screenshots || [];
            if (!shots.length) {
                container.innerHTML = '<span style="font-size:12px; color:var(--text-muted);">No screenshots attached</span>';
            } else {
                const allJson = this._escapeJson(shots);
                container.innerHTML = shots.map((s, i) => {
                    const label = this._formatFilename(s.caption || s.image_url, 16);
                    const fullTitle = s.caption ? `${s.caption} (${s.image_url})` : s.image_url;

                    return `
                    <div style="display:flex; flex-direction:column; gap:4px; align-items:center;">
                        <img src="${this._esc(s.image_url)}" class="detail-screenshot-thumb" alt="Chart Screenshot"
                             title="${this._esc(fullTitle)} - Click to enlarge"
                             onerror="this.style.display='none'"
                             onclick="openImageModal('${this._esc(s.image_url)}'); JournalPage._openLightboxFromStrip(${allJson}, ${i}); event.stopPropagation();">
                        <span class="screenshot-filename-label" title="${this._esc(fullTitle)}">${this._esc(label)}</span>
                    </div>
                    `;
                }).join('');
            }
        }

        modal.classList.add('active');
    },

    closeViewModal() {
        const modal = document.getElementById('view-journal-modal');
        if (modal) modal.classList.remove('active');
    },

    // ── Pending screenshot management ──────────────────────────────

    async handleFileUpload(event) {
        const files = Array.from(event.target.files || []);
        if (!files.length) return;

        const formData = new FormData();
        files.forEach(f => formData.append('images', f));

        try {
            const response = await fetch('/api/journal/upload', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${Axentra.getToken()}`
                },
                body: formData
            });

            if (response.ok) {
                const data = await response.json();
                if (data.urls && data.urls.length) {
                    data.urls.forEach((url, i) => {
                        this._pendingScreenshots.push({
                            image_url: url,
                            caption: files[i] ? files[i].name : '',
                            sort_order: this._pendingScreenshots.length
                        });
                    });
                    this._refreshScreenshotList();
                    Axentra.toast(`${data.urls.length} image(s) uploaded successfully!`, 'success');
                }
            } else {
                throw new Error('Server upload failed');
            }
        } catch (err) {
            console.warn('Backend upload failed, using client fallback:', err);
            for (const file of files) {
                try {
                    const dataUrl = await this._fileToDataUrl(file);
                    this._pendingScreenshots.push({
                        image_url: dataUrl,
                        caption: file.name,
                        sort_order: this._pendingScreenshots.length
                    });
                } catch (e) {
                    console.error('Failed to read file:', file.name, e);
                }
            }
            this._refreshScreenshotList();
            Axentra.toast(`${files.length} image(s) attached`, 'info');
        } finally {
            event.target.value = '';
        }
    },

    _fileToDataUrl(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = e => resolve(e.target.result);
            reader.onerror = e => reject(e);
            reader.readAsDataURL(file);
        });
    },

    addScreenshot() {
        const urlEl = document.getElementById('j-screenshot-url');
        const capEl = document.getElementById('j-screenshot-caption');
        const url = (urlEl?.value || '').trim();
        if (!url) { Axentra.toast('Please enter a screenshot URL', 'warning'); return; }
        this._pendingScreenshots.push({ image_url: url, caption: (capEl?.value || '').trim(), sort_order: this._pendingScreenshots.length });
        if (urlEl) urlEl.value = '';
        if (capEl) capEl.value = '';
        this._refreshScreenshotList();
        if (urlEl) urlEl.focus();
    },

    removePendingScreenshot(idx) {
        this._pendingScreenshots.splice(idx, 1);
        // Re-number sort_order
        this._pendingScreenshots.forEach((s, i) => { s.sort_order = i; });
        this._refreshScreenshotList();
    },

    _refreshScreenshotList() {
        const list = document.getElementById('screenshot-list');
        const badge = document.getElementById('screenshot-count-badge');
        if (!list) return;

        const shots = this._pendingScreenshots;
        if (badge) badge.textContent = shots.length ? `${shots.length} screenshot${shots.length > 1 ? 's' : ''}` : '';

        if (!shots.length) {
            list.innerHTML = '<div class="screenshot-empty-hint" id="screenshot-empty-hint">No screenshots attached yet</div>';
            return;
        }

        list.innerHTML = shots.map((s, i) => {
            const shortName = this._formatFilename(s.caption || s.image_url, 20);
            const fullTitle = s.caption ? `${s.caption} (${s.image_url})` : s.image_url;

            return `
            <div class="screenshot-list-item">
                <img src="${this._esc(s.image_url)}" class="screenshot-list-preview" alt=""
                     onerror="this.style.display='none'" loading="lazy">
                <span class="screenshot-list-url" title="${this._esc(fullTitle)}">${this._esc(shortName)}</span>
                ${s.caption ? `<span class="screenshot-list-caption" title="${this._esc(s.caption)}">${this._esc(this._formatFilename(s.caption, 12))}</span>` : ''}
                <button type="button" class="screenshot-list-del" onclick="JournalPage.removePendingScreenshot(${i})" title="Remove">
                    <span class="material-symbols-outlined" style="font-size:16px;">close</span>
                </button>
            </div>
            `;
        }).join('');
    },

    // ───────────────────────────────────────────────────────────────
    //  SUBMIT ENTRY
    // ───────────────────────────────────────────────────────────────
    async submitEntry(event) {
        event.preventDefault();

        const symbolSelect = document.getElementById('j-symbol-select')?.value;
        const symbolCustom = document.getElementById('j-symbol-custom')?.value.trim();
        const symbolVal = (symbolSelect === 'OTHER' ? symbolCustom : symbolSelect) || 'XAU/USD';

        const entryVal = document.getElementById('j-entry')?.value;
        const exitVal = document.getElementById('j-exit')?.value;
        const lotVal = document.getElementById('j-lot')?.value;
        const rrVal = document.getElementById('j-rr')?.value;
        const pnlVal = document.getElementById('j-pnl')?.value;

        const payload = {
            symbol: symbolVal || 'XAUUSD',
            tradeType: document.getElementById('j-type')?.value || 'BUY',
            entryPrice: entryVal !== '' && entryVal !== undefined ? parseFloat(entryVal) : 0,
            exitPrice: exitVal !== '' && exitVal !== undefined ? parseFloat(exitVal) : null,
            lot: lotVal !== '' && lotVal !== undefined ? parseFloat(lotVal) : 0,
            riskReward: rrVal !== '' && rrVal !== undefined ? parseFloat(rrVal) : 1.0,
            pnl: pnlVal !== '' && pnlVal !== undefined ? parseFloat(pnlVal) : 0,
            emotion: document.getElementById('j-emotion')?.value || 'Disciplined',
            lessons: document.getElementById('j-lessons')?.value || '',
            psychologyNotes: document.getElementById('j-notes')?.value || '',
            tags: document.getElementById('j-tags')?.value || '',
            imageUrl: '',   // legacy field — kept empty; screenshots array carries images
            screenshots: this._pendingScreenshots
        };

        try {
            const res = await Axentra.fetchAPI('/journal/create', {
                method: 'POST',
                body: JSON.stringify(payload)
            });
            if (res) {
                Axentra.toast('Trade Journal logged successfully!', 'success');
                this.closeAddModal();
                this._pendingScreenshots = [];
                await this.loadStats();
                await this.loadEntries();
            }
        } catch (e) {
            console.error('Failed to create journal entry:', e);
        }
    },

    // ───────────────────────────────────────────────────────────────
    //  DELETE ENTRY
    // ───────────────────────────────────────────────────────────────
    async deleteEntry(id) {
        if (!confirm('Are you sure you want to delete this journal entry?')) return;
        try {
            await Axentra.fetchAPI(`/journal/${id}`, { method: 'DELETE' });
            Axentra.toast('Journal entry deleted', 'info');
            await this.loadStats();
            await this.loadEntries();
        } catch (e) {
            console.error(e);
        }
    },

    // ───────────────────────────────────────────────────────────────
    //  LIGHTBOX
    // ───────────────────────────────────────────────────────────────
    _openLightboxFromStrip(shots, startIdx) {
        if (!shots || !shots.length) return;
        this._lightboxShots = shots;
        this._lightboxIdx = Math.max(0, Math.min(startIdx, shots.length - 1));
        this._renderLightbox();
        document.getElementById('screenshot-lightbox')?.classList.add('active');
    },

    _renderLightbox() {
        const shots = this._lightboxShots;
        const idx = this._lightboxIdx;
        const shot = shots[idx];
        const imgEl = document.getElementById('lightbox-img');
        const capEl = document.getElementById('lightbox-caption');
        const cntEl = document.getElementById('lightbox-counter');
        const navEl = document.getElementById('lightbox-nav');

        if (imgEl) {
            imgEl.src = shot.image_url;
            imgEl.alt = shot.caption || 'Trade Screenshot';
        }
        if (capEl) {
            const capText = shot.caption || this._formatFilename(shot.image_url, 30);
            capEl.textContent = capText;
            capEl.title = shot.image_url;
        }
        if (cntEl) cntEl.textContent = shots.length > 1 ? `${idx + 1} / ${shots.length}` : '';
        if (navEl) navEl.style.display = shots.length > 1 ? 'flex' : 'none';
    },

    lightboxNext() {
        if (!this._lightboxShots.length) return;
        this._lightboxIdx = (this._lightboxIdx + 1) % this._lightboxShots.length;
        this._renderLightbox();
    },

    lightboxPrev() {
        if (!this._lightboxShots.length) return;
        this._lightboxIdx = (this._lightboxIdx - 1 + this._lightboxShots.length) % this._lightboxShots.length;
        this._renderLightbox();
    },

    closeLightbox() {
        const lb = document.getElementById('screenshot-lightbox');
        if (lb) lb.classList.remove('active');
    },

    _bindLightboxKeys() {
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                const lb = document.getElementById('screenshot-lightbox');
                if (lb && lb.classList.contains('active')) {
                    this.closeLightbox();
                    return;
                }
                closeImageModal();
                this.closeAddModal();
                this.closeViewModal();
            }

            const lb = document.getElementById('screenshot-lightbox');
            if (lb && lb.classList.contains('active')) {
                if (e.key === 'ArrowRight') this.lightboxNext();
                if (e.key === 'ArrowLeft') this.lightboxPrev();
            }
        });

        // Click backdrop to close modals & lightbox
        ['screenshot-lightbox', 'add-journal-modal', 'view-journal-modal', 'imageModal'].forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.addEventListener('click', (e) => {
                    if (e.target === el) {
                        if (id === 'screenshot-lightbox') this.closeLightbox();
                        if (id === 'add-journal-modal') this.closeAddModal();
                        if (id === 'view-journal-modal') this.closeViewModal();
                        if (id === 'imageModal') closeImageModal();
                    }
                });
            }
        });
    },

    // ───────────────────────────────────────────────────────────────
    //  EXPORT CSV
    // ───────────────────────────────────────────────────────────────
    exportCSV() {
        if (!this.entries.length) { Axentra.toast('No trades to export', 'error'); return; }

        const headers = ['ID', 'Date', 'Symbol', 'Type', 'Entry', 'Exit', 'Lot', 'RR', 'PnL', 'Emotion', 'Notes', 'Screenshots'];
        const csvRows = [headers.join(',')];

        this.entries.forEach(e => {
            const shots = (e.screenshots || []).map(s => s.image_url).join(' | ');
            csvRows.push([
                e.id,
                `"${new Date(e.trade_date).toISOString()}"`,
                e.symbol,
                e.trade_type,
                e.entry_price,
                e.exit_price || '',
                e.lot,
                e.risk_reward,
                e.pnl,
                `"${e.emotion || ''}"`,
                `"${(e.psychology_notes || '').replace(/"/g, '""')}"`,
                `"${shots.replace(/"/g, '""')}"`
            ].join(','));
        });

        const blob = new Blob([csvRows.join('\n')], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `axentra-journal-${new Date().toISOString().substring(0, 10)}.csv`;
        a.click();
    },

    // ───────────────────────────────────────────────────────────────
    //  UTILS
    // ───────────────────────────────────────────────────────────────
    _formatFilename(str, maxLen = 15) {
        if (!str) return 'image.png';
        let name = String(str).trim();

        if (name.startsWith('data:image/')) {
            const extMatch = name.match(/^data:image\/([a-zA-Z0-9]+);/);
            const ext = extMatch ? extMatch[1] : 'png';
            return `image_upload.${ext}`;
        }

        try {
            if (name.includes('/') || name.includes('\\')) {
                name = name.split(/[/\\]/).pop();
            }
        } catch (e) { }

        name = name.split('?')[0].split('#')[0];
        if (!name) return 'image.png';

        if (name.startsWith('journal-')) {
            const parts = name.split('-');
            if (parts.length > 2) {
                name = `journal_${parts[parts.length - 1]}`;
            }
        }

        if (name.length <= maxLen) return name;

        const dotIdx = name.lastIndexOf('.');
        if (dotIdx > 0 && dotIdx > name.length - 6) {
            const ext = name.substring(dotIdx);
            const base = name.substring(0, dotIdx);
            const keepBase = Math.max(4, maxLen - ext.length - 3);
            return base.substring(0, keepBase) + '...' + ext;
        }

        return name.substring(0, maxLen - 3) + '...';
    },

    _esc(str) {
        return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    },

    _escapeJson(obj) {
        // Safe JSON for inline onclick attributes: escape single quotes
        return JSON.stringify(obj).replace(/'/g, '&#39;');
    }
};

// Open Custom Image Modal
function openImageModal(imgSrc) {
    const modal = document.getElementById('imageModal');
    const modalImg = document.getElementById('fullImage');
    if (modal && modalImg) {
        modal.style.display = "block";
        modalImg.src = imgSrc;
    }
}

// Close Custom Image Modal
function closeImageModal() {
    const modal = document.getElementById('imageModal');
    if (modal) {
        modal.style.display = "none";
    }
}