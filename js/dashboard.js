import { showError, showMessage, setLoading } from './utils.js';
import { getCurrentUser, logout, enforceSessionSecurity } from './auth.js';
import { bloodRequestsApi, donationsApi, drivesApi, geoApi } from './api.js';
import {
    maybeStartDonorLocationSync,
    stopDonorLocationSync,
    isDonorLocationSyncActive,
    refreshDonorLocation,
    isLocationPausedByUser,
    getLastLocationError,
} from './locationSync.js';

let currentDonorUser = null;
let currentSummary = null;
let leafletMap = null;
let donorMarker = null;
let accuracyCircle = null;
let primaryTileLayer = null;
let tileFallbackApplied = false;
let mapResizeObserver = null;
let liveAreaLabel = null;
let lastGeocodedKey = null;

document.addEventListener('DOMContentLoaded', async () => {
    try {
        // 1. Verify authentication & enforce donor role
        const user = await enforceSessionSecurity(['donor']);
        if (!user) return;
        currentDonorUser = user;

        // 2. Setup all UI event listeners & modals immediately so controls like Sign Out are active right away
        setupEventListeners();

        // 3. Pre-populate edit form and health conditions
        populateEditForm(user);
        renderHealthConditions(user.health_conditions || []);

        // 4. Load all dashboard data in parallel
        await loadAllDashboardData(user);
        loadDonorEmailStatus(user);

        // 5. Initialize live location sync & map preview
        await initLiveLocation(user);

    } catch (error) {
        console.error('Dashboard init error:', error);
        showError('Failed to load dashboard data. Please try again.');
        if (error.message === 'Session expired') {
            window.location.replace('login.html?expired=1&redirect=dashboard.html');
        } else if (error.message === 'Not authenticated') {
            window.location.replace('login.html?redirect=dashboard.html');
        }
    }
});

/**
 * Loads all dashboard sections: summary, donations, upcoming camps, requests.
 */
async function loadAllDashboardData(user) {
    try {
        const [summary, donations, upcoming, requests, drives] = await Promise.all([
            donationsApi.getSummary().catch(() => null),
            donationsApi.getMy().catch(() => []),
            donationsApi.getUpcoming().catch(() => []),
            bloodRequestsApi.getAll().catch(() => []),
            drivesApi.getAll().catch(() => []),
        ]);

        currentSummary = summary;

        // Update User info across welcome banner, widgets & stats
        updateUserInfo(user, summary);

        // Render Statistics Cards
        renderStatsCards(user, summary);

        // Render Donation History table & empty state
        renderDonationHistory(
            Array.isArray(donations) ? donations : [],
            Array.isArray(upcoming) ? upcoming : []
        );

        // Render Upcoming Blood Camps
        renderUpcomingBloodCamps(Array.isArray(drives) ? drives : []);

        // Render Badges & Milestones
        renderRewardsWidget(summary);

        // Render Recent Activity Timeline
        renderRecentActivity(user, summary, Array.isArray(donations) ? donations : []);

    } catch (err) {
        console.error('Error fetching dashboard datasets:', err);
    }
}

/**
 * Updates welcome banner, titles, badges, and right sidebar donor profile card.
 */
function updateUserInfo(user, summary = null) {
    const firstName = user.full_name ? user.full_name.split(' ')[0] : 'Donor';
    const fullName = user.full_name || 'Donor';
    const bloodType = user.blood_type || '—';

    // Welcome Banner elements
    const heroName = document.getElementById('dashHeroName');
    const heroTitle = document.getElementById('dashHeroTitle');
    const heroBloodBadgeText = document.getElementById('userBloodBadgeText');
    const heroBloodGroupWrap = document.getElementById('dashHeroBloodType');
    const mobileUserBlood = document.getElementById('mobileUserBloodBadge');
    const welcomeDesc = document.getElementById('welcomeBannerDesc');

    if (heroName) heroName.textContent = firstName;
    if (heroTitle) heroTitle.textContent = `Welcome, ${firstName}`;
    if (heroBloodBadgeText) heroBloodBadgeText.textContent = bloodType;
    if (mobileUserBlood) mobileUserBlood.innerHTML = `<span class="badge-blood-mini">${escapeHtml(bloodType)}</span>`;

    // Compatibility spans for older script references
    const userNameSpan = document.getElementById('userName');
    const userBloodSpan = document.getElementById('userBloodType');
    const summarySpan = document.getElementById('userDonationSummary');
    if (userNameSpan) userNameSpan.textContent = fullName;
    if (userBloodSpan) userBloodSpan.textContent = `Blood Type: ${bloodType}`;

    const totalDonations = summary?.total_donations ?? 0;
    const isEligible = summary?.eligible ?? true;

    if (welcomeDesc) {
        if (isEligible) {
            welcomeDesc.textContent = `You are currently eligible to donate blood! Your selfless contributions help save up to 3 lives per donation. Keep your location active so nearby hospitals can reach you.`;
        } else if (summary?.next_eligible_date) {
            const nextDate = new Date(summary.next_eligible_date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
            welcomeDesc.textContent = `Thank you for being a committed lifesaver! You are next eligible to donate on ${nextDate} (${summary.days_until_eligible || 0} days remaining).`;
        } else {
            welcomeDesc.textContent = `Your selfless donations save lives every single day. Keep your location sharing active so nearby emergency patients can reach you when every second counts.`;
        }
    }

    if (summarySpan) {
        const lastDate = summary?.last_donation_date || user.last_donated;
        summarySpan.textContent = `Last Donation: ${lastDate ? new Date(lastDate).toLocaleDateString() : 'Never'}`;
    }

    // Right Sidebar Donor Profile Widget
    const avatarEl = document.getElementById('rightSidebarAvatar');
    const rightNameEl = document.getElementById('rightSidebarName');
    const rightBloodEl = document.getElementById('rightSidebarBlood');
    const rightEmailEl = document.getElementById('rightSidebarEmail');
    const rightPhoneEl = document.getElementById('rightSidebarPhone');
    const rightTierEl = document.getElementById('rightSidebarTier');
    const rightEligibilityEl = document.getElementById('rightSidebarEligibility');

    // Initials Avatar
    const initials = fullName
        .split(' ')
        .map(n => n[0])
        .filter(Boolean)
        .slice(0, 2)
        .join('')
        .toUpperCase() || 'CR';

    if (avatarEl) avatarEl.textContent = initials;
    if (rightNameEl) rightNameEl.textContent = fullName;
    if (rightBloodEl) rightBloodEl.innerHTML = `<i class="fas fa-tint"></i> ${escapeHtml(bloodType)}`;
    if (rightEmailEl) rightEmailEl.innerHTML = `<i class="fas fa-envelope"></i> ${escapeHtml(user.email || '—')}`;
    if (rightPhoneEl) rightPhoneEl.innerHTML = `<i class="fas fa-phone"></i> ${escapeHtml(user.phone_number || '—')}`;

    // Donor Tier Badge based on donations count
    let tierName = 'Bronze Donor';
    let tierIcon = 'fa-award';
    if (totalDonations >= 5) {
        tierName = 'Gold Champion';
        tierIcon = 'fa-crown';
    } else if (totalDonations >= 3) {
        tierName = 'Silver Hero';
        tierIcon = 'fa-medal';
    }

    if (rightTierEl) {
        rightTierEl.innerHTML = `<i class="fas ${tierIcon}"></i> ${tierName}`;
    }

    // Eligibility Status Chip
    if (rightEligibilityEl) {
        if (isEligible) {
            rightEligibilityEl.className = 'eligibility-chip eligible';
            rightEligibilityEl.innerHTML = '<i class="fas fa-check-circle"></i> Eligible to Donate';
        } else {
            rightEligibilityEl.className = 'eligibility-chip waiting';
            const days = summary?.days_until_eligible ?? 0;
            rightEligibilityEl.innerHTML = `<i class="fas fa-clock"></i> Eligible in ${days} days`;
        }
    }
}

/**
 * 3. Render Statistics Cards:
 * - Total Donations
 * - Lives Potentially Helped
 * - Next Eligible Donation
 * - Location Sharing Status
 */
function renderStatsCards(user, summary = null) {
    const totalDonations = summary?.total_donations ?? 0;
    const livesHelped = totalDonations * 3;

    // Card 1: Total Donations
    const totalEl = document.getElementById('statTotalDonations');
    if (totalEl) totalEl.textContent = String(totalDonations);

    // Card 2: Lives Potentially Helped
    const livesEl = document.getElementById('statLivesHelped');
    if (livesEl) livesEl.textContent = String(livesHelped);

    // Card 3: Next Eligible Donation
    const nextEligibleEl = document.getElementById('statNextEligible');
    const indicatorEl = document.getElementById('eligibilityIndicator');
    const statusTextEl = document.getElementById('eligibilityStatus');

    const isEligible = summary?.eligible ?? true;

    if (nextEligibleEl) {
        if (isEligible) {
            nextEligibleEl.textContent = 'Eligible Now';
            nextEligibleEl.style.color = '#188038';
        } else if (summary?.next_eligible_date) {
            const dateStr = new Date(summary.next_eligible_date).toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric'
            });
            nextEligibleEl.textContent = dateStr;
            nextEligibleEl.style.color = '#EA8600';
        } else {
            nextEligibleEl.textContent = 'Under Review';
            nextEligibleEl.style.color = '#5F6368';
        }
    }

    if (indicatorEl) {
        indicatorEl.className = `eligibility-indicator ${isEligible ? 'eligible' : 'ineligible'}`;
    }

    if (statusTextEl) {
        statusTextEl.textContent = summary?.eligibility_message || (isEligible ? 'Eligible to donate today' : `Eligible in ${summary?.days_until_eligible || 0} days`);
    }

    // Card 4: Location Sharing Status
    updateLocationStatsCard();
}

