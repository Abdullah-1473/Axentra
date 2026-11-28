/**
 * AXENTRA - Authentication Controller
 * Handles Login and Registration tab switching, field validation,
 * password visibility toggle, API submission, and session storage.
 */

document.addEventListener('DOMContentLoaded', () => {
    initAuthForms();
});

function toggleAuth(type) {
    const loginTab = document.getElementById('tab-login');
    const regTab = document.getElementById('tab-register');
    const loginPane = document.getElementById('login-container');
    const regPane = document.getElementById('register-container');

    if (!loginTab || !regTab || !loginPane || !regPane) return;

    if (type === 'login') {
        loginTab.classList.add('active');
        regTab.classList.remove('active');

        regPane.classList.add('hidden');
        loginPane.classList.remove('hidden');
    } else {
        regTab.classList.add('active');
        loginTab.classList.remove('active');

        loginPane.classList.add('hidden');
        regPane.classList.remove('hidden');
    }
}

function togglePassword(inputId) {
    const input = document.getElementById(inputId);
    if (!input) return;

    const iconSpan = input.parentNode.querySelector('.material-symbols-outlined');
    if (input.type === 'password') {
        input.type = 'text';
        if (iconSpan) iconSpan.textContent = 'visibility_off';
    } else {
        input.type = 'password';
        if (iconSpan) iconSpan.textContent = 'visibility';
    }
}

function initAuthForms() {
    // ═══════════════════════════════════════════════
    //  LOGIN FORM SUBMIT
    // ═══════════════════════════════════════════════
    const loginForm = document.getElementById('loginForm');
    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            const emailInput = document.getElementById('loginEmail');
            const passwordInput = document.getElementById('loginPassword');

            const email = (emailInput?.value || '').trim();
            const password = passwordInput?.value || '';

            if (!email || !password) {
                if (typeof Axentra !== 'undefined') {
                    Axentra.toast('Please enter both email and password.', 'warning');
                } else {
                    alert('Please enter both email and password.');
                }
                return;
            }

            const btn = loginForm.querySelector('button[type="submit"]');
            const origText = btn ? btn.innerHTML : 'Sign In';

            if (btn) {
                btn.disabled = true;
                btn.innerHTML = `<div class="spinner"></div> Signing In...`;
            }

            try {
                const response = await fetch('/api/auth/login', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email, password })
                });

                const data = await response.json();

                if (!response.ok) {
                    throw new Error(data.message || 'Invalid email or password');
                }

                // Save session
                localStorage.setItem('token', data.token);
                if (data.user) {
                    localStorage.setItem('userId', data.user.id);
                    localStorage.setItem('user', JSON.stringify(data.user));
                }

                if (typeof Axentra !== 'undefined' && Axentra.toast) {
                    Axentra.toast('Login successful! Redirecting...', 'success');
                }

                setTimeout(() => {
                    window.location.href = '/dashboard';
                }, 400);

            } catch (err) {
                console.error('Login error:', err);
                if (typeof Axentra !== 'undefined' && Axentra.toast) {
                    Axentra.toast(err.message || 'Login failed', 'error');
                } else {
                    alert(err.message || 'Login failed');
                }
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = origText;
                }
            }
        });
    }

    // ═══════════════════════════════════════════════
    //  REGISTER FORM SUBMIT
    // ═══════════════════════════════════════════════
    const registerForm = document.getElementById('registerForm');
    if (registerForm) {
        registerForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            const firstName = (document.getElementById('firstName')?.value || '').trim();
            const lastName = (document.getElementById('lastName')?.value || '').trim();
            const email = (document.getElementById('email')?.value || '').trim();
            const password = document.getElementById('reg-password')?.value || '';
            const confirmPassword = document.getElementById('reg-confirm-password')?.value || '';

            if (!firstName || !lastName || !email || !password) {
                if (typeof Axentra !== 'undefined') {
                    Axentra.toast('Please fill in all required fields.', 'warning');
                } else {
                    alert('Please fill in all required fields.');
                }
                return;
            }

            if (confirmPassword && password !== confirmPassword) {
                if (typeof Axentra !== 'undefined') {
                    Axentra.toast('Passwords do not match.', 'warning');
                } else {
                    alert('Passwords do not match.');
                }
                return;
            }

            const btn = registerForm.querySelector('button[type="submit"]');
            const origText = btn ? btn.innerHTML : 'Create Account';

            if (btn) {
                btn.disabled = true;
                btn.innerHTML = `<div class="spinner"></div> Creating Account...`;
            }

            try {
                const response = await fetch('/api/auth/register', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ firstName, lastName, email, password })
                });

                const data = await response.json();

                if (!response.ok) {
                    throw new Error(data.message || 'Registration failed');
                }

                if (typeof Axentra !== 'undefined' && Axentra.toast) {
                    Axentra.toast('Registration successful! Please sign in.', 'success');
                } else {
                    alert('Registration successful! Please sign in.');
                }

                // Switch to login tab & pre-fill email
                toggleAuth('login');
                const loginEmailInput = document.getElementById('loginEmail');
                if (loginEmailInput) loginEmailInput.value = email;

            } catch (err) {
                console.error('Registration error:', err);
                if (typeof Axentra !== 'undefined' && Axentra.toast) {
                    Axentra.toast(err.message || 'Registration failed', 'error');
                } else {
                    alert(err.message || 'Registration failed');
                }
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = origText;
                }
            }
        });
    }
}
