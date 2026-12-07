// Import API modules for drives
import { drivesApi } from './api.js';
import { getCurrentUser, enforceSessionSecurity } from './auth.js';
console.log('[requests.js] Loaded v2');

// DOM Elements
const elements = {
    totalRequestsCount: document.getElementById('total-requests-count'),
    completedRequestsCount: document.getElementById('completed-requests-count'),
    pendingRequestsCount: document.getElementById('pending-requests-count'),
    cancelledRequestsCount: document.getElementById('cancelled-requests-count'),
    highPriorityCount: document.getElementById('high-priority-count'),
    mediumPriorityCount: document.getElementById('medium-priority-count'),
    lowPriorityCount: document.getElementById('low-priority-count'),
    recentRequestsBody: document.getElementById('recent-requests-body'),
    requestDetailsModal: document.getElementById('requestDetailsModal'),
    closeModalBtn: document.querySelector('.close-modal'),
    addRequestForm: document.querySelector('.add-request-form'),
    allDrivesBody: document.getElementById('all-drives-body')
};

// In-memory cache for drives to power the details modal
let REQUEST_CACHE = [];

// Normalize backend status variants to canonical values used by the UI logic
function normalizeStatus(raw = '') {
    const s = String(raw || '').trim().toLowerCase().replace(/\s+/g, '_');
    if (s === 'canceled') return 'cancelled';
    if (s === 'upcoming') return 'upcoming';
    if (s === 'active') return 'active';
    if (s === 'completed') return 'completed';
    if (s === 'cancelled') return 'cancelled';
    return s || 'upcoming';
}

// --- Helpers to compute and render dashboard stats for drives ---
function calculateDriveStats(items = []) {
    const stats = {
        total: items.length,
        pending: 0, // using 'upcoming' for pending slot in UI
        completed: 0,
        cancelled: 0,
    };
    for (const it of items) {
        const s = (it.status || '').toLowerCase();
        if (s === 'upcoming') stats.pending++;
        else if (s === 'completed') stats.completed++;
        else if (s === 'cancelled') stats.cancelled++;
    }
    return stats;
}

// No reject flow for drives

/**
 * Cancel an active drive
 */
async function cancelRequest(requestId) {
    try {
        console.log('cancelDrive() invoked with param id:', requestId);
        const idFromDom = document.getElementById('requestId').dataset.id || '';
        const effectiveRequestId = String(requestId || idFromDom).replace(/^DRV/, '');
        console.log('cancelDrive() effectiveRequestId:', effectiveRequestId);

        if (!effectiveRequestId) {
            alert('Missing request id');
            return;
        }

        console.log('cancelDrive() showing confirm');
        if (!confirm('Are you sure you want to cancel this drive?')) { console.log('cancelDrive() user cancelled'); return; }
        console.log('cancelDrive() proceeding with update');

        const actionContainer = getActionContainer();
        if (actionContainer) {
            actionContainer.innerHTML = '<button class="action-btn" disabled><i class="fas fa-spinner fa-spin"></i> Processing...</button>';
        }

        console.log('Cancelling drive via API PUT', effectiveRequestId);
        await drivesApi.update(effectiveRequestId, { status: 'cancelled' });

        // Update UI
        const statusElement = document.getElementById('status');
        statusElement.textContent = 'Cancelled';

        alert('Drive cancelled successfully!');
        elements.requestDetailsModal.style.display = 'none';
        await Promise.all([loadRequestStats(), loadRecentRequests()]);
    } catch (err) {
        console.error('Cancel drive error:', err);
        alert(`Failed to cancel drive: ${err.message || err}`);
    }
}

// Helpers for action rendering
function getActionContainer() {
    // Prefer stable container if already assigned
    const stable = document.getElementById('actionContainer');
    if (stable) return stable;

    // Fallback: try to locate via the original accept button
    const acceptBtn = document.querySelector('.accept-btn');
    if (acceptBtn && acceptBtn.parentElement) return acceptBtn.parentElement;

    // Fallback 2: scan rows in the modal to find the 'Action:' label and return its value cell
    const modal = elements.requestDetailsModal;
    if (modal) {
        const rows = modal.querySelectorAll('.request-details .row');
        for (const row of rows) {
            const label = row.querySelector('.label');
            const value = row.querySelector('.value');
            if (label && value && (label.textContent || '').trim().toLowerCase() === 'action:') {
                value.id = 'actionContainer';
                return value;
            }
        }
    }
    return null;
}

