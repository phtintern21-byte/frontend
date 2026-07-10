import { showError, showMessage, setLoading, validateEmail } from './utils.js';
import { login, isAuthenticated, authService } from './auth.js';
import { getDashboardPath, getUserRole } from './roles.js';

document.addEventListener('DOMContentLoaded', async () => {
    // Wait for the auth service to initialize
    await authService.initPromise;

    // Redirect if already logged in
    if (isAuthenticated()) {
        window.location.href = getDashboardPath(authService.currentUser);
        return;
    }

    const form = document.getElementById('loginForm');
    if (!form) return;

    form.addEventListener('submit', handleLogin);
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
        
        showMessage('Login successful! Redirecting...', 'success');
        
        // Redirect after a short delay
        setTimeout(() => {
            window.location.href = getDashboardPath(user);
        }, 1000);
        
    } catch (error) {
        console.error('Login error:', error);
        showError(error.message || 'Login failed. Please check your credentials and try again.');
    } finally {
        setLoading(submitBtn, false);
    }
}
