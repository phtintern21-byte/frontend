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
    if (sessionStorage.getItem('currentUser')) {
        window.location.href = '/dashboard.html';
    }
}

export function redirectToLogin() {
    if (!sessionStorage.getItem('currentUser')) {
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

    const defaultOptions = { enableHighAccuracy: true, timeout: 7000, maximumAge: 30000 };
    const settings = { ...defaultOptions, ...options };

    const getPos = (opts) => new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                const { latitude, longitude, accuracy } = pos.coords;
                resolve({ latitude, longitude, accuracy });
            },
            (err) => reject(err),
            opts
        );
    });

    try {
        return await getPos(settings);
    } catch (err) {
        // Retry with network/Wi-Fi accuracy on desktop devices where high-accuracy GPS fails or times out
        if (err?.code !== 1 && settings.enableHighAccuracy !== false) {
            try {
                return await getPos({
                    enableHighAccuracy: false,
                    timeout: Math.max(settings.timeout || 8000, 8000),
                    maximumAge: 300000,
                });
            } catch (fallbackErr) {
                err = fallbackErr;
            }
        }
        let msg = err?.message || 'Unable to get location';
        if (err?.code === 1) {
            msg = 'Location permission denied. Allow location in your browser address bar settings.';
        } else if (err?.code === 2) {
            msg = 'Location unavailable. Check that Windows/device Location Services are enabled.';
        } else if (err?.code === 3) {
            msg = 'Location request timed out. Please try again.';
        }
        const error = new Error(msg);
        error.code = err?.code;
        throw error;
    }
}

// Password visibility toggle helper
export function initPasswordToggles(container = document) {
    const toggleBtns = container.querySelectorAll('.password-toggle-btn');
    toggleBtns.forEach((btn) => {
        if (btn.dataset.toggleInitialized === 'true') return;
        btn.dataset.toggleInitialized = 'true';

        btn.addEventListener('click', (e) => {
            e.preventDefault();
            const wrapper = btn.closest('.password-input-wrapper');
            if (!wrapper) return;
            const input = wrapper.querySelector('input');
            const icon = btn.querySelector('i');
            if (!input) return;

            if (input.type === 'password') {
                input.type = 'text';
                if (icon) {
                    icon.classList.remove('fa-eye');
                    icon.classList.add('fa-eye-slash');
                }
                btn.setAttribute('aria-label', 'Hide password');
            } else {
                input.type = 'password';
                if (icon) {
                    icon.classList.remove('fa-eye-slash');
                    icon.classList.add('fa-eye');
                }
                btn.setAttribute('aria-label', 'Show password');
            }
        });
    });
}

// Live location detector and display helper
export async function detectAndDisplayLiveLocation(elements = {}) {
    const { statusTextEl, statusBoxEl, addrEl, cityEl, stateEl, postalEl, latEl, lngEl } = elements;
    try {
        if (statusTextEl) {
            statusTextEl.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Detecting live GPS coordinates...';
        }
        const coords = await getBrowserLocation({ timeout: 10000 });
        if (latEl) latEl.value = coords.latitude;
        if (lngEl) lngEl.value = coords.longitude;

        let locationLabel = `Live GPS: ${coords.latitude.toFixed(4)}°, ${coords.longitude.toFixed(4)}°`;

        // Reverse geocoding for human-readable city/state autofill
        try {
            const resp = await fetch(
                `https://nominatim.openstreetmap.org/reverse?format=json&lat=${coords.latitude}&lon=${coords.longitude}&zoom=18&addressdetails=1`,
                { headers: { 'Accept': 'application/json' } }
            );
            if (resp.ok) {
                const data = await resp.json();
                const addr = data.address || {};
                const city = addr.city || addr.town || addr.village || addr.county || '';
                const state = addr.state || '';
                const postcode = addr.postcode || '';
                const street = [addr.road, addr.neighbourhood || addr.quarter, addr.suburb].filter(Boolean).join(', ');

                if (cityEl && !cityEl.value && city) cityEl.value = city;
                if (stateEl && !stateEl.value && state) stateEl.value = state;
                if (postalEl && !postalEl.value && postcode) postalEl.value = postcode;
                if (addrEl && !addrEl.value && street) addrEl.value = street;

                if (city) {
                    locationLabel = `${city}${state ? ', ' + state : ''} (${coords.latitude.toFixed(4)}°, ${coords.longitude.toFixed(4)}°)`;
                }
            }
        } catch (_) {}

        if (statusBoxEl) statusBoxEl.classList.add('location-success');
        if (statusTextEl) {
            statusTextEl.innerHTML = `<strong>Live Location:</strong> ${locationLabel}`;
        }
        return { ...coords, locationLabel };
    } catch (err) {
        if (statusBoxEl) statusBoxEl.classList.remove('location-success');
        if (statusTextEl) {
            statusTextEl.innerHTML = `<span style="color: #c81e2b;"><i class="fas fa-location-crosshairs"></i> Location unavailable (${err.message || 'GPS offline'}). You can type your address manually.</span>`;
        }
        return null;
    }
}