function updateLocationStatsCard(permissionError = false) {
    const statLocationStatus = document.getElementById('statLocationStatus');
    const statLocationSub = document.getElementById('statLocationSub');
    const isSyncing = isDonorLocationSyncActive();

    if (permissionError) {
        if (statLocationStatus) {
            statLocationStatus.textContent = 'Blocked';
            statLocationStatus.style.color = '#dc2626';
        }
        if (statLocationSub) {
            statLocationSub.innerHTML = '<i class="fas fa-ban text-danger"></i> Permission denied';
        }
        return;
    }

    if (statLocationStatus) {
        statLocationStatus.textContent = isSyncing ? 'Active' : 'Paused';
        statLocationStatus.style.color = isSyncing ? '#188038' : '#EA8600';
    }

    if (statLocationSub) {
        statLocationSub.innerHTML = isSyncing
            ? '<i class="fas fa-crosshairs text-success"></i> Nearby donor radius'
            : '<i class="fas fa-pause-circle text-warning"></i> Location sharing paused';
    }
}

/**
 * 4. Live Location Sharing & Leaflet Map Preview
 */
async function initLiveLocation(user) {
    updateDonorLocationUI(user);

    // Auto-start live GPS only if the donor has not paused sharing in this session
    if (!isLocationPausedByUser()) {
        try {
            const started = await maybeStartDonorLocationSync({ userInitiated: false });
            if (started) {
                updateDonorLocationUI(currentDonorUser || user);
            }
        } catch (_) {}
    }
}

async function resolveCityLabelForCoords(lat, lng) {
    const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
    if (key === lastGeocodedKey && liveAreaLabel) return liveAreaLabel;
    lastGeocodedKey = key;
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
            liveAreaLabel = label;
            const cityText = document.getElementById('donorCityText');
            if (cityText) cityText.textContent = label;
            if (donorMarker) {
                donorMarker.bindPopup(`<strong>Live Location</strong><br>${label}`);
            }
        }
        return label || null;
    } catch (_) {
        return null;
    }
}

