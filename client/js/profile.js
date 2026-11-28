/**
 * AXENTRA - Module 7: Profile & Security Logic
 */

document.addEventListener('DOMContentLoaded', () => {
    Axentra.initLayout('profile');
    ProfilePage.init();
});

const ProfilePage = {
    async init() {
        // Initial render from local session
        const cachedUser = Axentra.getUser();
        if (cachedUser) {
            this.renderUserData(cachedUser);
        }

        // Fetch fresh profile data from backend API
        try {
            const data = await Axentra.fetchAPI('/auth/profile', { silent: true });
            if (data && data.user) {
                Axentra.setSession(Axentra.getToken(), data.user);
                this.renderUserData(data.user);
                Axentra.initLayout('profile');
            }
        } catch (err) {
            // Silently fallback to cached local user if API fails
            console.warn('Could not fetch fresh user profile:', err);
        }
    },

    renderUserData(user) {
        const fullName = `${user.firstName || ''} ${user.lastName || ''}`.trim();
        const displayName = fullName || user.email || 'Trader';

        const nameElem = document.getElementById('prof-name');
        const emailElem = document.getElementById('prof-email');
        const fnInput = document.getElementById('prof-fn-input');
        const lnInput = document.getElementById('prof-ln-input');
        const emailInput = document.getElementById('prof-email-input');

        if (nameElem) nameElem.textContent = displayName;
        if (emailElem) emailElem.textContent = user.email || '';
        if (fnInput) fnInput.value = user.firstName || '';
        if (lnInput) lnInput.value = user.lastName || '';
        if (emailInput) emailInput.value = user.email || '';
    },

    async saveProfile(event) {
        event.preventDefault();

        const firstName = document.getElementById('prof-fn-input').value.trim();
        const lastName = document.getElementById('prof-ln-input').value.trim();

        if (!firstName) {
            Axentra.toast('First name is required', 'warning');
            return;
        }

        try {
            const data = await Axentra.fetchAPI('/auth/profile', {
                method: 'PUT',
                body: JSON.stringify({ firstName, lastName })
            });

            if (data && data.user) {
                Axentra.setSession(Axentra.getToken(), data.user);
                this.renderUserData(data.user);
                Axentra.initLayout('profile');
            }

            Axentra.toast(data.message || 'Profile updated successfully', 'success');
        } catch (err) {
            // Toast notification already shown by fetchAPI on error
            console.error('Profile update failed:', err);
        }
    },

    async changePassword(event) {
        event.preventDefault();

        const currentPassword = document.getElementById('current-pass-input').value;
        const newPassword = document.getElementById('new-pass-input').value;
        const confirmPassword = document.getElementById('confirm-pass-input').value;

        if (!currentPassword) {
            Axentra.toast('Please enter your current password', 'warning');
            return;
        }

        if (newPassword !== confirmPassword) {
            Axentra.toast('New passwords do not match', 'error');
            return;
        }

        if (newPassword.length < 6) {
            Axentra.toast('New password must be at least 6 characters long', 'warning');
            return;
        }

        try {
            const data = await Axentra.fetchAPI('/auth/change-password', {
                method: 'PUT',
                body: JSON.stringify({ currentPassword, newPassword })
            });

            Axentra.toast(data.message || 'Password updated successfully', 'success');
            const passForm = document.getElementById('pass-form');
            if (passForm) passForm.reset();
        } catch (err) {
            // Toast notification already shown by fetchAPI on error
            console.error('Password change failed:', err);
        }
    }
};
