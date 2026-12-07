// Keeps donor GPS live while they are logged in and the tab is visible.
import { geoApi } from './api.js';
import { authService } from './auth.js';
import { getUserRole, ROLES } from './roles.js';

const MIN_SYNC_INTERVAL_MS = 2 * 60 * 1000; // 2 minutes
const MIN_MOVE_METERS = 50;
const PAUSED_STORAGE_KEY = 'codered_location_paused';

let watchId = null;
let lastSent = { lat: null, lng: null, time: 0 };
let lastLocationError = null;
let lastAreaLabel = null;
let lastAreaCoords = { lat: null, lng: null };
let visibilityBound = false;

function isSecureOrigin() {
    return (
        window.location.protocol === 'https:' ||
        ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
    );
}

function formatGeoError(err) {
    if (err?.code === 1) {
        return 'Location permission is blocked in your browser. Click the icon left of the URL bar, set Location to Allow, and try again.';
    }
    if (err?.code === 2) {
        return 'Device location is currently unavailable. Please ensure Windows/device Location Services are turned on.';
    }
    if (err?.code === 3) {
        return 'Location detection timed out. Please try again.';
    }
    return err?.message || 'Unable to access live location.';
}

function haversineMeters(lat1, lon1, lat2, lon2) {
    const r = 6371000;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2
        + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return r * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function dispatchLocationEvent(detail) {
    window.dispatchEvent(new CustomEvent('codered:location-updated', { detail }));
}

function clearWatchOnly() {
    if (watchId != null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchId);
    }
    watchId = null;
    lastSent = { lat: null, lng: null, time: 0 };
}

async function reverseGeocodeArea(latitude, longitude) {
    if (
        lastAreaLabel &&
        lastAreaCoords.lat != null &&
        haversineMeters(lastAreaCoords.lat, lastAreaCoords.lng, latitude, longitude) < 400
    ) {
        return lastAreaLabel;
    }
    try {
        const resp = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=16&addressdetails=1`,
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
            lastAreaLabel = label;
            lastAreaCoords = { lat: latitude, lng: longitude };
        }
        return label || null;
    } catch (_) {
        return null;
    }
}

async function pushLocation(latitude, longitude, accuracy, { force = false } = {}) {
    const now = Date.now();
    const moved = lastSent.lat != null
        ? haversineMeters(lastSent.lat, lastSent.lng, latitude, longitude)
        : Infinity;
    const elapsed = now - lastSent.time;

    if (!force && elapsed < MIN_SYNC_INTERVAL_MS && moved < MIN_MOVE_METERS) {
        return false;
    }

    const result = await geoApi.updateLocation({
        latitude,
        longitude,
        accuracy_m: accuracy,
        active: true,
    });

    const updatedAt = result?.location_updated_at || new Date().toISOString();
    lastSent = { lat: latitude, lng: longitude, time: now };
    lastLocationError = null;

    if (authService.currentUser) {
        authService.currentUser.latitude = result?.latitude ?? latitude;
        authService.currentUser.longitude = result?.longitude ?? longitude;
        authService.currentUser.location_updated_at = updatedAt;
    }

    const areaLabel = await reverseGeocodeArea(
        result?.latitude ?? latitude,
        result?.longitude ?? longitude
    );

    dispatchLocationEvent({
        latitude: result?.latitude ?? latitude,
        longitude: result?.longitude ?? longitude,
        accuracy,
        areaLabel,
        location_updated_at: updatedAt,
    });
    return true;
}

function getSinglePosition(options = {}) {
    return new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            maximumAge: 30000,
            timeout: 7000,
            ...options,
        });
    });
}

async function getBestPosition({ force = false } = {}) {
    try {
        return await getSinglePosition({
            enableHighAccuracy: true,
            maximumAge: force ? 0 : 30000,
            timeout: 7000,
        });
    } catch (err) {
        if (err?.code === 1) throw err;
        return await getSinglePosition({
            enableHighAccuracy: false,
            maximumAge: force ? 60000 : 300000,
            timeout: 10000,
        });
    }
}

function onPosition(pos) {
    if (document.hidden) return;
    const { latitude, longitude, accuracy } = pos.coords;
    pushLocation(latitude, longitude, accuracy).catch(() => {
        // Silent retry on next watch event.
    });
}

function onWatchError(err) {
    const msg = formatGeoError(err);
    lastLocationError = msg;
    if (err?.code === 1) {
        clearWatchOnly();
    }
    dispatchLocationEvent({ error: msg, errorCode: err?.code || 'GEO_ERROR' });
}

function onVisibilityChange() {
    if (document.hidden || watchId == null) return;
    getBestPosition({ force: false }).then(onPosition).catch(() => {});
}

function bindVisibilityHandler() {
    if (visibilityBound) return;
    document.addEventListener('visibilitychange', onVisibilityChange);
    visibilityBound = true;
}

export function getLastLocationError() {
    return lastLocationError;
}

export function isLocationPausedByUser() {
    try {
        return sessionStorage.getItem(PAUSED_STORAGE_KEY) === '1';
    } catch (_) {
        return false;
    }
}

export async function stopDonorLocationSync({ persistPause = true, notifyServer = true } = {}) {
    clearWatchOnly();
    try {
        if (persistPause) {
            sessionStorage.setItem(PAUSED_STORAGE_KEY, '1');
        } else {
            sessionStorage.removeItem(PAUSED_STORAGE_KEY);
        }
    } catch (_) {}

    if (authService.currentUser) {
        authService.currentUser.location_updated_at = null;
    }

    if (notifyServer && authService.currentUser) {
        try {
            await geoApi.updateLocation({ active: false });
        } catch (_) {
            // Non-blocking UI stop.
        }
    }
}

export function isDonorLocationSyncActive() {
    return watchId != null;
}

export async function maybeStartDonorLocationSync({ force = false, userInitiated = false } = {}) {
    const user = authService.currentUser;
    if (!user || getUserRole(user) !== ROLES.DONOR) {
        clearWatchOnly();
        return false;
    }

    if (!isSecureOrigin()) {
        const msg = 'Live location requires HTTPS or localhost.';
        lastLocationError = msg;
        dispatchLocationEvent({ error: msg, errorCode: 'INSECURE_CONTEXT' });
        return false;
    }

    if (!('geolocation' in navigator)) {
        const msg = 'Geolocation is not supported by your browser.';
        lastLocationError = msg;
        dispatchLocationEvent({ error: msg, errorCode: 'UNSUPPORTED' });
        return false;
    }

    if (!userInitiated && isLocationPausedByUser()) {
        return false;
    }

    if (userInitiated) {
        try {
            sessionStorage.removeItem(PAUSED_STORAGE_KEY);
        } catch (_) {}
    }

    if (watchId != null && !force) {
        return true;
    }

    try {
        const pos = await getBestPosition({ force });
        const { latitude, longitude, accuracy } = pos.coords;

        await pushLocation(latitude, longitude, accuracy, { force: true });

        if (watchId == null) {
            bindVisibilityHandler();
            watchId = navigator.geolocation.watchPosition(onPosition, onWatchError, {
                enableHighAccuracy: false,
                maximumAge: 15000,
                timeout: 15000,
            });
        }

        return true;
    } catch (err) {
        if (err?.code === 1 || watchId == null) {
            clearWatchOnly();
        }
        const msg = formatGeoError(err);
        lastLocationError = msg;
        dispatchLocationEvent({
            error: msg,
            errorCode: err?.code || 'GEO_ERROR',
        });
        return false;
    }
}

export async function refreshDonorLocation() {
    return maybeStartDonorLocationSync({ force: true, userInitiated: true });
}
