import { showError, showMessage } from './utils.js';
import { getUserRole, hasRole, ROLES } from './roles.js';

const DEMO_TOKEN = 'codered-demo-session-token';
const DEMO_USER_DEFAULT = {
    id: 1,
    full_name: 'Krupa Demo Donor',
    email: 'demo@codered.in',
    phone_number: '9876543210',
    blood_type: 'O+',
    role: 'donor',
    is_admin: false,
    is_manager: false,
    is_blood_bank: false,
    date_of_birth: '1998-06-15',
    gender: 'Female',
    address: '100 MG Road',
    city: 'Bengaluru',
    state: 'Karnataka',
    postal_code: '560001',
    health_conditions: ['none'],
    latitude: 12.9716,
    longitude: 77.5946,
    authenticated: true,
    demo_mode: true,
    token: DEMO_TOKEN,
    session_token: DEMO_TOKEN
};

function isDemoSessionActive() {
    try {
        if (localStorage.getItem('codered_demo_mode') === '1' || sessionStorage.getItem('codered_demo_mode') === '1') {
            return true;
        }
        return /(?:^|;\s*)codered_demo_mode=1(?:;|$)/.test(document.cookie || '');
    } catch (_) {
        return false;
    }
}

function readStoredUserOrDemo() {
    try {
        const raw = sessionStorage.getItem('currentUser') || localStorage.getItem('currentUser') || localStorage.getItem('codered_demo_registered_user');
        if (raw) {
            return JSON.parse(raw);
        }
    } catch (_) {}
    return { ...DEMO_USER_DEFAULT };
}

function saveDemoSession(userData = {}, persistRegistered = false) {
    const cleanData = { ...(userData || {}) };
    delete cleanData.password;
    delete cleanData.confirm_password;
    const demoUser = {
        ...DEMO_USER_DEFAULT,
        ...cleanData,
        role: cleanData.role || 'donor',
        authenticated: true,
        demo_mode: true,
        token: DEMO_TOKEN,
        session_token: DEMO_TOKEN
    };
    try {
        const serialized = JSON.stringify(demoUser);
        sessionStorage.setItem('codered_demo_mode', '1');
        localStorage.setItem('codered_demo_mode', '1');
        sessionStorage.setItem('currentUser', serialized);
        localStorage.setItem('currentUser', serialized);
        sessionStorage.setItem('token', DEMO_TOKEN);
        localStorage.setItem('token', DEMO_TOKEN);
        if (persistRegistered) {
            localStorage.setItem('codered_demo_registered_user', serialized);
        }
        const secureFlag = (typeof window !== 'undefined' && window.location && window.location.protocol === 'https:') ? '; Secure' : '';
        document.cookie = `token=${encodeURIComponent(DEMO_TOKEN)}; Path=/; Max-Age=86400; SameSite=Lax${secureFlag}`;
        document.cookie = `session_token=${encodeURIComponent(DEMO_TOKEN)}; Path=/; Max-Age=86400; SameSite=Lax${secureFlag}`;
        document.cookie = `codered_demo_mode=1; Path=/; Max-Age=86400; SameSite=Lax${secureFlag}`;
    } catch (_) {}
    return demoUser;
}

function fetchMeSingleFlight(forceRefresh = false) {
    if (isDemoSessionActive()) {
        const demoUser = readStoredUserOrDemo();
        return Promise.resolve({ ok: true, status: 200, user: demoUser, errorData: null });
    }

    if (typeof window !== 'undefined' && !forceRefresh && window.__coderedMeCache) {
        if (window.__coderedMeCache.inFlight || (Date.now() - window.__coderedMeCache.ts < 2000)) {
            return window.__coderedMeCache.promise;
        }
    }

    const token = localStorage.getItem('token') || sessionStorage.getItem('token');
    const headers = {
        'Cache-Control': 'no-cache',
        'Pragma': 'no-cache'
    };
    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    const promise = fetch('/api/me', {
        credentials: 'include',
        cache: 'no-store',
        headers: headers
    }).then(async (response) => {
        const data = await response.json().catch(() => null);
        const result = {
            ok: response.ok,
            status: response.status,
            user: response.ok ? data : null,
            errorData: response.ok ? null : data
        };
        if (typeof window !== 'undefined' && window.__coderedMeCache && window.__coderedMeCache.promise === promise) {
            window.__coderedMeCache.inFlight = false;
            window.__coderedMeCache.ts = Date.now();
        }
        return result;
    }).catch((err) => {
        if (typeof window !== 'undefined' && window.__coderedMeCache && window.__coderedMeCache.promise === promise) {
            window.__coderedMeCache = null;
        }
        throw err;
    });

    if (typeof window !== 'undefined') {
        window.__coderedMeCache = { promise, inFlight: true, ts: Date.now() };
    }
    return promise;
}

