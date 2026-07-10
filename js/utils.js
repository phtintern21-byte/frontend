// Utility functions for the frontend

export function showMessage(message, type = 'success') {
    // Remove any existing messages
    const existingMessage = document.querySelector('.message');
    if (existingMessage) {
        existingMessage.remove();
    }
    
    // Create message element
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${type}`;
    messageDiv.textContent = message;
    messageDiv.setAttribute('role', type === 'error' ? 'alert' : 'status');

    // Ensure it's visible even with fixed navbar
    Object.assign(messageDiv.style, {
        position: 'fixed',
        top: '80px', // below fixed navbar
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: '2000',
        background: type === 'error' ? '#f8d7da' : '#d1e7dd',
        color: type === 'error' ? '#842029' : '#0f5132',
        border: '1px solid ' + (type === 'error' ? '#f5c2c7' : '#badbcc'),
        padding: '12px 16px',
        borderRadius: '6px',
        boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
    });
    
    // Insert right after the fixed navbar if present
    const nav = document.querySelector('.navbar');
    if (nav && nav.parentNode) {
        nav.parentNode.insertBefore(messageDiv, nav.nextSibling);
    } else {
        document.body.prepend(messageDiv);
    }
    
    // Auto-remove after 5 seconds
    setTimeout(() => {
        messageDiv.remove();
    }, 5000);
}

export function showError(message) {
    showMessage(message, 'error');
}

export function setLoading(button, isLoading) {
    if (button) {
        button.disabled = isLoading;
        // Store original text once
        if (!button.getAttribute('data-original-text')) {
            button.setAttribute('data-original-text', button.innerHTML);
        }
        if (isLoading) {
            button.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing...';
        } else {
            button.innerHTML = button.getAttribute('data-original-text') || button.innerHTML;
        }
    }
}

export function validateEmail(email) {
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return re.test(String(email).toLowerCase());
}

export function validatePhone(phone) {
    const re = /^[0-9]{10,15}$/;
    return re.test(phone);
}

export function redirectIfAuthenticated() {
    if (document.cookie.includes('session_token')) {
        window.location.href = '/dashboard.html';
    }
}

export function redirectToLogin() {
    if (!document.cookie.includes('session_token')) {
        window.location.href = '/login.html';
    }
}

// Get user's current location using the HTML5 Geolocation API
// Returns a Promise that resolves to { latitude, longitude, accuracy }
export async function getBrowserLocation(options = {}) {
    const isSecure = (window.location.protocol === 'https:') ||
        ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);

    if (!isSecure) {
        throw new Error('Geolocation requires HTTPS or localhost');
    }

    if (!('geolocation' in navigator)) {
        throw new Error('Geolocation not supported');
    }

    const defaultOptions = { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 };
    const settings = { ...defaultOptions, ...options };

    return new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                const { latitude, longitude, accuracy } = pos.coords;
                resolve({ latitude, longitude, accuracy });
            },
            (err) => {
                reject(new Error(err?.message || 'Unable to get location'));
            },
            settings
        );
    });
}
