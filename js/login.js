import { showError, showMessage, setLoading, validateEmail, initPasswordToggles } from './utils.js';
import { login, isAuthenticated, authService } from './auth.js';
import { getDashboardPath, getUserRole } from './roles.js';

document.addEventListener('DOMContentLoaded', async () => {
    initPasswordToggles();
    // If arriving from a logout action, ensure state is completely clean and do not auto-redirect
    const urlParams = new URLSearchParams(window.location.search);
    const justLoggedOut = urlParams.get('logged_out') === '1';
    const sessionExpired = urlParams.get('expired') === '1';

    if (justLoggedOut || sessionExpired) {
        authService.currentUser = null;
        try {
            sessionStorage.clear();
            const eligTime = localStorage.getItem('codered_eligibility_last_time');
            const eligStatus = localStorage.getItem('codered_eligibility_last_status');
            const eligState = localStorage.getItem('codered_eligibility_state');
            localStorage.removeItem('currentUser');
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            localStorage.clear();
            if (eligTime) localStorage.setItem('codered_eligibility_last_time', eligTime);
            if (eligStatus) localStorage.setItem('codered_eligibility_last_status', eligStatus);
            if (eligState) localStorage.setItem('codered_eligibility_state', eligState);
            document.cookie = 'token=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT; Max-Age=0;';
            document.cookie = 'token=; Path=/; Domain=' + window.location.hostname + '; Expires=Thu, 01 Jan 1970 00:00:01 GMT; Max-Age=0;';
            document.cookie = 'session_token=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT; Max-Age=0;';
            document.cookie = 'session_token=; Path=/; Domain=' + window.location.hostname + '; Expires=Thu, 01 Jan 1970 00:00:01 GMT; Max-Age=0;';
        } catch (_) { }

        if (sessionExpired) {
            showMessage('Your session has expired due to inactivity. Please log in again to continue.', 'error');
        } else if (justLoggedOut) {
            showMessage('You have been logged out successfully.', 'info');
        }
    }

    // Wait for the auth service to initialize only if not explicitly logged out or expired
    if (!justLoggedOut && !sessionExpired) {
        await authService.initPromise;

        // Redirect if already logged in
        if (isAuthenticated()) {
            const user = authService.currentUser;
            let targetUrl = (user ? getDashboardPath(user) : null) || 'dashboard.html';
            const redirectParam = urlParams.get('redirect');
            if (redirectParam && !redirectParam.startsWith('http') && !redirectParam.startsWith('//') && redirectParam !== 'login.html' && redirectParam !== 'index.html') {
                targetUrl = redirectParam;
            }
            window.location.replace(targetUrl);
            return;
        }
    }

    const form = document.getElementById('loginForm');
    if (!form) return;

    const emailInput = document.getElementById('email');
    const passwordInput = document.getElementById('password');
    if (emailInput && !emailInput.value) emailInput.value = 'demo@codered.in';
    if (passwordInput && !passwordInput.value) passwordInput.value = 'DemoPassword123!';

    form.addEventListener('submit', handleLogin);

    // Browser Back / Forward handler on login page
    window.addEventListener('pageshow', async (event) => {
        const params = new URLSearchParams(window.location.search);
        const loggedOut = params.get('logged_out') === '1';
        const expired = params.get('expired') === '1';
        if (!loggedOut && !expired) {
            try {
                const user = await authService.getCurrentUser(true);
                if (user) {
                    let targetUrl = getDashboardPath(user) || 'dashboard.html';
                    const redirectParam = params.get('redirect');
                    if (redirectParam && !redirectParam.startsWith('http') && !redirectParam.startsWith('//') && redirectParam !== 'login.html' && redirectParam !== 'index.html') {
                        targetUrl = redirectParam;
                    }
                    window.location.replace(targetUrl);
                }
            } catch (_) {}
        }
    });
});

async function handleLogin(event) {
    event.preventDefault();

    const form = event.target;
    const submitBtn = form.querySelector('button[type="submit"]');

    try {
        // Clear previous errors
        document.querySelectorAll('.error-message').forEach(el => el.style.display = 'none');

        // Get form data
        const credentials = {
            email: form.email.value.trim(),
            password: form.password.value
        };

        // Validate form data
        if (!credentials.email || !credentials.password) {
            showError('Please enter both email and password');
            return;
        }

        if (!validateEmail(credentials.email)) {
            showError('Please enter a valid email address');
            return;
        }

        // Set loading state
        setLoading(submitBtn, true);

        // Debug: Before login
        console.log('Attempting login with credentials:', {
            email: credentials.email,
            password: '***' // Don't log actual password
        });

        // Login user
        const user = await login(credentials);

        // Debug: After login
        console.log('Login successful. User object:', {
            id: user?.id,
            email: user?.email,
            role: getUserRole(user),
        });

        const dashboardPath = getDashboardPath(user) || 'dashboard.html';
        showMessage('Login successful! Redirecting to Dashboard...', 'success');
        try {
            const nowLogin = new Date();
            const dateStr = nowLogin.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
            const timeStr = nowLogin.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
            sessionStorage.setItem('login_notice', `Welcome back, ${user.full_name || 'Lifesaver'}! You have successfully signed in (${dateStr}, ${timeStr}).`);
        } catch (_) {}

        // Redirect directly to dashboard page (or requested protected redirect page)
        setTimeout(() => {
            let targetUrl = dashboardPath;
            try {
                const params = new URLSearchParams(window.location.search);
                const redirectParam = params.get('redirect');
                if (redirectParam && !redirectParam.startsWith('http') && !redirectParam.startsWith('//') && redirectParam !== 'login.html' && redirectParam !== 'index.html') {
                    targetUrl = redirectParam;
                }
            } catch (_) { }
            window.location.replace(targetUrl);
        }, 600);

    } catch (error) {
        console.error('Login error:', error);
        showError(error.message || 'Login failed. Please check your credentials and try again.');
    } finally {
        setLoading(submitBtn, false);
    }
}