function initLeafletMap(lat, lng, hasRealCoords = false, accuracy = null) {
    const mapContainer = document.getElementById('donorMapPreview');
    const guideOverlay = document.getElementById('mapOverlayGuide');
    if (!mapContainer) return;
    if (typeof L === 'undefined') {
        setTimeout(() => initLeafletMap(lat, lng, hasRealCoords, accuracy), 400);
        return;
    }

    try {
        if (!leafletMap) {
            leafletMap = L.map('donorMapPreview', {
                zoomControl: true,
                attributionControl: false
            }).setView([lat, lng], hasRealCoords ? 15 : 12);

            primaryTileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                maxZoom: 19
            }).addTo(leafletMap);

            primaryTileLayer.on('tileerror', () => {
                if (tileFallbackApplied || !leafletMap) return;
                tileFallbackApplied = true;
                try {
                    leafletMap.removeLayer(primaryTileLayer);
                } catch (_) {}
                L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png', {
                    maxZoom: 19
                }).addTo(leafletMap);
            });

            if (typeof ResizeObserver !== 'undefined' && !mapResizeObserver) {
                mapResizeObserver = new ResizeObserver(() => {
                    if (leafletMap) leafletMap.invalidateSize();
                });
                mapResizeObserver.observe(mapContainer);
            }
        } else {
            leafletMap.setView([lat, lng], hasRealCoords ? 15 : 12);
        }

        const isSyncing = isDonorLocationSyncActive();

        if (guideOverlay) {
            guideOverlay.style.display = (hasRealCoords || isSyncing) ? 'none' : 'flex';
        }

        // Custom pulsing pin
        const pulseIcon = L.divIcon({
            className: 'custom-donor-pin',
            html: '<div class="pin-marker"><i class="fas fa-heart"></i><div class="pin-pulse"></div></div>',
            iconSize: [36, 36],
            iconAnchor: [18, 36]
        });

        const popupHtml = liveAreaLabel
            ? `<strong>Current Location</strong><br>${liveAreaLabel}`
            : `<strong>Current Location</strong><br>${lat.toFixed(4)}, ${lng.toFixed(4)}`;

        if (donorMarker) {
            donorMarker.setLatLng([lat, lng]).bindPopup(popupHtml);
        } else {
            donorMarker = L.marker([lat, lng], { icon: pulseIcon }).addTo(leafletMap).bindPopup(popupHtml);
        }

        const circleRadius = accuracy
            ? Math.min(Math.max(Math.round(accuracy), 30), 2000)
            : 120;

        if (accuracyCircle) {
            accuracyCircle.setLatLng([lat, lng]);
            accuracyCircle.setRadius(circleRadius);
        } else {
            accuracyCircle = L.circle([lat, lng], {
                radius: circleRadius,
                color: '#B3122D',
                fillColor: '#B3122D',
                fillOpacity: 0.12,
                weight: 1.5
            }).addTo(leafletMap);
        }

        setTimeout(() => {
            if (leafletMap) leafletMap.invalidateSize();
        }, 150);
        setTimeout(() => {
            if (leafletMap) leafletMap.invalidateSize();
        }, 600);

    } catch (e) {
        console.warn('Leaflet map initialization skipped:', e);
    }
}

function updateDonorLocationUI(user, eventDetail = null) {
    const card = document.getElementById('donorLocationCard');
    const badge = document.getElementById('locationLiveBadge');
    const badgeText = document.getElementById('locationBadgeText');
    const statusMsg = document.getElementById('donorLocationStatus');
    const toggleBtn = document.getElementById('toggleLocationBtn');
    const guideOverlay = document.getElementById('mapOverlayGuide');

    const coordsText = document.getElementById('donorCoordsText');
    const accuracyText = document.getElementById('donorAccuracyText');
    const cityText = document.getElementById('donorCityText');
    const syncTimeText = document.getElementById('donorSyncTimeText');

    const syncing = isDonorLocationSyncActive();

    // Toggle button state
    if (toggleBtn) {
        if (syncing) {
            toggleBtn.innerHTML = '<i class="fas fa-power-off"></i> Stop Sharing';
            toggleBtn.className = 'btn btn-outline btn-sm';
        } else {
            toggleBtn.innerHTML = '<i class="fas fa-location-arrow"></i> Enable Location';
            toggleBtn.className = 'btn btn-primary btn-sm';
        }
    }

    const lat = eventDetail?.latitude ?? user?.latitude;
    const lng = eventDetail?.longitude ?? user?.longitude;
    const hasValidCoords = lat != null && lng != null && !Number.isNaN(parseFloat(lat)) && !Number.isNaN(parseFloat(lng));
    const latVal = hasValidCoords ? parseFloat(lat) : null;
    const lngVal = hasValidCoords ? parseFloat(lng) : null;
    const accuracy = eventDetail?.accuracy;
    const updatedAt = eventDetail?.location_updated_at ?? user?.location_updated_at;

    if (eventDetail?.areaLabel) {
        liveAreaLabel = eventDetail.areaLabel;
    }

    if (cityText) {
        if (liveAreaLabel) {
            cityText.textContent = liveAreaLabel;
        } else if (user?.city) {
            cityText.textContent = `${user.city}${user.state ? ', ' + user.state : ''}`;
        } else if (hasValidCoords) {
            cityText.textContent = `${latVal.toFixed(3)}, ${lngVal.toFixed(3)}`;
        } else {
            cityText.textContent = 'Not specified';
        }
    }

    if (hasValidCoords) {
        const latDir = latVal >= 0 ? 'N' : 'S';
        const lngDir = lngVal >= 0 ? 'E' : 'W';
        if (coordsText) {
            coordsText.textContent = `${Math.abs(latVal).toFixed(4)}° ${latDir}, ${Math.abs(lngVal).toFixed(4)}° ${lngDir}`;
        }
        if (accuracyText) {
            accuracyText.textContent = accuracy ? `±${Math.round(accuracy)}m (GPS)` : 'GPS Verified';
        }
        initLeafletMap(latVal, lngVal, true, accuracy);
        if (!eventDetail?.areaLabel) {
            resolveCityLabelForCoords(latVal, lngVal);
        }
    } else {
        if (coordsText) coordsText.textContent = 'Not detected yet';
        if (accuracyText) accuracyText.textContent = '—';
        initLeafletMap(12.897428, 77.557383, false);
    }

    if (eventDetail?.error) {
        const isPermissionDenied = eventDetail.errorCode === 1 || /denied|permission/i.test(eventDetail.error);
        if (card) card.dataset.state = 'error';
        if (badge) badge.className = 'location-status-badge error';
        if (badgeText) badgeText.textContent = isPermissionDenied ? 'Permission Denied' : 'Location Error';
        if (statusMsg) statusMsg.textContent = eventDetail.error;
        if (guideOverlay && !hasValidCoords) {
            guideOverlay.style.display = 'flex';
        }
        if (syncTimeText && !updatedAt) syncTimeText.textContent = 'Not synced';
        updateLocationStatsCard(isPermissionDenied);
        return;
    }

    if (updatedAt) {
        const when = new Date(updatedAt);
        const ageMin = Math.max(0, Math.round((Date.now() - when.getTime()) / 60000));
        const timeAgoStr = ageMin === 0 ? 'Just now' : `${ageMin}m ago`;
        if (syncTimeText) syncTimeText.textContent = timeAgoStr;
    } else {
        if (syncTimeText) syncTimeText.textContent = hasValidCoords ? 'Saved' : 'Not synced yet';
    }

    if (syncing) {
        if (card) card.dataset.state = 'active';
        if (badge) badge.className = 'location-status-badge';
        if (badgeText) badgeText.textContent = 'Live GPS Active';
        if (statusMsg) {
            statusMsg.textContent = 'Live location active. Nearby emergency searches can locate you within your proximity.';
        }
    } else if (hasValidCoords || updatedAt) {
        if (card) card.dataset.state = 'pending';
        if (badge) badge.className = 'location-status-badge paused';
        if (badgeText) badgeText.textContent = 'Sharing Paused';
        if (statusMsg) {
            statusMsg.textContent = "Location sharing is paused. Click 'Enable Location' to resume live visibility.";
        }
    } else {
        if (card) card.dataset.state = 'pending';
        if (badge) badge.className = 'location-status-badge paused';
        if (badgeText) badgeText.textContent = 'Location Off';
        if (statusMsg) {
            statusMsg.textContent = "Click 'Enable Location' to share your live GPS position with nearby emergencies.";
        }
    }

    updateLocationStatsCard(false);
}