function renderActionButtons(req) {
    const container = getActionContainer();
    if (!container) return;
    const status = normalizeStatus(req?.status || 'upcoming');
    console.log('Rendering action buttons for status:', status, 'container:', container);

    if (status === 'upcoming') {
        container.innerHTML = '';
        const acceptButton = document.createElement('button');
        acceptButton.className = 'action-btn accept-btn';
        acceptButton.innerHTML = '<i class="fas fa-check"></i> Accept';
        container.appendChild(acceptButton);
    } else if (status === 'active') {
        container.innerHTML = '';
        const cancelButton = document.createElement('button');
        cancelButton.className = 'action-btn cancel-btn';
        cancelButton.style.cssText = 'background:#6c757d;border:1px solid #6c757d';
        cancelButton.innerHTML = '<i class="fas fa-ban"></i> Cancel';
        container.appendChild(cancelButton);
    } else {
        // For completed/cancelled/rejected: no actions
        container.innerHTML = '';
    }
}

function calculateStatusBreakdown(items = []) {
    // Reuse existing UI counters: high -> upcoming, medium -> active, low -> completed
    const breakdown = { high: 0, medium: 0, low: 0 };
    for (const it of items) {
        const s = (it.status || '').toLowerCase();
        if (s === 'upcoming') breakdown.high++;
        else if (s === 'active') breakdown.medium++;
        else if (s === 'completed') breakdown.low++;
    }
    return breakdown;
}

function updateStatsUI(totals, priorities) {
    // Safely update counts if elements exist
    if (elements.totalRequestsCount) elements.totalRequestsCount.textContent = String(totals.total ?? 0);
    if (elements.completedRequestsCount) elements.completedRequestsCount.textContent = String(totals.completed ?? 0);
    if (elements.pendingRequestsCount) elements.pendingRequestsCount.textContent = String(totals.pending ?? 0);
    if (elements.cancelledRequestsCount) elements.cancelledRequestsCount.textContent = String(totals.cancelled ?? 0);

    if (elements.highPriorityCount) elements.highPriorityCount.textContent = String(priorities.high ?? 0);
    if (elements.mediumPriorityCount) elements.mediumPriorityCount.textContent = String(priorities.medium ?? 0);
    if (elements.lowPriorityCount) elements.lowPriorityCount.textContent = String(priorities.low ?? 0);
}

// Initialize the page
document.addEventListener('DOMContentLoaded', async () => {
    try {
        const user = await enforceSessionSecurity(['admin', 'manager']);
        if (!user) return;
    } catch (_) {
        window.location.replace('login.html?redirect=requests.html');
        return;
    }

    Promise.all([
        loadRequestStats(),
        loadRecentRequests(),
        loadAllDrives()
    ]).catch(err => console.error('Failed to load drives data:', err));
    
    // Set up event listeners
    setupEventListeners();
});

/**
 * Load drive statistics from the API
 */
async function loadRequestStats() {
    try {
        const items = await drivesApi.getAll();
        REQUEST_CACHE = Array.isArray(items) ? items : [];

        // Calculate statistics
        const totals = calculateDriveStats(items);
        const priorities = calculateStatusBreakdown(items);
        
        // Update the UI
        updateStatsUI(totals, priorities);
    } catch (error) {
        console.error('Error loading drives stats:', error);
    }
}

/**
 * Load and render all drives into the All Drives table
 */
async function loadAllDrives() {
    try {
        const data = await drivesApi.getAll();
        renderAllDrives(data || []);
    } catch (error) {
        console.error('Error loading all drives:', error);
    }
}

