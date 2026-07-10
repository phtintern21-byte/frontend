// Keeps donor GPS live while they are logged in and the tab is visible.
import { geoApi } from './api.js';
import { authService } from './auth.js';
import { getUserRole, ROLES } from './roles.js';

const MIN_SYNC_INTERVAL_MS = 3 * 60 * 1000; // 3 minutes
const MIN_MOVE_METERS = 150;

let watchId = null;
let lastSent = { lat: null, lng: null, time: 0 };
let visibilityBound = false;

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

async function pushLocation(latitude, longitude, accuracy) {
    const now = Date.now();
    const moved = lastSent.lat != null
        ? haversineMeters(lastSent.lat, lastSent.lng, latitude, longitude)
        : Infinity;
    const elapsed = now - lastSent.time;

    if (elapsed < MIN_SYNC_INTERVAL_MS && moved < MIN_MOVE_METERS) {
        return;
    }

    const result = await geoApi.updateLocation({
        latitude,
        longitude,
        accuracy_m: accuracy,
    });

    lastSent = { lat: latitude, lng: longitude, time: now };
    dispatchLocationEvent({
        latitude,
        longitude,
        accuracy,
        location_updated_at: result?.location_updated_at || new Date().toISOString(),
    });
}

function onPosition(pos) {
    if (document.hidden) return;

    const { latitude, longitude, accuracy } = pos.coords;
    pushLocation(latitude, longitude, accuracy).catch(() => {
        // Silent fail; will retry on next position update.
    });
}

function onVisibilityChange() {
    if (document.hidden || watchId == null) return;
    navigator.geolocation.getCurrentPosition(onPosition, () => {}, {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 12000,
    });
}

function bindVisibilityHandler() {
    if (visibilityBound) return;
    document.addEventListener('visibilitychange', onVisibilityChange);
    visibilityBound = true;
}

export function stopDonorLocationSync() {
    if (watchId != null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
    }
    lastSent = { lat: null, lng: null, time: 0 };
}

export function isDonorLocationSyncActive() {
    return watchId != null;
}

export async function maybeStartDonorLocationSync() {
    const user = authService.currentUser;
    if (!user || getUserRole(user) !== ROLES.DONOR) {
        stopDonorLocationSync();
        return false;
    }

    if (!('geolocation' in navigator)) {
        dispatchLocationEvent({ error: 'Geolocation not supported' });
        return false;
    }

    if (watchId != null) {
        return true;
    }

    bindVisibilityHandler();

    watchId = navigator.geolocation.watchPosition(
        onPosition,
        (err) => {
            dispatchLocationEvent({ error: err?.message || 'Location access denied' });
        },
        {
            enableHighAccuracy: true,
            maximumAge: 60000,
            timeout: 15000,
        }
    );

    // Immediate first fix so donors appear in search quickly.
    navigator.geolocation.getCurrentPosition(onPosition, () => {}, {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 12000,
    });

    return true;
}