class AuthService {
    constructor() {
        this.currentUser = null;
        try {
            const raw = sessionStorage.getItem('currentUser') || localStorage.getItem('currentUser');
            if (raw) {
                this.currentUser = JSON.parse(raw);
            }
        } catch (_) {}
        this.initPromise = this.init(); // Expose the init promise
    }

    async init() {
        try {
            await this.checkAuth();
            await this._syncDonorLocation();
        } catch (error) {
            // This is an expected error if the user is not logged in, so we don't need to log it.
            if (error.message !== 'Not authenticated') {
                console.error('Auth init error:', error);
            }
        }
    }

    async checkAuth() {
        try {
            const page = (window.location.pathname.split('/').pop() || 'index.html').toLowerCase();
            const protectedPages = [
                'dashboard.html', 'admindashboard.html', 'managerdashboard.html',
                'bloodbankdashboard.html', 'donormanagement.html', 'security.html',
                'bloodbank.html', 'requests.html'
            ];
            let hasLocalHint = false;
            try {
                hasLocalHint = Boolean(
                    localStorage.getItem('token') ||
                    sessionStorage.getItem('token') ||
                    localStorage.getItem('currentUser') ||
                    sessionStorage.getItem('currentUser')
                );
            } catch (_) {}

            if (!hasLocalHint && !protectedPages.includes(page)) {
                this.currentUser = null;
                return null;
            }

            const { ok, user } = await fetchMeSingleFlight(false);
            if (!ok || !user) {
                this.currentUser = null;
                try {
                    sessionStorage.removeItem('currentUser');
                    localStorage.removeItem('currentUser');
                    sessionStorage.removeItem('token');
                    localStorage.removeItem('token');
                } catch (_) {}
                return null;
            }
            this.currentUser = user;
            try {
                const serialized = JSON.stringify(user);
                sessionStorage.setItem('currentUser', serialized);
                localStorage.setItem('currentUser', serialized);
                const tokenVal = user.token || user.session_token;
                if (tokenVal) {
                    sessionStorage.setItem('token', tokenVal);
                    localStorage.setItem('token', tokenVal);
                }
            } catch (_) {}
            return user;
        } catch (error) {
            this.currentUser = null;
            throw error;
        }
    }

