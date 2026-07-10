// findDonor.js
// Interactive donor search with live GPS-based proximity filtering.

import { donorSearchApi, geoApi } from './api.js';
import { getBrowserLocation } from './utils.js';

const elements = {
    form: document.getElementById('donor-filter-form'),
    bloodType: document.getElementById('filter-blood-type'),
    city: document.getElementById('filter-city'),
    hospital: document.getElementById('filter-hospital'),
    radius: document.getElementById('filter-radius'),
    resultsTbody: document.getElementById('donor-results-body'),
    status: document.getElementById('results-status'),
    locationStatus: document.getElementById('location-status'),
    locationPanel: document.getElementById('location-panel'),
    refreshLocationBtn: document.getElementById('refresh-location-btn'),
    distanceColHeader: document.getElementById('distance-col-header'),
};

let DONORS_CACHE = [];
const GEO = { lat: null, lng: null, accuracy: null, ready: false };

function safeString(value) {
    return String(value ?? '').trim();
}

function includesInsensitive(haystack, needle) {
    const h = safeString(haystack).toLowerCase();
    const n = safeString(needle).toLowerCase();
    if (!n) return true;
    return h.includes(n);
}

function getRadiusKm() {
    const raw = parseFloat(elements.radius?.value);
    return Number.isFinite(raw) && raw > 0 ? raw : 3;
}

function setLocationStatus(message, state = '') {
    if (!elements.locationStatus) return;
    elements.locationStatus.textContent = message;
    if (elements.locationPanel) {
        elements.locationPanel.dataset.state = state;
    }
}

function formatDistance(km) {
    if (km == null || !Number.isFinite(Number(km))) return '—';
    const value = Number(km);
    return value < 1 ? `${Math.round(value * 1000)} m` : `${value.toFixed(1)} km`;
}

function renderLoading() {
    if (!elements.resultsTbody) return;
    elements.resultsTbody.innerHTML = '<tr><td colspan="6">Loading donors...</td></tr>';
}

function renderEmpty() {
    if (!elements.resultsTbody) return;
    const liveHint = GEO.ready
        ? 'No live donors found nearby. Only donors sharing live GPS (within the last 12 hours) appear in results.'
        : 'No donors found. Try adjusting the filters.';
    elements.resultsTbody.innerHTML = `<tr><td colspan="6">${liveHint}</td></tr>`;
}

function updateStatus(count) {
    if (!elements.status) return;
    const radiusText = GEO.ready ? ` within ${getRadiusKm()} km` : '';
    elements.status.textContent = `${count} result${count === 1 ? '' : 's'} found${radiusText}`;
    elements.status.classList.remove('visually-hidden');
}

function buildSearchParams() {
    const params = {
        blood_type: elements.bloodType?.value || '',
        city: elements.city?.value || '',
        hospital: elements.hospital?.value || '',
        radius_km: getRadiusKm(),
    };
    if (GEO.lat != null && GEO.lng != null) {
        params.lat = GEO.lat;
        params.lng = GEO.lng;
    }
    return params;
}

function renderResults(items) {
    const tbody = elements.resultsTbody;
    if (!tbody) return;
    tbody.innerHTML = '';

    const showDistance = GEO.ready;
    if (elements.distanceColHeader) {
        elements.distanceColHeader.style.display = showDistance ? '' : 'none';
    }

    if (!Array.isArray(items) || items.length === 0) {
        renderEmpty();
        updateStatus(0);
        return;
    }

    items.forEach((donor) => {
        const row = document.createElement('tr');
        const name = safeString(donor.full_name) || '—';
        const bloodType = safeString(donor.blood_type) || '—';
        const city = safeString(donor.city) || '—';
        const hospital = safeString(donor.address) || '—';
        const email = safeString(donor.email);
        const distanceCell = showDistance
            ? `<td class="distance-col">${formatDistance(donor.distance_km)}</td>`
            : '<td class="distance-col" style="display:none"></td>';

        let contactHtml = '';
        if (email) {
            contactHtml = `
                <div class="contact-buttons">
                    <a href="mailto:${email}" class="btn btn-sm btn-outline-primary" title="Email donor">
                        <i class="fas fa-envelope" aria-hidden="true"></i> Email
                    </a>
                    <button class="btn btn-sm btn-outline-info get-info-btn" data-donor-id="${donor.id}" title="Get donor information via email">
                        <i class="fas fa-info-circle" aria-hidden="true"></i> Get Info
                    </button>
                </div>`;
        }

        row.innerHTML = `
            <td>${name}</td>
            <td>${bloodType}</td>
            <td>${city}</td>
            <td>${hospital}</td>
            ${distanceCell}
            <td>${contactHtml || '—'}</td>
        `;
        tbody.appendChild(row);
    });

    updateStatus(items.length);
}

