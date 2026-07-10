import { showError, showMessage } from './utils.js';
import { getUserRole, hasRole, ROLES } from './roles.js';

class AuthService {
    constructor() {
        this.currentUser = null;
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
            const user = await this.getCurrentUser();
            this.currentUser = user;
            return user;
        } catch (error) {
            this.currentUser = null;
            throw error;
        }
    }

    async login(credentials) {
        try {
            const response = await fetch('/api/login', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                credentials: 'include',
                body: JSON.stringify(credentials)
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.detail || 'Login failed');
            }

            const user = await response.json();
            this.currentUser = user;
            
            // Store user in session storage
            sessionStorage.setItem('currentUser', JSON.stringify(user));
            await this._syncDonorLocation();
            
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

            const response = await fetch('/api/register', {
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

            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.detail || 'Registration failed');
            }

            const user = await response.json();
            this.currentUser = user;
            return user;
        } catch (error) {
            console.error('Registration error:', error);
            throw error;
        }
    }

    async logout() {
        try {
            const { stopDonorLocationSync } = await import('./locationSync.js');
            stopDonorLocationSync();

            await fetch('/api/logout', {
                method: 'POST',
                credentials: 'include'
            });
            
            this.currentUser = null;
            sessionStorage.removeItem('currentUser');
            
            // Redirect to login page
            window.location.href = '/login.html';
        } catch (error) {
            console.error('Logout error:', error);
            throw error;
        }
    }

    async getCurrentUser() {
        if (this.currentUser) {
            return this.currentUser;
        }

        try {
            const response = await fetch('/api/me', {
                credentials: 'include',
            });

            if (!response.ok) {
                this.currentUser = null;
                sessionStorage.removeItem('currentUser');
                if (response.status === 401) {
                    throw new Error('Not authenticated');
                }
                throw new Error(`Failed to get user: ${response.status}`);
            }

            const user = await response.json();
            this.currentUser = user;
            sessionStorage.setItem('currentUser', JSON.stringify(user));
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
export const getCurrentUser = () => authService.getCurrentUser();
export const isAuthenticated = () => authService.isAuthenticated();
export const isAdmin = () => authService.isAdmin();
export const isManager = () => authService.isManager();
export const isBloodBank = () => authService.isBloodBank();
export const getRole = () => authService.getRole();