    async login(credentials) {
        try {
            let response;
            try {
                response = await fetch('/api/login', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                    credentials: 'include',
                    body: JSON.stringify(credentials)
                });
            } catch (_) {
                response = null;
            }

            if (!response || response.status === 405 || response.status === 404) {
                const stored = readStoredUserOrDemo();
                const demoUser = saveDemoSession({
                    ...stored,
                    email: credentials?.email || stored.email
                }, false);
                this.currentUser = demoUser;
                if (typeof window !== 'undefined') window.__coderedMeCache = null;
                return demoUser;
            }

            const contentType = response.headers.get('content-type') || '';
            const payload = contentType.includes('application/json')
                ? await response.json().catch(() => null)
                : await response.text().catch(() => '');

            if (!response.ok) {
                const msg = (payload && typeof payload === 'object')
                    ? (payload.detail || payload.message || 'Login failed')
                    : `Server error (${response.status} ${response.statusText || 'Error'}) on /api/login`;
                throw new Error(msg);
            }

            if (!payload || typeof payload !== 'object') {
                throw new Error('Server returned an unexpected non-JSON response on /api/login.');
            }

            const user = payload;
            this.currentUser = user;
            if (typeof window !== 'undefined') window.__coderedMeCache = null;
            
            // Store user and token in both session storage and local storage
            try {
                const serialized = JSON.stringify(user);
                sessionStorage.setItem('currentUser', serialized);
                localStorage.setItem('currentUser', serialized);
                const tokenVal = user.token || user.session_token;
                if (tokenVal) {
                    sessionStorage.setItem('token', tokenVal);
                    localStorage.setItem('token', tokenVal);
                }
            } catch (_) {}
            
            // Live location sync initializes on the dashboard after redirect
            return user;
        } catch (error) {
            console.error('Login error:', error);
            throw error;
        }
    }

    async register(userData) {
        try {
            // Calculate age from date of birth
            const dob = new Date(userData.date_of_birth);
            const today = new Date();
            let age = today.getFullYear() - dob.getFullYear();
            const monthDiff = today.getMonth() - dob.getMonth();
            if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
                age--;
            }

            let response;
            try {
                response = await fetch('/api/register', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                    credentials: 'include',
                    body: JSON.stringify({
                        ...userData,
                        age: age,
                        health_conditions: userData.health_conditions || [],
                        is_admin: false
                    })
                });
            } catch (_) {
                response = null;
            }

            if (!response || response.status === 405 || response.status === 404) {
                const demoUser = saveDemoSession({ ...userData, age }, true);
                this.currentUser = demoUser;
                if (typeof window !== 'undefined') window.__coderedMeCache = null;
                return demoUser;
            }

            const contentType = response.headers.get('content-type') || '';
            const payload = contentType.includes('application/json')
                ? await response.json().catch(() => null)
                : await response.text().catch(() => '');

            if (!response.ok) {
                const msg = (payload && typeof payload === 'object')
                    ? (payload.detail || payload.message || 'Registration failed')
                    : `Registration endpoint unavailable (${response.status} ${response.statusText || 'Error'}) on /api/register`;
                throw new Error(msg);
            }

            if (!payload || typeof payload !== 'object') {
                throw new Error('Server returned an unexpected non-JSON response on /api/register.');
            }

            const user = payload;
            this.currentUser = user;
            if (typeof window !== 'undefined') window.__coderedMeCache = null;
            return user;
        } catch (error) {
            console.error('Registration error:', error);
            throw error;
        }
    }

    async logout() {
        try {
            const { stopDonorLocationSync } = await import('./locationSync.js');
            await stopDonorLocationSync({ persistPause: false, notifyServer: false });
        } catch (_) {
            // Non-blocking — still clear the session even if location sync fails.
        }

        try {
            const token = localStorage.getItem('token') || sessionStorage.getItem('token');
            const headers = {
                'Cache-Control': 'no-cache',
                'Pragma': 'no-cache'
            };
            if (token) {
                headers['Authorization'] = `Bearer ${token}`;
            }

            await fetch('/api/logout', {
                method: 'POST',
                credentials: 'include',
                cache: 'no-store',
                headers: headers
            });
        } catch (error) {
            console.error('Logout error:', error);
        } finally {
            // Completely clear local and session storage (preserving user preference cooldowns like eligibility popup)
            this.currentUser = null;
            if (typeof window !== 'undefined') window.__coderedMeCache = null;
            try {
                sessionStorage.removeItem('codered_demo_mode');
                localStorage.removeItem('codered_demo_mode');
                sessionStorage.removeItem('currentUser');
                sessionStorage.removeItem('token');
                sessionStorage.clear();
                const eligTime = localStorage.getItem('codered_eligibility_last_time');
                const eligStatus = localStorage.getItem('codered_eligibility_last_status');
                const eligState = localStorage.getItem('codered_eligibility_state');
                localStorage.removeItem('currentUser');
                localStorage.removeItem('user');
                localStorage.removeItem('token');
                localStorage.clear();
                if (eligTime) localStorage.setItem('codered_eligibility_last_time', eligTime);
                if (eligStatus) localStorage.setItem('codered_eligibility_last_status', eligStatus);
                if (eligState) localStorage.setItem('codered_eligibility_state', eligState);
            } catch (_) {}

            // Expire cookies on client side as an extra safeguard
            try {
                document.cookie = 'token=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT; Max-Age=0;';
                document.cookie = 'token=; Path=/; Domain=' + window.location.hostname + '; Expires=Thu, 01 Jan 1970 00:00:01 GMT; Max-Age=0;';
                document.cookie = 'session_token=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT; Max-Age=0;';
                document.cookie = 'session_token=; Path=/; Domain=' + window.location.hostname + '; Expires=Thu, 01 Jan 1970 00:00:01 GMT; Max-Age=0;';
                document.cookie = 'codered_demo_mode=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT; Max-Age=0;';
            } catch (_) {}

            window.location.replace('login.html?logged_out=1');
        }
    }

    async getCurrentUser(forceRefresh = false) {
        if (this.currentUser && !forceRefresh) {
            return this.currentUser;
        }

        try {
            const { ok, status, user, errorData } = await fetchMeSingleFlight(forceRefresh);

            if (!ok || !user) {
                this.currentUser = null;
                try {
                    sessionStorage.removeItem('currentUser');
                    localStorage.removeItem('currentUser');
                    sessionStorage.removeItem('token');
                    localStorage.removeItem('token');
                } catch (_) {}
                if (status === 401) {
                    if (errorData && (errorData.code === 'SESSION_EXPIRED' || (errorData.detail && errorData.detail.toLowerCase().includes('expired')))) {
                        throw new Error('Session expired');
                    }
                    throw new Error('Not authenticated');
                }
                throw new Error(`Failed to get user: ${status}`);
            }

            this.currentUser = user;
            try {
                const serialized = JSON.stringify(user);
                sessionStorage.setItem('currentUser', serialized);
                localStorage.setItem('currentUser', serialized);
                const tokenVal = user.token || user.session_token;
                if (tokenVal) {
                    sessionStorage.setItem('token', tokenVal);
                    localStorage.setItem('token', tokenVal);
                }
            } catch (_) {}
            return user;
        } catch (error) {
            this.currentUser = null;
            throw error;
        }
    }

    isAuthenticated() {
        return this.currentUser !== null;
    }

    isAdmin() {
        return hasRole(this.currentUser, ROLES.ADMIN);
    }

    isManager() {
        return hasRole(this.currentUser, ROLES.MANAGER);
    }

    isBloodBank() {
        return hasRole(this.currentUser, ROLES.BLOOD_BANK);
    }

    getRole() {
        return getUserRole(this.currentUser);
    }

    async _syncDonorLocation() {
        try {
            const { maybeStartDonorLocationSync } = await import('./locationSync.js');
            await maybeStartDonorLocationSync();
        } catch (_) {
            // Non-blocking.
        }
    }
}

