/**
 * AXENTRA - Real-Time Market Quote Client Service
 * Connects via WebSocket to server market quote stream and delivers live updates.
 */

const MarketClient = {
    ws: null,
    quotes: {},
    listeners: new Set(),
    connected: false,

    init() {
        this.connect();
    },

    connect() {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}/ws/quotes`;

        try {
            this.ws = new WebSocket(wsUrl);

            this.ws.onopen = () => {
                this.connected = true;
                console.log('⚡ Connected to AXENTRA Live Market Data Stream');
                this.notifyStatus('connected');
            };

            this.ws.onmessage = (event) => {
                try {
                    const message = JSON.parse(event.data);
                    if (message.type === 'QUOTES_SNAPSHOT' || message.type === 'QUOTES_TICK') {
                        this.quotes = message.data;
                        this.notifyListeners(this.quotes);
                    }
                } catch (e) {}
            };

            this.ws.onerror = () => {
                this.connected = false;
            };

            this.ws.onclose = () => {
                this.connected = false;
                this.notifyStatus('reconnecting');
                setTimeout(() => this.connect(), 3000);
            };
        } catch (e) {
            console.error('WebSocket connection error, retrying...', e);
            setTimeout(() => this.connect(), 5000);
        }
    },

    subscribe(callback) {
        this.listeners.add(callback);
        if (Object.keys(this.quotes).length > 0) {
            callback(this.quotes);
        }
        return () => this.listeners.delete(callback);
    },

    notifyListeners(quotes) {
        for (const listener of this.listeners) {
            try {
                listener(quotes);
            } catch (e) {
                console.error('Market quote subscriber error:', e);
            }
        }
    },

    notifyStatus(status) {
        const badges = document.querySelectorAll('.js-market-status-badge');
        badges.forEach(b => {
            if (status === 'connected') {
                b.textContent = 'LIVE STREAMING';
                b.className = 'badge badge-success js-market-status-badge';
            } else {
                b.textContent = 'RECONNECTING...';
                b.className = 'badge badge-danger js-market-status-badge';
            }
        });
    },

    getQuote(symbol) {
        return this.quotes[symbol] || null;
    }
};

// Initialize Market Client on load
document.addEventListener('DOMContentLoaded', () => {
    MarketClient.init();
});
