import { getBrowserLocation } from './utils.js';
import { authService, getCurrentUser } from './auth.js';
import { geoApi } from './api.js';
import { getUserRole, ROLES } from './roles.js';
import {
    maybeStartDonorLocationSync,
    stopDonorLocationSync,
    isDonorLocationSyncActive,
    getLastLocationError,
} from './locationSync.js';

const DEFAULT_LOCATION = {
    lat: 12.897428,
    lng: 77.557383,
    label: 'ISRO Layout, Bengaluru, Karnataka',
};

let map = null;
let marker = null;
let circle = null;
let primaryTiles = null;
let fallbackApplied = false;
let lastGeoKey = null;
let resolvedLabel = null;

function formatCoords(lat, lng) {
    const latDir = lat >= 0 ? 'N' : 'S';
    const lngDir = lng >= 0 ? 'E' : 'W';
    return `${Math.abs(lat).toFixed(4)}° ${latDir}, ${Math.abs(lng).toFixed(4)}° ${lngDir}`;
}

async function reverseGeocode(lat, lng) {
    const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
    if (key === lastGeoKey && resolvedLabel) return resolvedLabel;
    lastGeoKey = key;

    try {
        const resp = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=16&addressdetails=1`,
            { headers: { Accept: 'application/json' } }
        );
        if (!resp.ok) return null;
        const data = await resp.json();
        const addr = data?.address || {};
        const city = addr.city || addr.town || addr.village || addr.county || '';
        const state = addr.state || '';
        const area = addr.neighbourhood || addr.quarter || addr.suburb || addr.road || '';
        const label = [area && area !== city ? area : '', city, state].filter(Boolean).join(', ');
        if (label) {
            resolvedLabel = label;
            return label;
        }
    } catch (_) {}
    return null;
}

function renderMap(lat, lng, accuracy = null, label = null) {
    const container = document.getElementById('codeRedLiveMap');
    if (!container) return;
    if (typeof L === 'undefined') {
        setTimeout(() => renderMap(lat, lng, accuracy, label), 350);
        return;
    }

    if (!map) {
        map = L.map('codeRedLiveMap', {
            zoomControl: true,
            attributionControl: false,
        }).setView([lat, lng], 15);

        primaryTiles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
        }).addTo(map);

        primaryTiles.on('tileerror', () => {
            if (fallbackApplied || !map) return;
            fallbackApplied = true;
            try {
                map.removeLayer(primaryTiles);
            } catch (_) {}
            L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png', {
                maxZoom: 19,
            }).addTo(map);
        });

        if (typeof ResizeObserver !== 'undefined') {
            new ResizeObserver(() => {
                if (map) map.invalidateSize();
            }).observe(container);
        }
    } else {
        map.setView([lat, lng], 15);
    }

    const icon = L.divIcon({
        className: 'codered-map-pin',
        html: '<div class="cr-pin-marker"><i class="fas fa-heart"></i><div class="cr-pin-pulse"></div></div>',
        iconSize: [34, 34],
        iconAnchor: [17, 34],
    });

    const displayLabel = label || resolvedLabel || formatCoords(lat, lng);
    const popupHtml = `<strong>Live Location</strong><br>${displayLabel}`;

    if (marker) {
        marker.setLatLng([lat, lng]).bindPopup(popupHtml);
    } else {
        marker = L.marker([lat, lng], { icon }).addTo(map).bindPopup(popupHtml);
    }

    const radius = accuracy ? Math.min(Math.max(Math.round(accuracy), 30), 2000) : 120;
    if (circle) {
        circle.setLatLng([lat, lng]);
        circle.setRadius(radius);
    } else {
        circle = L.circle([lat, lng], {
            radius,
            color: '#B3263A',
            fillColor: '#B3263A',
            fillOpacity: 0.14,
            weight: 1.5,
        }).addTo(map);
    }

    setTimeout(() => {
        if (map) map.invalidateSize();
    }, 150);
}

function updateUI({ lat, lng, accuracy = null, label = null, status = '', state = 'ready', badge = 'Live Location' }) {
    const coordsEl = document.getElementById('codeRedCoords');
    const cityEl = document.getElementById('codeRedCity');
    const syncEl = document.getElementById('codeRedSyncStatus');
    const msgEl = document.getElementById('codeRedLocMessage');
    const badgeEl = document.getElementById('codeRedLocBadge');
    const badgeTextEl = document.getElementById('codeRedLocBadgeText');
    const detectBtn = document.getElementById('codeRedDetectLocationBtn');
    const stopBtn = document.getElementById('codeRedStopLocationBtn');

    if (coordsEl && lat != null && lng != null) {
        coordsEl.textContent = formatCoords(lat, lng);
    }
    if (cityEl) {
        cityEl.textContent = label || resolvedLabel || DEFAULT_LOCATION.label;
    }
    if (syncEl) {
        syncEl.textContent = accuracy ? `GPS (±${Math.round(accuracy)}m)` : (state === 'active' ? 'Live GPS Active' : 'Saved Location');
    }
    if (msgEl && status) {
        msgEl.textContent = status;
    }
    if (badgeEl) {
        badgeEl.className = `cr-loc-badge ${state}`;
    }
    if (badgeTextEl) {
        badgeTextEl.textContent = badge;
    }

    const syncing = isDonorLocationSyncActive();
    if (stopBtn) {
        stopBtn.style.display = syncing ? 'inline-flex' : 'none';
    }
    if (detectBtn) {
        detectBtn.innerHTML = syncing
            ? '<i class="fas fa-sync-alt"></i> Refresh Live GPS'
            : '<i class="fas fa-location-arrow"></i> Enable Live Location';
    }

    if (lat != null && lng != null) {
        renderMap(lat, lng, accuracy, label);
    }
}

async function detectAndApplyLocation({ userInitiated = false } = {}) {
    const detectBtn = document.getElementById('codeRedDetectLocationBtn');
    if (detectBtn && userInitiated) detectBtn.disabled = true;

    try {
        const user = authService.currentUser;
        if (user && getUserRole(user) === ROLES.DONOR) {
            const started = await maybeStartDonorLocationSync({ force: userInitiated, userInitiated });
            if (started && authService.currentUser?.latitude != null) {
                const lat = parseFloat(authService.currentUser.latitude);
                const lng = parseFloat(authService.currentUser.longitude);
                const label = await reverseGeocode(lat, lng);
                updateUI({
                    lat,
                    lng,
                    label,
                    state: 'active',
                    badge: 'Live GPS Active',
                    status: 'Live GPS tracking is active and saved to your donor profile.',
                });
                return true;
            }
            const errMsg = getLastLocationError();
            if (errMsg) {
                updateUI({
                    lat: user.latitude != null ? parseFloat(user.latitude) : DEFAULT_LOCATION.lat,
                    lng: user.longitude != null ? parseFloat(user.longitude) : DEFAULT_LOCATION.lng,
                    label: resolvedLabel || (user.address ? `${user.address}${user.city ? ', ' + user.city : ''}` : DEFAULT_LOCATION.label),
                    state: 'error',
                    badge: 'GPS Notice',
                    status: errMsg,
                });
            }
            return false;
        }

        const coords = await getBrowserLocation({ timeout: 8000, maximumAge: userInitiated ? 0 : 60000 });
        const label = await reverseGeocode(coords.latitude, coords.longitude);
        updateUI({
            lat: coords.latitude,
            lng: coords.longitude,
            accuracy: coords.accuracy,
            label,
            state: 'active',
            badge: 'Live GPS Active',
            status: 'Showing your live browser GPS location.',
        });

        if (user) {
            geoApi.updateLocation({
                latitude: coords.latitude,
                longitude: coords.longitude,
                accuracy_m: coords.accuracy,
                active: true,
            }).catch(() => {});
        }
        return true;
    } catch (err) {
        const current = authService.currentUser;
        const lat = current?.latitude != null ? parseFloat(current.latitude) : DEFAULT_LOCATION.lat;
        const lng = current?.longitude != null ? parseFloat(current.longitude) : DEFAULT_LOCATION.lng;
        updateUI({
            lat,
            lng,
            label: resolvedLabel || (current?.address ? `${current.address}${current.city ? ', ' + current.city : ''}` : DEFAULT_LOCATION.label),
            state: 'paused',
            badge: 'Saved Location',
            status: err?.message || 'Showing saved area location. Allow browser location access to track live GPS.',
        });
        return false;
    } finally {
        if (detectBtn) detectBtn.disabled = false;
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    let initialLat = DEFAULT_LOCATION.lat;
    let initialLng = DEFAULT_LOCATION.lng;
    let initialLabel = DEFAULT_LOCATION.label;

    try {
        const user = await getCurrentUser(true).catch(() => null);
        if (user?.latitude != null && user?.longitude != null) {
            initialLat = parseFloat(user.latitude);
            initialLng = parseFloat(user.longitude);
            const addrParts = [user.address, user.city, user.state].filter(Boolean);
            if (addrParts.length > 0) initialLabel = addrParts.join(', ');
        }
    } catch (_) {}

    updateUI({
        lat: initialLat,
        lng: initialLng,
        label: initialLabel,
        state: 'ready',
        badge: 'Location Ready',
        status: 'Detecting live GPS location…',
    });

    const liveLabel = await reverseGeocode(initialLat, initialLng);
    if (liveLabel) {
        updateUI({
            lat: initialLat,
            lng: initialLng,
            label: liveLabel,
            state: isDonorLocationSyncActive() ? 'active' : 'ready',
            badge: isDonorLocationSyncActive() ? 'Live GPS Active' : 'Location Ready',
        });
    }

    const detectBtn = document.getElementById('codeRedDetectLocationBtn');
    const stopBtn = document.getElementById('codeRedStopLocationBtn');

    if (detectBtn) {
        detectBtn.addEventListener('click', () => {
            detectAndApplyLocation({ userInitiated: true });
        });
    }

    if (stopBtn) {
        stopBtn.addEventListener('click', async () => {
            await stopDonorLocationSync({ persistPause: true, notifyServer: true });
            updateUI({
                lat: authService.currentUser?.latitude != null ? parseFloat(authService.currentUser.latitude) : initialLat,
                lng: authService.currentUser?.longitude != null ? parseFloat(authService.currentUser.longitude) : initialLng,
                label: resolvedLabel || initialLabel,
                state: 'paused',
                badge: 'Sharing Paused',
                status: 'Live location sharing paused. Click Enable Live Location to resume.',
            });
        });
    }

    window.addEventListener('codered:location-updated', async (e) => {
        const d = e.detail || {};
        if (d.latitude != null && d.longitude != null) {
            const label = d.areaLabel || (await reverseGeocode(d.latitude, d.longitude));
            updateUI({
                lat: parseFloat(d.latitude),
                lng: parseFloat(d.longitude),
                accuracy: d.accuracy,
                label,
                state: 'active',
                badge: 'Live GPS Active',
                status: 'Live GPS coordinates synced.',
            });
        } else if (d.error) {
            updateUI({
                lat: initialLat,
                lng: initialLng,
                label: resolvedLabel || initialLabel,
                state: 'error',
                badge: d.errorCode === 1 ? 'Permission Denied' : 'GPS Notice',
                status: d.error,
            });
        }
    });

    await detectAndApplyLocation({ userInitiated: false });
});
