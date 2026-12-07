import { showError, showMessage, setLoading } from './utils.js';

let targetEmail = '';

document.addEventListener('DOMContentLoaded', () => {
    initPasswordToggles();
    initUrlParams();
    setupEventListeners();
});

function initPasswordToggles() {
    const toggleButtons = document.querySelectorAll('.password-toggle-btn');
    toggleButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const wrapper = btn.closest('.password-input-wrapper');
            const input = wrapper ? wrapper.querySelector('input') : null;
            const icon = btn.querySelector('i');
            if (!input || !icon) return;

            const isPassword = input.type === 'password';
            input.type = isPassword ? 'text' : 'password';
            icon.className = isPassword ? 'fas fa-eye-slash' : 'fas fa-eye';
            btn.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');
        });
    });
}

function initUrlParams() {
    const params = new URLSearchParams(window.location.search);
    const emailParam = params.get('email');
    if (emailParam) {
        const emailInput = document.getElementById('resetEmail');
        if (emailInput) emailInput.value = emailParam.trim();
    }
}

function showAlert(elementId, message, type = 'error') {
    const alertEl = document.getElementById(elementId);
    if (!alertEl) return;
    alertEl.className = `alert-box ${type}`;
    alertEl.textContent = message;
    alertEl.style.display = 'block';
}

function hideAlert(elementId) {
    const alertEl = document.getElementById(elementId);
    if (alertEl) alertEl.style.display = 'none';
}

function setupEventListeners() {
    const requestForm = document.getElementById('requestForm');
    const resetForm = document.getElementById('resetForm');
    const resendBtn = document.getElementById('resendCodeBtn');
    const sendCodeBtn = document.getElementById('sendCodeBtn');
    const submitResetBtn = document.getElementById('submitResetBtn');

    // Step 1: Send OTP
    if (requestForm) {
        requestForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            hideAlert('requestAlert');

            const emailInput = document.getElementById('resetEmail');
            const email = (emailInput?.value || '').trim();
            if (!email) {
                showAlert('requestAlert', 'Please enter your email address.', 'error');
                return;
            }

            setLoading(sendCodeBtn, true);
            try {
                const response = await fetch('/api/forgot-password', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email })
                });

                const data = await response.json();
                if (!response.ok) {
                    throw new Error(data.detail || data.message || 'Failed to send verification code');
                }

                targetEmail = email;
                document.getElementById('requestStep').style.display = 'none';
                document.getElementById('resetStep').style.display = 'block';

                const notice = document.getElementById('codeNoticeText');
                if (notice) {
                    notice.innerHTML = `We sent a 6-digit verification code to <strong>${escapeHtml(email)}</strong>.`;
                }

                showAlert('resetAlert', `Verification code sent to ${email}. Please check your inbox.`, 'success');
                const otpInput = document.getElementById('otpCode');
                if (otpInput) otpInput.focus();

            } catch (err) {
                showAlert('requestAlert', err.message || 'Error sending code. Please try again.', 'error');
            } finally {
                setLoading(sendCodeBtn, false);
            }
        });
    }

    // Step 2: Reset Password
    if (resetForm) {
        resetForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            hideAlert('resetAlert');

            const otp = (document.getElementById('otpCode')?.value || '').trim();
            const newPassword = document.getElementById('newPassword')?.value || '';
            const confirmPassword = document.getElementById('confirmPassword')?.value || '';

            if (!/^[0-9]{6}$/.test(otp)) {
                showAlert('resetAlert', 'Please enter the complete 6-digit numeric verification code.', 'error');
                return;
            }

            if (newPassword.length < 8) {
                showAlert('resetAlert', 'New password must be at least 8 characters long.', 'error');
                return;
            }

            if (newPassword !== confirmPassword) {
                showAlert('resetAlert', 'Passwords do not match. Please re-enter them carefully.', 'error');
                return;
            }

            setLoading(submitResetBtn, true);
            try {
                const response = await fetch('/api/reset-password', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        email: targetEmail,
                        otp: otp,
                        new_password: newPassword
                    })
                });

                const data = await response.json();
                if (!response.ok) {
                    throw new Error(data.detail || data.message || 'Failed to reset password');
                }

                // Show success view
                document.getElementById('resetStep').style.display = 'none';
                document.getElementById('successStep').style.display = 'block';

            } catch (err) {
                showAlert('resetAlert', err.message || 'Password reset failed. Please check your code.', 'error');
            } finally {
                setLoading(submitResetBtn, false);
            }
        });
    }

    // Resend Code
    if (resendBtn) {
        resendBtn.addEventListener('click', async () => {
            if (!targetEmail) return;
            resendBtn.disabled = true;
            resendBtn.textContent = 'Sending code…';
            try {
                const response = await fetch('/api/forgot-password', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email: targetEmail })
                });
                const data = await response.json();
                if (!response.ok) {
                    throw new Error(data.detail || data.message || 'Could not resend code');
                }
                showAlert('resetAlert', 'A fresh 6-digit code has been sent to your email.', 'info');
                resendBtn.textContent = 'Code resent!';
                setTimeout(() => {
                    resendBtn.disabled = false;
                    resendBtn.textContent = "Didn't receive code? Resend";
                }, 10000);
            } catch (err) {
                showAlert('resetAlert', err.message || 'Error resending code.', 'error');
                resendBtn.disabled = false;
                resendBtn.textContent = "Didn't receive code? Resend";
            }
        });
    }
}

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}