function renderAllDrives(drives = []) {
    const tbody = elements.allDrivesBody;
    if (!tbody) return;
    tbody.innerHTML = '';
    if (!Array.isArray(drives) || drives.length === 0) {
        const row = document.createElement('tr');
        row.innerHTML = '<td colspan="7" class="text-center">No drives found</td>';
        tbody.appendChild(row);
        return;
    }
    drives.forEach(drive => {
        const startStr = drive.start_date ? new Date(drive.start_date).toLocaleDateString() : '';
        const endStr = drive.end_date ? new Date(drive.end_date).toLocaleDateString() : '';
        const row = document.createElement('tr');
        row.innerHTML = `
            <td>DRV${drive.id}</td>
            <td>${(drive.initiator_name || drive.manager_name || '').toString() || 'N/A'}</td>
            <td>${drive.location || 'N/A'}</td>
            <td>${startStr}</td>
            <td>${endStr}</td>
            <td>${drive.blood_units_collected ?? 0}</td>
            <td>${drive.total_donors ?? 0}</td>
            <td>${drive.team_size ?? 0}</td>
        `;
        tbody.appendChild(row);
    });
}

/**
 * Load recent drives from the API
 */
async function loadRecentRequests() {
    try {
        const data = await drivesApi.getAll();
        REQUEST_CACHE = Array.isArray(data) ? data : [];
        renderRecentRequests(REQUEST_CACHE.slice(0, 10));
    } catch (error) {
        console.error('Error loading recent drives:', error);
    }
}

/**
 * Render recent drives in the table
 */
function renderRecentRequests(drives) {
    const tbody = elements.recentRequestsBody;
    if (!tbody) return;
    tbody.innerHTML = '';

    if (!Array.isArray(drives) || drives.length === 0) {
        const row = document.createElement('tr');
        row.innerHTML = '<td colspan="8" class="text-center">No recent drives</td>';
        tbody.appendChild(row);
        return;
    }

    drives.forEach(drive => {
        const row = document.createElement('tr');
        const startStr = drive.start_date ? new Date(drive.start_date).toLocaleDateString() : '';
        const endStr = drive.end_date ? new Date(drive.end_date).toLocaleDateString() : '';

        row.innerHTML = `
            <td>DRV${drive.id}</td>
            <td>${(drive.initiator_name || drive.manager_name || '').toString() || 'N/A'}</td>
            <td>${drive.location || 'N/A'}</td>
            <td>${startStr}</td>
            <td>${endStr}</td>
            <td>${drive.status || 'upcoming'}</td>
            <td>${drive.team_size ?? 0}</td>
            <td>
                <button class="action-btn view-btn" data-request-id="${drive.id}">
                    <i class="fas fa-eye"></i> View
                </button>
            </td>
        `;
        tbody.appendChild(row);
    });

    // Add event listeners to view buttons
    document.querySelectorAll('.view-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const requestId = btn.getAttribute('data-request-id');
            showRequestDetails(requestId);
        });
    });
}

/**
 * Show drive details in the modal and render actions
 */
function showRequestDetails(requestId) {
    // Show modal with request details
    elements.requestDetailsModal.style.display = 'block';
    
    // Lookup request and populate modal
    const req = REQUEST_CACHE.find(r => String(r.id) === String(requestId));
    const idEl = document.getElementById('requestId');
    idEl.textContent = `DRV${requestId}`;
    idEl.dataset.id = String(requestId);
    const map = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v ?? 'N/A'; };
    map('initiatorName', req?.initiator_name || req?.manager_name);
    map('initiatorEmail', req?.initiator_email);
    map('managerName', req?.manager_name);
    map('status', req?.status || 'upcoming');
    map('location', req?.location || '');
    map('teamSize', req?.team_size ?? 0);
    map('startDate', req?.start_date ? new Date(req.start_date).toLocaleDateString() : '');
    map('endDate', req?.end_date ? new Date(req.end_date).toLocaleDateString() : '');
    map('unitsCollected', req?.blood_units_collected ?? 0);
    const coordinatorsVal = Array.isArray(req?.coordinators) ? req.coordinators.join(', ') : 'N/A';
    map('coordinators', coordinatorsVal);

    // Ensure we have a stable action container id for later renders
    try {
        // Prefer the 'Action:' row's value cell explicitly
        const modal = elements.requestDetailsModal;
        const rows = modal ? modal.querySelectorAll('.request-details .row') : [];
        let set = false;
        rows.forEach(row => {
            const label = row.querySelector('.label');
            const value = row.querySelector('.value');
            if (!set && label && value && (label.textContent || '').trim().toLowerCase() === 'action:') {
                value.id = 'actionContainer';
                set = true;
            }
        });
        if (!set) {
            const initialAcceptBtn = document.querySelector('.accept-btn');
            if (initialAcceptBtn && initialAcceptBtn.parentElement) {
                initialAcceptBtn.parentElement.id = 'actionContainer';
            }
        }
    } catch {}

    // Render action buttons according to current drive status
    renderActionButtons(req);
}