/**
 * 5. Render Donation History table, status badges, actions & friendly empty state.
 */
function renderDonationHistory(donations, upcoming) {
    const tbody = document.getElementById('donationHistoryBody');
    const emptyState = document.getElementById('noDonations');
    const tableWrap = document.querySelector('.table-responsive');
    const badgeEl = document.getElementById('historyCountBadge');
    if (!tbody) return;

    tbody.innerHTML = '';

    const combined = [
        ...upcoming.map(item => ({ ...item, _upcoming: true })),
        ...donations.filter(item => item.status !== 'scheduled'),
    ].sort((a, b) => {
        const da = new Date(a.donation_date).getTime();
        const db = new Date(b.donation_date).getTime();
        return db - da;
    });

    if (badgeEl) {
        badgeEl.textContent = `${combined.length} Records`;
    }

    if (combined.length === 0) {
        if (emptyState) emptyState.style.display = 'block';
        if (tableWrap) tableWrap.style.display = 'none';
        return;
    }

    if (emptyState) emptyState.style.display = 'none';
    if (tableWrap) tableWrap.style.display = 'block';

    combined.forEach(item => {
        const tr = document.createElement('tr');
        const dateStr = item.donation_date
            ? new Date(item.donation_date).toLocaleDateString(undefined, {
                year: 'numeric',
                month: 'short',
                day: 'numeric'
            })
            : '—';
        const rawStatus = item._upcoming ? 'scheduled' : (item.status || 'completed');
        const bloodType = item.blood_type || currentDonorUser?.blood_type || '—';
        const units = item.units_donated ?? 1;
        const isCompleted = !item._upcoming && (item.status === 'completed');
        const certId = item.certificate_id || (isCompleted ? `CR-CERT-${(item.donation_date ? new Date(item.donation_date).getFullYear() : new Date().getFullYear())}-${String(item.id).padStart(5, '0')}` : null);
        const locationStr = item.location || 'CodeRed Blood Center';
        const verifiedByStr = item.verified_by || 'Dr. S. Sharma (Medical Officer)';

        let actionCellHtml = '';
        if (isCompleted) {
            actionCellHtml = `
                <button type="button" class="btn-cert-action" data-action="certificate" title="Download Official Certificate">
                    <i class="fas fa-file-pdf"></i> Download Certificate
                </button>
            `;
        } else if (item._upcoming || item.status === 'scheduled') {
            actionCellHtml = `
                <span class="badge-pending-cert" style="color: #475569;" title="Scheduled donation appointment">
                    <i class="fas fa-calendar-check"></i> Scheduled
                </span>
            `;
        } else {
            actionCellHtml = `
                <span class="badge-pending-cert" style="color: #94A3B8;" title="In-progress donation">
                    <i class="fas fa-clock"></i> In Progress
                </span>
            `;
        }

        tr.innerHTML = `
            <td><strong>${dateStr}</strong></td>
            <td><span class="table-blood-badge">${escapeHtml(bloodType)}</span></td>
            <td>${units} Unit (${units * 450} ml)</td>
            <td><span class="status-badge ${escapeHtml(rawStatus)}">${escapeHtml(formatStatus(rawStatus))}</span></td>
            <td>${escapeHtml(item.verified_by || item.location || 'CodeRed Blood Center')}</td>
            <td style="text-align: right;">
                ${actionCellHtml}
            </td>
        `;

        // Bind Certificate Modal Button for all completed donations
        if (isCompleted) {
            const certBtn = tr.querySelector('.btn-cert-action');
            if (certBtn) {
                certBtn.addEventListener('click', () => {
                    openCertificateModal({
                        donationId: item.id,
                        certId: certId,
                        donorName: currentDonorUser?.full_name || 'Donor',
                        date: dateStr,
                        bloodType: bloodType,
                        units: units,
                        location: locationStr,
                        verifiedBy: verifiedByStr
                    });
                });
            }
        }

        tbody.appendChild(tr);
    });
}

function formatStatus(status) {
    return String(status || 'completed').replace(/_/g, ' ');
}

/**
 * 6. Render Upcoming Blood Camps from /api/drives
 */
