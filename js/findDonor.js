// findDonor.js
// Interactive donor search with live GPS-based proximity filtering.

import { donorSearchApi, geoApi } from './api.js';
import { getBrowserLocation } from './utils.js';
import { getUserRole, ROLES } from './roles.js';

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

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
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
    elements.resultsTbody.innerHTML = '<tr><td colspan="6" style="text-align: center; padding: 2rem; color: #64748b;"><i class="fas fa-spinner fa-spin" style="margin-right: 0.5rem;"></i> Loading donors...</td></tr>';
}

function renderEmpty() {
    if (!elements.resultsTbody) return;
    elements.resultsTbody.innerHTML = `<tr><td colspan="6" style="text-align: center; padding: 2.5rem 1rem; color: #64748b;">
        <i class="fas fa-search-location" style="font-size: 2rem; color: #cbd5e1; margin-bottom: 0.75rem; display: block;"></i>
        No matching donors found. Try adjusting the blood group, city or search radius.
    </td></tr>`;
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
        const name = escapeHtml(safeString(donor.full_name) || 'Lifesaver');
        const bloodType = escapeHtml(safeString(donor.blood_type) || '—');

        // 1. City / State formatting
        const rawCity = safeString(donor.city);
        const rawState = safeString(donor.state);
        const isLive = Boolean(donor.is_live_location);

        let cityHtml = '';
        if (rawCity && rawState && !rawCity.toLowerCase().includes(rawState.toLowerCase())) {
            cityHtml = `<strong>${escapeHtml(rawCity)}</strong><div style="font-size:0.78rem; color:#64748b;">${escapeHtml(rawState)}</div>`;
        } else if (rawCity) {
            cityHtml = `<strong>${escapeHtml(rawCity)}</strong>`;
        } else if (rawState) {
            cityHtml = `<strong>${escapeHtml(rawState)}</strong>`;
        } else if (isLive) {
            cityHtml = `<strong><i class="fas fa-satellite-dish" style="color:#16a34a;"></i> Live GPS</strong><div style="font-size:0.78rem; color:#16a34a;">Sharing active</div>`;
        } else {
            cityHtml = '<span class="text-muted">Not specified</span>';
        }

        // 2. Area / Hospital / Location formatting
        const rawArea = safeString(donor.area);
        const rawAddress = safeString(donor.address);
        const rawLocation = safeString(donor.location);
        const locType = donor.location_type || (isLive ? 'live' : ((rawCity || rawAddress || rawArea || rawLocation) ? 'registered' : 'unavailable'));

        let badgeHtml = '';
        if (isLive) {
            badgeHtml = '<span class="donor-loc-badge badge-live" title="Live location active (GPS updated within 12h)"><i class="fas fa-satellite-dish"></i> Live GPS</span>';
        } else if (locType === 'registered' || rawLocation || rawArea || rawAddress || rawCity || rawState) {
            badgeHtml = '<span class="donor-loc-badge badge-registered" title="Saved registered profile location"><i class="fas fa-map-pin"></i> Registered</span>';
        }

        // Determine specific distinct area / street / landmark
        let distinctArea = '';
        if (rawArea && (!rawCity || rawArea.toLowerCase() !== rawCity.toLowerCase())) {
            distinctArea = rawArea;
        } else if (rawAddress && (!rawCity || rawAddress.toLowerCase() !== rawCity.toLowerCase())) {
            distinctArea = rawAddress;
        }

        let areaHtml = '';
        if (distinctArea) {
            areaHtml = `<div>${escapeHtml(distinctArea)}</div>${badgeHtml}`;
        } else if (rawLocation && rawLocation !== 'Location not provided' && (!rawCity || rawLocation.toLowerCase() !== rawCity.toLowerCase())) {
            areaHtml = `<div>${escapeHtml(rawLocation)}</div>${badgeHtml}`;
        } else if (rawCity) {
            const postalSuffix = donor.postal_code ? ` (${escapeHtml(donor.postal_code)})` : '';
            areaHtml = `<div>${escapeHtml(rawCity)}${postalSuffix}</div>${badgeHtml}`;
        } else if (rawState) {
            areaHtml = `<div>${escapeHtml(rawState)}</div>${badgeHtml}`;
        } else if (isLive) {
            areaHtml = `<div>Live Location Shared</div>${badgeHtml}`;
        } else {
            areaHtml = '<span class="text-muted"><i class="fas fa-map-marker-slash" style="opacity:0.6; margin-right:0.25rem;"></i>Location not shared</span>';
        }

        // 3. Distance Cell formatting
        let distanceCell = '';
        if (showDistance) {
            if (donor.distance_km != null) {
                const distText = formatDistance(donor.distance_km);
                const subText = isLive
                    ? '<span style="color:#16a34a; font-size:0.75rem; display:block; font-weight:600;"><i class="fas fa-circle" style="font-size:0.45rem; vertical-align:middle;"></i> Live</span>'
                    : '<span style="color:#64748b; font-size:0.75rem; display:block;"><i class="fas fa-map-pin"></i> Saved</span>';
                distanceCell = `<td class="distance-col">${distText}${subText}</td>`;
            } else {
                distanceCell = '<td class="distance-col" style="color:#94a3b8; font-size:0.85rem;">—</td>';
            }
        } else {
            distanceCell = '<td class="distance-col" style="display:none"></td>';
        }

        // 4. Contact Buttons
        const email = safeString(donor.email);
        let contactHtml = '';
        if (email) {
            contactHtml = `
                <div class="contact-buttons">
                    <a href="mailto:${escapeHtml(email)}" class="btn btn-sm btn-outline-primary" title="Email donor">
                        <i class="fas fa-envelope" aria-hidden="true"></i> Email
                    </a>
                    <button class="btn btn-sm btn-outline-info get-info-btn" data-donor-id="${donor.id}" title="Get donor information via email">
                        <i class="fas fa-info-circle" aria-hidden="true"></i> Get Info
                    </button>
                </div>`;
        }

        row.innerHTML = `
            <td><strong>${name}</strong></td>
            <td><span class="blood-type-badge">${bloodType}</span></td>
            <td>${cityHtml}</td>
            <td>${areaHtml}</td>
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
        const { authService } = await import('./auth.js');
        if (!authService.currentUser || getUserRole(authService.currentUser) !== ROLES.DONOR) {
            return;
        }
        await geoApi.updateLocation({
            latitude: GEO.lat,
            longitude: GEO.lng,
            accuracy_m: GEO.accuracy,
            active: true,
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
        GEO.lat = null;
        GEO.lng = null;
        GEO.accuracy = null;
        GEO.ready = false;
        const message = err?.message || 'Unable to get location';
        setLocationStatus(
            `GPS unavailable (${message}). Enable location access or filter by city.`,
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
    const chipBtns = document.querySelectorAll('.blood-chip-btn');
    chipBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const bType = btn.dataset.type || '';
            chipBtns.forEach(b => b.classList.toggle('active', b === btn));
            if (elements.bloodType) elements.bloodType.value = bType;
            searchDonors();
        });
    });

    if (elements.bloodType) {
        elements.bloodType.addEventListener('change', () => {
            const current = elements.bloodType.value;
            chipBtns.forEach(b => b.classList.toggle('active', (b.dataset.type || '') === current));
        });
    }

    if (elements.form) {
        elements.form.addEventListener('submit', async (e) => {
            e.preventDefault();
            await acquireLocation({ silent: true });
            await searchDonors();
        });

        elements.form.addEventListener('reset', () => {
            chipBtns.forEach(b => b.classList.toggle('active', (b.dataset.type || '') === ''));
            setTimeout(() => searchDonors(), 0);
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
