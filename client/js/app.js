/**
 * AXENTRA - Core Global Application Architecture
 */

const Axentra = {
    // API Configuration
    apiBase: '/api',

    // Get Auth Token
    getToken() {
        return localStorage.getItem('token');
    },

    // Save User Session
    setSession(token, user) {
        localStorage.setItem('token', token);
        if (user) {
            localStorage.setItem('user', JSON.stringify(user));
        }
    },

    // Get Current Saved User
    getUser() {
        const userStr = localStorage.getItem('user');
        try {
            return userStr ? JSON.parse(userStr) : null;
        } catch (e) {
            return null;
        }
    },

    // Check Auth Guard
    checkAuth() {
        const token = this.getToken();
        const path = window.location.pathname;
        const isAuthPage = path === '/' || path === '/pages/login.html' || path.endsWith('login.html');
        if (!token && !isAuthPage) {
            window.location.href = '/';
        }
    },

    // Logout
    logout() {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        localStorage.removeItem('selectedAccount');
        window.location.href = '/';
    },

    // Central API Client Wrapper
    async fetchAPI(endpoint, options = {}) {
        const token = this.getToken();
        const headers = {
            'Content-Type': 'application/json',
            ...(options.headers || {})
        };

        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        try {
            const response = await fetch(`${this.apiBase}${endpoint}`, {
                ...options,
                headers
            });

            if (response.status === 401) {
                this.logout();
                return null;
            }

            const data = await response.json();
            if (!response.ok) {
                throw new Error(data.message || 'API request failed');
            }
            return data;
        } catch (err) {
            console.error(`API Error [${endpoint}]:`, err);
            if (!options.silent) {
                this.toast(err.message || 'An unexpected error occurred', 'error');
            }
            throw err;
        }
    },

    // Toast Notification System
    toast(message, type = 'info') {
        let container = document.getElementById('toast-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'toast-container';
            document.body.appendChild(container);
        }

        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        
        let icon = 'info';
        if (type === 'success') icon = 'check_circle';
        if (type === 'error') icon = 'error';
        if (type === 'warning') icon = 'warning';

        toast.innerHTML = `
            <span class="material-symbols-outlined">${icon}</span>
            <span>${message}</span>
        `;

        container.appendChild(toast);

        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transform = 'translateY(10px)';
            setTimeout(() => toast.remove(), 300);
        }, 3500);
    },

    // Formatting Utilities
    formatCurrency(amount, currency = 'USD') {
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: currency,
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        }).format(amount || 0);
    },

    formatNumber(num, decimals = 2) {
        return (Number(num) || 0).toLocaleString('en-US', {
            minimumFractionDigits: decimals,
            maximumFractionDigits: decimals
        });
    },

    // Selected Account Management
    getSelectedAccountId() {
        return localStorage.getItem('selectedAccount');
    },

    setSelectedAccountId(id) {
        localStorage.setItem('selectedAccount', id);
    },

    // Fetch All User Accounts (Real + Demo)
    async getUserAccounts() {
        try {
            const [demoAccs, realAccs] = await Promise.all([
                this.fetchAPI('/account/demo', { silent: true }).catch(() => []),
                this.fetchAPI('/account/real', { silent: true }).catch(() => [])
            ]);
            return [...(realAccs || []), ...(demoAccs || [])];
        } catch (e) {
            return [];
        }
    },

    // Render Shared Navigation Bar, Sidebar Toggle & Header User Info
    initLayout(activePage = '') {
        this.checkAuth();
        const user = this.getUser();
        
        // Render Header User Info
        const userNameElems = document.querySelectorAll('.js-user-name');
        userNameElems.forEach(el => {
            if (user) {
                const fullName = `${user.firstName || ''} ${user.lastName || ''}`.trim();
                el.textContent = fullName || user.email || 'Trader';
            }
        });

        const userAvatarElems = document.querySelectorAll('.js-user-avatar');
        userAvatarElems.forEach(el => {
            if (user) {
                const initial = (user.firstName || user.email || 'A').charAt(0).toUpperCase();
                el.textContent = initial;
            }
        });

        // Set active navigation item
        const navItems = document.querySelectorAll('.nav-item');
        navItems.forEach(item => {
            if (item.getAttribute('data-page') === activePage) {
                item.classList.add('active');
            } else {
                item.classList.remove('active');
            }
        });

        // Sidebar Collapsing Logic
        this.initSidebar();
    },

    initSidebar() {
        const isCollapsed = localStorage.getItem('sidebarCollapsed') === 'true';
        if (isCollapsed && window.innerWidth > 768) {
            document.body.classList.add('sidebar-collapsed');
        }

        // Toggle buttons
        const toggleBtns = document.querySelectorAll('#sidebar-toggle, .js-sidebar-toggle');
        toggleBtns.forEach(btn => {
            btn.onclick = (e) => {
                e.preventDefault();
                if (window.innerWidth <= 768) {
                    document.body.classList.toggle('sidebar-mobile-open');
                } else {
                    document.body.classList.toggle('sidebar-collapsed');
                    const collapsed = document.body.classList.contains('sidebar-collapsed');
                    localStorage.setItem('sidebarCollapsed', collapsed);
                }
            };
        });

        // Mobile backdrop
        let backdrop = document.querySelector('.sidebar-backdrop');
        if (!backdrop) {
            backdrop = document.createElement('div');
            backdrop.className = 'sidebar-backdrop';
            document.body.appendChild(backdrop);
        }
        backdrop.onclick = () => {
            document.body.classList.remove('sidebar-mobile-open');
        };
    },

    // ── Theme / Mood Management ──────────────────────────────
    getTheme() {
        return localStorage.getItem('axentra_theme') || 'dark';
    },

    setTheme(theme, showToast = false) {
        const html = document.documentElement;
        // Temporarily disable transitions to prevent FOUC
        document.body.classList.add('no-transition');
        html.setAttribute('data-theme', theme);
        localStorage.setItem('axentra_theme', theme);
        document.body.classList.remove('no-transition');

        this.updateThemeButtons(theme);
        window.dispatchEvent(new CustomEvent('axentra-theme-change', { detail: { theme } }));

        if (showToast) {
            const label = theme === 'light' ? '☀️ Day Mode activated' : '🌙 Night Mode activated';
            this.toast(label, 'info');
        }
    },

    toggleTheme() {
        const current = this.getTheme();
        this.setTheme(current === 'dark' ? 'light' : 'dark', true);
    },

    updateThemeButtons(theme) {
        document.querySelectorAll('.theme-toggle-btn').forEach(btn => {
            const icon = btn.querySelector('.material-symbols-outlined');
            if (icon) {
                icon.textContent = theme === 'dark' ? 'light_mode' : 'dark_mode';
            }
            btn.title = theme === 'dark' ? 'Switch to Day Mode' : 'Switch to Night Mode';
        });
    },

    initTheme() {
        const saved = this.getTheme();
        document.documentElement.setAttribute('data-theme', saved);
        // Bind all toggle buttons (present or future)
        document.addEventListener('click', (e) => {
            if (e.target.closest('.theme-toggle-btn')) {
                this.toggleTheme();
            }
        });
        this.updateThemeButtons(saved);
    }
};

// ── Early theme restore (prevents flash of wrong theme) ──
(function() {
    const t = localStorage.getItem('axentra_theme') || 'dark';
    document.documentElement.setAttribute('data-theme', t);
})();

document.addEventListener('DOMContentLoaded', () => {
    Axentra.checkAuth();
    Axentra.initTheme();
});