function renderUpcomingBloodCamps(drives) {
    const container = document.getElementById('upcomingCampsContainer');
    const emptyState = document.getElementById('noUpcomingCamps');
    if (!container) return;

    container.innerHTML = '';

    // Filter upcoming or active drives
    const now = new Date().setHours(0, 0, 0, 0);
    const validDrives = drives.filter(d => {
        if (!d.end_date) return true;
        const end = new Date(d.end_date).getTime();
        return end >= now || d.status === 'upcoming' || d.status === 'active';
    });

    if (validDrives.length === 0) {
        if (emptyState) emptyState.style.display = 'block';
        return;
    }

    if (emptyState) emptyState.style.display = 'none';

    // Show up to 4 upcoming camps
    validDrives.slice(0, 4).forEach(camp => {
        const card = document.createElement('div');
        card.className = 'camp-card-item';

        const campName = camp.initiator_name || camp.manager_name || 'Community Blood Donation Drive';
        const location = camp.location || 'City Hospital Blood Center';
        const startDate = camp.start_date ? new Date(camp.start_date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : 'Upcoming';
        const endDate = camp.end_date ? new Date(camp.end_date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '';
        const dateRange = endDate && endDate !== startDate ? `${startDate} – ${endDate}` : startDate;
        const manager = camp.manager_name || 'Blood Coordinator';

        card.innerHTML = `
            <div>
                <div class="camp-card-header">
                    <h4 class="camp-name-title">${escapeHtml(campName)}</h4>
                    <span class="camp-pill-badge">${escapeHtml(camp.status || 'Upcoming')}</span>
                </div>
                <div class="camp-details-list">
                    <div class="camp-detail-point">
                        <i class="fas fa-map-marker-alt"></i>
                        <span>${escapeHtml(location)}</span>
                    </div>
                    <div class="camp-detail-point">
                        <i class="fas fa-calendar-alt"></i>
                        <span>${escapeHtml(dateRange)}</span>
                    </div>
                    <div class="camp-detail-point">
                        <i class="fas fa-clock"></i>
                        <span>9:00 AM – 5:00 PM</span>
                    </div>
                </div>
            </div>
            <div class="camp-card-footer">
                <small style="color: #5F6368;"><i class="fas fa-user-tie"></i> ${escapeHtml(manager)}</small>
                <button type="button" class="btn btn-outline btn-xs view-camp-modal-btn">
                    <i class="fas fa-eye"></i> View Camp
                </button>
            </div>
        `;

        const viewBtn = card.querySelector('.view-camp-modal-btn');
        if (viewBtn) {
            viewBtn.addEventListener('click', () => {
                openCampDetailsModal({
                    name: campName,
                    location: location,
                    dates: `${dateRange} (9:00 AM – 5:00 PM)`,
                    manager: manager
                });
            });
        }

        container.appendChild(card);
    });
}

/**
 * 7. Render Health Conditions Section
 */
function renderHealthConditions(conditions) {
    const list = document.getElementById('healthConditionsList');
    const empty = document.getElementById('noHealthConditions');
    const items = Array.isArray(conditions) ? conditions.filter(x => String(x).trim()) : [];

    if (items.length === 0) {
        if (list) list.style.display = 'none';
        if (empty) empty.style.display = 'flex';
        return;
    }

    if (empty) empty.style.display = 'none';
    if (list) {
        list.style.display = 'flex';
        list.innerHTML = items.map(c => `
            <span class="health-chip">
                <i class="fas fa-heart-pulse"></i> ${escapeHtml(c)}
            </span>
        `).join('');
    }
}

/**
 * 8. Render Donor Badges & Milestones Widget (based on verified donations)
 */
function renderRewardsWidget(summary) {
    const totalDonations = summary?.total_donations ?? 0;

    const badgeEl = document.getElementById('userPointsBadge');
    const fillEl = document.getElementById('rewardsProgressFill');
    const currentTierLabel = document.getElementById('rewardsCurrentTierLabel');
    const nextTierLabel = document.getElementById('rewardsNextTierLabel');
    const progressText = document.getElementById('rewardsProgressText');

    let currentTier = 'Bronze';
    let percent = 33;

    if (totalDonations >= 5) {
        currentTier = 'Gold Champion';
        if (currentTierLabel) currentTierLabel.textContent = 'Gold (5 Donations)';
        if (nextTierLabel) nextTierLabel.textContent = 'VIP Lifesaver';
        if (progressText) progressText.textContent = 'Highest donor badge achieved! Thank you, hero.';
        percent = 100;
    } else if (totalDonations >= 3) {
        currentTier = 'Silver Hero';
        if (currentTierLabel) currentTierLabel.textContent = 'Silver (3 Donations)';
        if (nextTierLabel) nextTierLabel.textContent = 'Gold (5 Donations)';
        const remaining = 5 - totalDonations;
        if (progressText) progressText.textContent = `${remaining} more donation${remaining > 1 ? 's' : ''} to Gold Champion badge`;
        percent = Math.min(100, Math.round(((totalDonations - 3) / 2) * 100) || 50);
    } else if (totalDonations >= 1) {
        currentTier = 'Bronze Lifesaver';
        if (currentTierLabel) currentTierLabel.textContent = 'Bronze (1 Donation)';
        if (nextTierLabel) nextTierLabel.textContent = 'Silver (3 Donations)';
        const remaining = 3 - totalDonations;
        if (progressText) progressText.textContent = `${remaining} more donation${remaining > 1 ? 's' : ''} to Silver Hero badge`;
        percent = Math.min(100, Math.round((totalDonations / 3) * 100));
    } else {
        currentTier = 'New Donor';
        if (currentTierLabel) currentTierLabel.textContent = 'New Donor';
        if (nextTierLabel) nextTierLabel.textContent = 'Bronze (1 Donation)';
        if (progressText) progressText.textContent = '1 donation to unlock Bronze Lifesaver badge';
        percent = 15;
    }

    if (badgeEl) badgeEl.textContent = currentTier;
    if (fillEl) fillEl.style.width = `${percent}%`;

    // Synchronize modal tiers status dynamically
    const silverCard = document.getElementById('modalTierSilver');
    const silverStatus = document.getElementById('modalTierSilverStatus');
    const goldCard = document.getElementById('modalTierGold');
    const goldStatus = document.getElementById('modalTierGoldStatus');
    const bronzeCard = document.querySelector('.tier-bronze');
    const bronzeStatus = document.getElementById('modalTierBronzeStatus');

    if (bronzeCard && bronzeStatus) {
        if (totalDonations >= 1) {
            bronzeCard.classList.add('active');
            bronzeStatus.className = 'tier-status unlocked';
            bronzeStatus.innerHTML = '<i class="fas fa-check"></i> Unlocked';
        } else {
            bronzeCard.classList.remove('active');
            bronzeStatus.className = 'tier-status locked';
            bronzeStatus.textContent = '1 donation to unlock';
        }
    }

    if (silverCard && silverStatus) {
        if (totalDonations >= 3) {
            silverCard.classList.add('active');
            silverStatus.className = 'tier-status unlocked';
            silverStatus.innerHTML = '<i class="fas fa-check"></i> Unlocked';
        } else {
            silverCard.classList.remove('active');
            silverStatus.className = 'tier-status locked';
            const remaining = 3 - totalDonations;
            silverStatus.textContent = `${remaining} more donation${remaining > 1 ? 's' : ''} to unlock`;
        }
    }

    if (goldCard && goldStatus) {
        if (totalDonations >= 5) {
            goldCard.classList.add('active');
            goldStatus.className = 'tier-status unlocked';
            goldStatus.innerHTML = '<i class="fas fa-check"></i> Unlocked';
        } else {
            goldCard.classList.remove('active');
            goldStatus.className = 'tier-status locked';
            const remaining = 5 - totalDonations;
            goldStatus.textContent = `${remaining} more donation${remaining > 1 ? 's' : ''} to unlock`;
        }
    }
}

/**
 * 8b. Render Recent Activity Timeline based on actual user data.
 */
function renderRecentActivity(user, summary, donations) {
    const listEl = document.getElementById('recentActivityList');
    if (!listEl) return;

    listEl.innerHTML = '';

    const events = [];

    if (user.location_updated_at) {
        events.push({
            title: 'Live GPS Location Synced',
            time: formatTimeAgo(user.location_updated_at),
            iconDot: 'dot-red'
        });
    }

    if (donations.length > 0) {
        const latest = donations[0];
        events.push({
            title: `Donated ${latest.units_donated ?? 1} Unit of Blood (${latest.blood_type || user.blood_type})`,
            time: formatTimeAgo(latest.donation_date),
            iconDot: 'dot-red'
        });
    }

    events.push({
        title: 'Profile Verified & Active',
        time: 'Eligibility Status: Good',
        iconDot: 'dot-red'
    });

    if (user.created_at) {
        events.push({
            title: 'Joined CodeRed Network',
            time: formatTimeAgo(user.created_at),
            iconDot: 'dot-red'
        });
    }

    events.slice(0, 4).forEach(item => {
        const row = document.createElement('div');
        row.className = 'activity-timeline-item';
        row.innerHTML = `
            <div class="timeline-dot ${item.iconDot}"></div>
            <div class="timeline-body">
                <p class="timeline-title">${escapeHtml(item.title)}</p>
                <span class="timeline-time">${escapeHtml(item.time)}</span>
            </div>
        `;
        listEl.appendChild(row);
    });
}

function formatTimeAgo(dateInput) {
    if (!dateInput) return 'Recently';
    const date = new Date(dateInput);
    if (isNaN(date.getTime())) return 'Recently';
    const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
    if (diffSec < 60) return 'Just now';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * Modal Handlers: Certificate, Camps, Rewards
 */
function openCertificateModal({ donationId, certId, donorName, date, bloodType, units, location, verifiedBy }) {
    const modal = document.getElementById('certificateModal');
    if (!modal) return;

    const certIdEl = document.getElementById('certUniqueId');
    const nameEl = document.getElementById('certDonorName');
    const dateEl = document.getElementById('certDonationDate');
    const bloodEl = document.getElementById('certBloodGroup');
    const unitsEl = document.getElementById('certUnits');
    const locEl = document.getElementById('certLocation');
    const verEl = document.getElementById('certVerifiedBy');

    const year = new Date().getFullYear();
    const resolvedCertId = certId || `CR-CERT-${year}-${String(donationId || 1).padStart(5, '0')}`;

    if (certIdEl) certIdEl.textContent = resolvedCertId;
    if (nameEl) nameEl.textContent = donorName || currentDonorUser?.full_name || 'Donor';
    if (dateEl) dateEl.textContent = date || '—';
    if (bloodEl) bloodEl.textContent = bloodType || currentDonorUser?.blood_type || '—';
    if (unitsEl) unitsEl.textContent = `${units || 1} Unit (${(units || 1) * 450} ml)`;
    if (locEl) locEl.textContent = location || 'CodeRed Blood Center';
    if (verEl) verEl.textContent = verifiedBy || 'Dr. S. Sharma (Medical Officer)';

    modal.style.display = 'flex';
}

function closeCertificateModal() {
    const modal = document.getElementById('certificateModal');
    if (modal) modal.style.display = 'none';
}

async function downloadCertificatePdf() {
    const certPaper = document.getElementById('certificatePaper');
    const certIdEl = document.getElementById('certUniqueId');
    const certId = certIdEl ? certIdEl.textContent.trim() : 'CR-CERT';
    const downloadBtn = document.getElementById('downloadCertPdfBtn');

    if (!certPaper) return;

    if (window.html2pdf) {
        const origContent = downloadBtn ? downloadBtn.innerHTML : '';
        if (downloadBtn) {
            downloadBtn.disabled = true;
            downloadBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Generating PDF...';
        }

        const opt = {
            margin:       [8, 8, 8, 8],
            filename:     `CodeRed-Certificate-${certId}.pdf`,
            image:        { type: 'jpeg', quality: 0.98 },
            html2canvas:  { scale: 2, useCORS: true, logging: false },
            jsPDF:        { unit: 'mm', format: 'a4', orientation: 'landscape' }
        };

        try {
            await html2pdf().set(opt).from(certPaper).save();
        } catch (err) {
            console.error('PDF generation error, fallback to print:', err);
            window.print();
        } finally {
            if (downloadBtn) {
                downloadBtn.disabled = false;
                downloadBtn.innerHTML = origContent;
            }
        }
    } else {
        window.print();
    }
}

function openCampDetailsModal({ name, location, dates, manager }) {
    const modal = document.getElementById('campDetailsModal');
    if (!modal) return;

    const nameEl = document.getElementById('modalCampName');
    const locEl = document.getElementById('modalCampLocation');
    const dateEl = document.getElementById('modalCampDates');
    const mgrEl = document.getElementById('modalCampManager');
    const dirBtn = document.getElementById('modalCampDirectionsBtn');

    if (nameEl) nameEl.textContent = name;
    if (locEl) locEl.textContent = location;
    if (dateEl) dateEl.textContent = dates;
    if (mgrEl) mgrEl.textContent = manager;
    if (dirBtn) dirBtn.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;

    modal.style.display = 'flex';
}

function closeCampDetailsModal() {
    const modal = document.getElementById('campDetailsModal');
    if (modal) modal.style.display = 'none';
}

function openRewardsModal() {
    const modal = document.getElementById('rewardsModal');
    if (modal) modal.style.display = 'flex';
}

function closeRewardsModal() {
    const modal = document.getElementById('rewardsModal');
    if (modal) modal.style.display = 'none';
}

/**
 * Form Pre-population & Submission for Edit Profile
 */
function populateEditForm(user) {
    const set = (id, v) => {
        const el = document.getElementById(id);
        if (el) el.value = v ?? '';
    };
    set('full_name', user.full_name);
    set('phone_number', user.phone_number);
    set('gender', user.gender);
    set('date_of_birth', user.date_of_birth);
    set('city', user.city);
    set('state', user.state);
    set('postal_code', user.postal_code);
    set('address', user.address);
    const hc = Array.isArray(user.health_conditions) ? user.health_conditions.join(', ') : '';
    set('health_conditions', hc);
}

function collectProfileForm() {
    const val = id => {
        const el = document.getElementById(id);
        return el ? el.value.trim() : undefined;
    };
    const hcRaw = val('health_conditions');
    return {
        full_name: emptyToNull(val('full_name')),
        phone_number: emptyToNull(val('phone_number')),
        gender: emptyToNull(val('gender')),
        date_of_birth: emptyToNull(val('date_of_birth')),
        city: emptyToNull(val('city')),
        state: emptyToNull(val('state')),
        postal_code: emptyToNull(val('postal_code')),
        address: emptyToNull(val('address')),
        health_conditions: hcRaw ? hcRaw.split(',').map(s => s.trim()).filter(Boolean) : []
    };
}

function emptyToNull(v) { return v === '' ? null : v; }

/**
 * Setup Event Listeners
 */
function setupEventListeners() {
    // Logout
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', async () => {
            try {
                await logout();
            } catch (err) {
                console.error('Logout error:', err);
                sessionStorage.removeItem('currentUser');
                window.location.replace('login.html');
            }
        });
    }

    // Mobile Topbar Hamburger Toggle
    const mobileToggle = document.getElementById('mobileSidebarToggle');
    const sidebar = document.getElementById('appSidebar');
    if (mobileToggle && sidebar) {
        mobileToggle.addEventListener('click', () => {
            sidebar.classList.toggle('show-mobile');
        });
    }

    // Sidebar smooth navigation links
    document.querySelectorAll('.sidebar-link[href^="#"]').forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const targetId = link.getAttribute('href');
            const target = document.querySelector(targetId);
            if (!target) return;

            document.querySelectorAll('.sidebar-link').forEach(l => l.classList.remove('active'));
            link.classList.add('active');

            const top = Math.max(0, target.getBoundingClientRect().top + window.scrollY - 30);
            window.scrollTo({ top, behavior: 'smooth' });

            if (sidebar) sidebar.classList.remove('show-mobile');
        });
    });

    // Edit Health Info Button -> Scrolls to health conditions field in Edit Profile
    const editHealthBtn = document.getElementById('editHealthBtn');
    if (editHealthBtn) {
        editHealthBtn.addEventListener('click', () => {
            const editSection = document.getElementById('editProfileSection');
            const healthInput = document.getElementById('health_conditions');
            if (editSection) {
                const top = Math.max(0, editSection.getBoundingClientRect().top + window.scrollY - 30);
                window.scrollTo({ top, behavior: 'smooth' });
            }
            if (healthInput) {
                setTimeout(() => {
                    healthInput.focus();
                    healthInput.style.borderColor = '#B3122D';
                    healthInput.style.boxShadow = '0 0 0 4px rgba(179, 38, 58, 0.2)';
                    setTimeout(() => {
                        healthInput.style.borderColor = '';
                        healthInput.style.boxShadow = '';
                    }, 2500);
                }, 400);
            }
        });
    }

    // Toggle Location Sharing Button (Enable / Stop)
    const toggleLocationBtn = document.getElementById('toggleLocationBtn');
    const mapOverlayEnableBtn = document.getElementById('mapOverlayEnableBtn');

    const handleToggleLocation = async () => {
        if (toggleLocationBtn?.disabled) return;

        if (isDonorLocationSyncActive()) {
            await stopDonorLocationSync({ persistPause: true, notifyServer: true });
            if (currentDonorUser) {
                currentDonorUser.location_updated_at = null;
            }
            updateDonorLocationUI(currentDonorUser);
            showMessage('Live location sharing paused.');
            return;
        }

        if (toggleLocationBtn) toggleLocationBtn.disabled = true;
        if (mapOverlayEnableBtn) mapOverlayEnableBtn.disabled = true;
        try {
            showMessage('Requesting GPS location…');
            const started = await maybeStartDonorLocationSync({ force: true, userInitiated: true });
            if (started) {
                const freshUser = await getCurrentUser(true).catch(() => currentDonorUser);
                currentDonorUser = freshUser;
                updateDonorLocationUI(freshUser);
                showMessage('Live location sharing enabled!');
            } else {
                showError(getLastLocationError() || 'Could not access your location. Please allow browser location permission.');
            }
        } finally {
            if (toggleLocationBtn) toggleLocationBtn.disabled = false;
            if (mapOverlayEnableBtn) mapOverlayEnableBtn.disabled = false;
        }
    };

    if (toggleLocationBtn) toggleLocationBtn.addEventListener('click', handleToggleLocation);
    if (mapOverlayEnableBtn) mapOverlayEnableBtn.addEventListener('click', handleToggleLocation);

    // Refresh Location Button
    const refreshLocBtn = document.getElementById('refreshDonorLocationBtn');
    if (refreshLocBtn) {
        refreshLocBtn.addEventListener('click', async () => {
            setLoading(refreshLocBtn, true);
            try {
                const ok = await refreshDonorLocation();
                if (ok) {
                    const freshUser = await getCurrentUser(true).catch(() => currentDonorUser);
                    currentDonorUser = freshUser;
                    updateDonorLocationUI(freshUser);
                    showMessage('Location refreshed successfully!');
                } else {
                    showError(getLastLocationError() || 'Could not refresh location. Please check browser location permission.');
                }
            } catch (err) {
                showError(err.message || 'Could not refresh location.');
            } finally {
                setLoading(refreshLocBtn, false);
            }
        });
    }

    // Location updated event
    window.addEventListener('codered:location-updated', (e) => {
        const detail = e.detail || {};
        if (detail.latitude != null && detail.longitude != null && currentDonorUser) {
            currentDonorUser.latitude = detail.latitude;
            currentDonorUser.longitude = detail.longitude;
            currentDonorUser.location_updated_at = detail.location_updated_at || currentDonorUser.location_updated_at;
        }
        updateDonorLocationUI(currentDonorUser, detail);
    });

    // Edit Profile Form Submit
    const form = document.getElementById('editProfileForm');
    if (form) {
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const saveBtn = document.getElementById('saveProfileBtn');
            setLoading(saveBtn, true);
            try {
                const data = collectProfileForm();
                const res = await fetch('/api/me', {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'include',
                    body: JSON.stringify(data)
                });

                if (!res.ok) {
                    const err = await res.json().catch(() => ({}));
                    throw new Error(err.detail || 'Failed to update profile.');
                }

                const updated = await res.json();
                currentDonorUser = updated;
                updateUserInfo(updated, currentSummary);
                updateDonorLocationUI(updated);
                renderHealthConditions(updated.health_conditions || []);
                populateEditForm(updated);
                showMessage('Profile updated successfully!');
            } catch (err) {
                console.error('Update profile error:', err);
                showError(err.message || 'Failed to update profile.');
            } finally {
                setLoading(saveBtn, false);
            }
        });

        const resetBtn = document.getElementById('resetProfileBtn');
        if (resetBtn) {
            resetBtn.addEventListener('click', async () => {
                try {
                    const fresh = await getCurrentUser();
                    currentDonorUser = fresh;
                    populateEditForm(fresh);
                    showMessage('Form reset to saved values.');
                } catch (_) {}
            });
        }
    }

    // Modal Triggers: Certificate
    const closeCertModal = document.getElementById('closeCertModal');
    const closeCertBtn = document.getElementById('closeCertBtn');
    const printCertBtn = document.getElementById('printCertBtn');
    const downloadCertPdfBtn = document.getElementById('downloadCertPdfBtn');

    if (closeCertModal) closeCertModal.addEventListener('click', closeCertificateModal);
    if (closeCertBtn) closeCertBtn.addEventListener('click', closeCertificateModal);
    if (printCertBtn) {
        printCertBtn.addEventListener('click', () => {
            window.print();
        });
    }
    if (downloadCertPdfBtn) {
        downloadCertPdfBtn.addEventListener('click', () => {
            downloadCertificatePdf();
        });
    }

    // Modal Triggers: Camps
    const closeCampModal = document.getElementById('closeCampModal');
    const closeCampDetailsBtn = document.getElementById('closeCampDetailsBtn');
    if (closeCampModal) closeCampModal.addEventListener('click', closeCampDetailsModal);
    if (closeCampDetailsBtn) closeCampDetailsBtn.addEventListener('click', closeCampDetailsModal);

    // Modal Triggers: Rewards
    const btnViewRewards = document.getElementById('btnViewRewards');
    const closeRewardsModalBtn = document.getElementById('closeRewardsModal');
    const closeRewardsBtn = document.getElementById('closeRewardsBtn');
    if (btnViewRewards) btnViewRewards.addEventListener('click', openRewardsModal);
    if (closeRewardsModalBtn) closeRewardsModalBtn.addEventListener('click', closeRewardsModal);
    if (closeRewardsBtn) closeRewardsBtn.addEventListener('click', closeRewardsModal);

    // Close modals on backdrop click
    window.addEventListener('click', (e) => {
        const certModal = document.getElementById('certificateModal');
        const campModal = document.getElementById('campDetailsModal');
        const rewardsModal = document.getElementById('rewardsModal');
        if (e.target === certModal) closeCertificateModal();
        if (e.target === campModal) closeCampDetailsModal();
        if (e.target === rewardsModal) closeRewardsModal();
    });

    // Donor Email Alerts & Opt-Out Preferences
    const donorOptBtn = document.getElementById('donorOptOutToggleBtn');
    if (donorOptBtn) {
        donorOptBtn.addEventListener('click', async () => {
            donorOptBtn.disabled = true;
            try {
                const res = await fetch('/api/donor/email-toggle-optout', {
                    method: 'POST',
                    credentials: 'include'
                });
                const data = await res.json();
                if (res.ok) {
                    showMessage(data.message);
                    await loadDonorEmailStatus(currentDonorUser);
                } else {
                    showError(data.error || 'Failed to update email preferences');
                }
            } catch (e) {
                showError('Network error updating email preferences');
            } finally {
                donorOptBtn.disabled = false;
            }
        });
    }

    const testSendBtn = document.getElementById('donorSendTestEmailBtn');
    if (testSendBtn) {
        testSendBtn.addEventListener('click', async () => {
            testSendBtn.disabled = true;
            testSendBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sending…';
            try {
                const res = await fetch('/api/donor/email-send-test', {
                    method: 'POST',
                    credentials: 'include'
                });
                const data = await res.json();
                if (res.ok) {
                    showMessage(data.message || 'Test reminder email delivered!');
                    await loadDonorEmailStatus(currentDonorUser);
                } else {
                    showError(data.error || 'Could not deliver test email');
                }
            } catch (e) {
                showError('Network error sending test email');
            } finally {
                testSendBtn.disabled = false;
                testSendBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Send Me a Test Reminder';
            }
        });
    }
}