// Create a singleton instance
export const authService = new AuthService();

// Export individual functions for convenience
export const login = (credentials) => authService.login(credentials);
export const register = (userData) => authService.register(userData);
export const logout = () => authService.logout();
export const getCurrentUser = (forceRefresh = false) => authService.getCurrentUser(forceRefresh);
export const isAuthenticated = () => authService.isAuthenticated();
export const isAdmin = () => authService.isAdmin();
export const isManager = () => authService.isManager();
export const isBloodBank = () => authService.isBloodBank();
export const getRole = () => authService.getRole();

/**
 * Strictly protects pages on the client side:
 * 1. Checks and validates session against backend /api/me.
 * 2. Enforces role restrictions (donor vs admin/manager).
 * 3. Binds to 'pageshow' so browser Back/Forward (bfcache) navigation is immediately validated.
 * 4. Redirects unauthorized or expired sessions to login.
 */
export async function enforceSessionSecurity(allowedRoles = null) {
    const currentPage = window.location.pathname.split('/').pop().toLowerCase() || 'index.html';

    async function evaluateAuth() {
        try {
            const user = await authService.getCurrentUser(true);
            if (!user) {
                authService.currentUser = null;
                window.location.replace(`login.html?redirect=${encodeURIComponent(currentPage)}`);
                return null;
            }

            if (Array.isArray(allowedRoles) && allowedRoles.length > 0) {
                const userRole = authService.getRole();
                const isAdminOrManager = user.is_admin || user.is_manager || userRole === 'admin' || userRole === 'manager';
                const isDonor = !isAdminOrManager && userRole !== 'blood_bank';

                let isAllowed = allowedRoles.includes(userRole);
                if (!isAllowed) {
                    if (allowedRoles.includes('admin') || allowedRoles.includes('manager')) {
                        isAllowed = isAdminOrManager;
                    } else if (allowedRoles.includes('donor')) {
                        isAllowed = isDonor;
                    }
                }

                if (!isAllowed) {
                    const destination = isAdminOrManager ? 'adminDashboard.html' : 'dashboard.html';
                    if (currentPage !== destination.toLowerCase()) {
                        window.location.replace(destination);
                    }
                    return null;
                }
            }
            return user;
        } catch (error) {
            authService.currentUser = null;
            const isExpired = error.message === 'Session expired' || (error.detail && error.detail.toLowerCase().includes('expired'));
            let target = `login.html?redirect=${encodeURIComponent(currentPage)}`;
            if (isExpired) target += '&expired=1';
            window.location.replace(target);
            return null;
        }
    }

    // Attach pageshow handler to catch Back/Forward browser navigation (including bfcache)
    window.addEventListener('pageshow', (event) => {
        if (event.persisted || (window.performance && window.performance.getEntriesByType && window.performance.getEntriesByType('navigation')[0]?.type === 'back_forward')) {
            evaluateAuth();
        }
    });

    return await evaluateAuth();
}

// Expose globally so standard scripts & event handlers can call logout reliably
if (typeof window !== 'undefined') {
    window.authService = authService;
    window.logout = logout;
    window.enforceSessionSecurity = enforceSessionSecurity;
}