async function syncLocationToServer() {
    if (GEO.lat == null || GEO.lng == null) return;
    try {
        await geoApi.updateLocation({
            latitude: GEO.lat,
            longitude: GEO.lng,
            accuracy_m: GEO.accuracy,
        });
    } catch (_) {
        // Non-blocking: search still works with live GPS even if sync fails.
    }
}

async function acquireLocation({ silent = false } = {}) {
    if (!silent) {
        setLocationStatus('Detecting your location…', 'loading');
        if (elements.refreshLocationBtn) elements.refreshLocationBtn.disabled = true;
    }

    try {
        const coords = await getBrowserLocation({ timeout: 12000, maximumAge: 0 });
        GEO.lat = coords.latitude;
        GEO.lng = coords.longitude;
        GEO.accuracy = coords.accuracy ?? null;
        GEO.ready = true;

        const accuracyText = GEO.accuracy
            ? ` (±${Math.round(GEO.accuracy)} m)`
            : '';
        setLocationStatus(
            `Using live GPS: ${GEO.lat.toFixed(5)}, ${GEO.lng.toFixed(5)}${accuracyText}`,
            'ready'
        );

        await syncLocationToServer();
        return true;
    } catch (err) {
        GEO.ready = false;
        const message = err?.message || 'Unable to get location';
        setLocationStatus(
            `GPS unavailable (${message}). Enable location access or search without proximity.`,
            'error'
        );
        return false;
    } finally {
        if (elements.refreshLocationBtn) elements.refreshLocationBtn.disabled = false;
    }
}

async function searchDonors() {
    renderLoading();
    try {
        const list = await donorSearchApi.search(buildSearchParams());
        DONORS_CACHE = Array.isArray(list) ? list : [];
        renderResults(DONORS_CACHE);
    } catch (err) {
        console.error('Search failed:', err);
        const message = String(err?.message || '').toLowerCase();
        if (message.includes('not authenticated') || message.includes('forbidden')) {
            window.location.href = 'login.html';
            return;
        }
        if (elements.resultsTbody) {
            elements.resultsTbody.innerHTML = '<tr><td colspan="6">Search failed. Please try again.</td></tr>';
        }
    }
}

async function loadDonors() {
    await searchDonors();
}

function handleGetInfoButtonClick(event) {
    const button = event.target.closest('.get-info-btn');
    if (!button) return;

    const donorId = button.dataset.donorId;
    if (!donorId) return;

    const originalText = button.innerHTML;
    const originalWidth = button.offsetWidth;

    button.disabled = true;
    button.innerHTML = '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span> Sending...';
    button.style.width = `${originalWidth}px`;

    donorSearchApi.requestDonorInfo(donorId)
        .then(() => {
            button.innerHTML = '<i class="fas fa-check"></i> Sent!';
            button.classList.remove('btn-outline-info');
            button.classList.add('btn-success');
            setTimeout(() => {
                button.innerHTML = originalText;
                button.classList.remove('btn-success');
                button.classList.add('btn-outline-info');
                button.disabled = false;
            }, 3000);
        })
        .catch((error) => {
            console.error('Failed to request donor info:', error);
            button.innerHTML = '<i class="fas fa-exclamation-triangle"></i> Failed';
            button.classList.remove('btn-outline-info');
            button.classList.add('btn-danger');
            setTimeout(() => {
                button.innerHTML = originalText;
                button.classList.remove('btn-danger');
                button.classList.add('btn-outline-info');
                button.disabled = false;
            }, 3000);
        });
}

function attachEvents() {
    if (elements.form) {
        elements.form.addEventListener('submit', async (e) => {
            e.preventDefault();
            await acquireLocation({ silent: true });
            await searchDonors();
        });

        elements.form.addEventListener('reset', () => {
            setTimeout(() => renderResults(DONORS_CACHE), 0);
        });
    }

    if (elements.radius) {
        elements.radius.addEventListener('change', () => {
            if (GEO.ready) searchDonors();
        });
    }

    if (elements.refreshLocationBtn) {
        elements.refreshLocationBtn.addEventListener('click', async () => {
            await acquireLocation();
            await searchDonors();
        });
    }

    document.addEventListener('click', handleGetInfoButtonClick);
}

document.addEventListener('DOMContentLoaded', async () => {
    attachEvents();
    try {
        const { authService } = await import('./auth.js');
        await authService.initPromise;
    } catch (_) {}
    await acquireLocation();
    await loadDonors();
});