async function loadDonorEmailStatus(user) {
    if (!user) return;
    const emailSpan = document.getElementById('donorRegisteredEmailSpan');
    const optBtn = document.getElementById('donorOptOutToggleBtn');
    const recentList = document.getElementById('donorRecentEmailsList');

    if (emailSpan) {
        emailSpan.textContent = user.email || 'No email registered';
    }

    try {
        const res = await fetch('/api/donor/email-status', { credentials: 'include' });
        if (!res.ok) return;
        const data = await res.json();

        if (optBtn) {
            if (data.is_opted_out) {
                optBtn.innerHTML = '<i class="fas fa-toggle-off text-muted"></i> Opted Out';
                optBtn.style.background = '#F1F5F9';
                optBtn.style.color = '#64748B';
                optBtn.style.border = '1px solid #CBD5E1';
                optBtn.title = 'Click to Opt-In to friendly donation reminders';
            } else {
                optBtn.innerHTML = '<i class="fas fa-toggle-on text-success" style="color:#16A34A;"></i> Opted In';
                optBtn.style.background = '#ECFDF5';
                optBtn.style.color = '#047857';
                optBtn.style.border = '1px solid #A7F3D0';
                optBtn.title = 'Click to Opt-Out of routine reminders';
            }
        }

        if (recentList) {
            if (!data.recent_emails || data.recent_emails.length === 0) {
                recentList.innerHTML = '<p class="text-muted" style="margin:0.25rem 0; font-size:0.85rem;"><i class="fas fa-info-circle"></i> No recent emails recorded yet. Automatic emails will appear here when triggered.</p>';
            } else {
                recentList.innerHTML = '<div style="display:flex; flex-direction:column; gap:0.5rem;">' +
                    data.recent_emails.map(e => `
                        <div style="display:flex; justify-content:space-between; align-items:center; padding:0.5rem 0.75rem; background:#FFFFFF; border:1px solid #E2E8F0; border-radius:6px;">
                            <div>
                                <span style="font-weight:600; color:#1E293B;">${escapeHtml(e.subject || 'CodeRed Notification')}</span>
                                <span style="display:inline-block; margin-left:0.5rem; font-size:0.75rem; background:#F1F5F9; color:#475569; padding:2px 6px; border-radius:4px;">${escapeHtml(e.type || 'email')}</span>
                            </div>
                            <div style="display:flex; align-items:center; gap:0.5rem; font-size:0.8rem; color:#64748B;">
                                <span style="color:#16A34A;"><i class="fas fa-check-circle"></i> ${escapeHtml(e.status)}</span>
                                <span>${e.sent_at ? new Date(e.sent_at).toLocaleDateString() : ''}</span>
                            </div>
                        </div>
                    `).join('') +
                    '</div>';
            }
        }
    } catch (err) {
        console.warn('Error loading donor email status:', err);
    }
}

function escapeHtml(s) {
    return String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}