/**
 * Accept a drive (mark as active)
 */
async function acceptRequest(requestId) {
    try {
        console.log('acceptDrive() invoked with param id:', requestId);
        const idFromDom = document.getElementById('requestId').dataset.id || '';
        const effectiveRequestId = String(requestId || idFromDom).replace(/^DRV/, '');
        console.log('acceptDrive() effectiveRequestId:', effectiveRequestId);
        
        if (!effectiveRequestId) {
            alert('Missing request id');
            return;
        }

        console.log('acceptDrive() showing confirm');
        if (!confirm('Are you sure you want to accept this drive?')) { console.log('acceptDrive() user cancelled'); return; }
        console.log('acceptDrive() proceeding with update');

        const actionContainer = getActionContainer();
        if (actionContainer) {
            actionContainer.innerHTML = '<button class="action-btn" disabled><i class="fas fa-spinner fa-spin"></i> Processing...</button>';
        }

        console.log('Accepting drive via API PUT', effectiveRequestId);
        await drivesApi.update(effectiveRequestId, { status: 'active' });

        const statusElement = document.getElementById('status');
        statusElement.textContent = 'Active';

        alert('Drive accepted successfully!');
        elements.requestDetailsModal.style.display = 'none';

        await Promise.all([loadRequestStats(), loadRecentRequests()]);
    } catch (err) {
        console.error('Accept drive error:', err);
        alert(`Failed to accept drive: ${err.message || err}`);
    }
}

/**
 * Handle API errors
 */
function handleApiError(response) {
    if (response.status === 401 || response.status === 403) {
        window.location.href = 'login.html';
        return;
    }
    console.error(`API error: ${response.status}`);
}

/**
 * Set up event listeners
 */
function setupEventListeners() {
    // Modal close button
    if (elements.closeModalBtn) {
        elements.closeModalBtn.onclick = function() {
            elements.requestDetailsModal.style.display = 'none';
        };
    }
    
    // Close modal when clicking outside
    window.onclick = function(event) {
        if (event.target == elements.requestDetailsModal) {
            elements.requestDetailsModal.style.display = 'none';
        }
    };
    
    // Delegate action button clicks inside modal to ensure handlers always fire
    if (elements.requestDetailsModal) {
        elements.requestDetailsModal.addEventListener('click', (e) => {
            const target = e.target.closest('button');
            if (!target) return;
            const idFromDom = document.getElementById('requestId')?.dataset.id;
            try {
                if (target.classList.contains('accept-btn')) {
                    console.log('Delegated: Accept drive clicked for id', idFromDom);
                    setTimeout(() => acceptRequest(idFromDom), 0);
                } else if (target.classList.contains('cancel-btn')) {
                    console.log('Delegated: Cancel drive clicked for id', idFromDom);
                    setTimeout(() => cancelRequest(idFromDom), 0);
                }
            } catch (err) {
                console.error('Delegated click error:', err);
            }
        });
    }
    
    // Form submission
    if (elements.addRequestForm) {
        elements.addRequestForm.addEventListener('submit', function(e) {
            e.preventDefault();
            // Add form submission logic here
            alert('Request added successfully!');
            elements.addRequestForm.reset();
        });
    }
}

// (Removed duplicate renderActionButtons that targeted #action-buttons)

// Export functions for potential use in other modules
export {
    loadRequestStats,
    loadRecentRequests,
    showRequestDetails,
    acceptRequest,
    cancelRequest
};