import { authService, logout } from './auth.js';
import { showMessage } from './utils.js';
import { adminApi } from './api.js';

// --- Helper Functions ---

/**
 * Fetches data from a specified API endpoint.
 * @param {string} endpoint The API endpoint to fetch from.
 * @returns {Promise<any>} The JSON response from the server.
 */
async function fetchData(endpoint) {
    try {
        const response = await fetch(endpoint, {
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
        });
        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || `Failed to fetch from ${endpoint}`);
        }
        return await response.json();
    } catch (error) {
        console.error(`API Error fetching from ${endpoint}:`, error);
        showMessage(`Could not load data for ${endpoint.split('/').pop()}. Please refresh.`, 'error');
        throw error;
    }
}

/**
 * Formats a date string into a more readable format.
 * @param {string | null} dateString The date string to format.
 * @returns {string} The formatted date or 'N/A'.
 */
const formatDate = (dateString) => dateString ? new Date(dateString).toLocaleDateString() : 'N/A';

/**
 * Formats a datetime string into a more readable format.
 * @param {string | null} dateTimeString The datetime string to format.
 * @returns {string} The formatted datetime or 'N/A'.
 */
const formatDateTime = (dateTimeString) => dateTimeString ? new Date(dateTimeString).toLocaleString() : 'N/A';

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function roleBadgeClass(role) {
    return `role-badge role-${(role || 'donor').replace(/_/g, '_')}`;
}

function formatRoleLabel(role) {
    return (role || 'donor').replace(/_/g, ' ');
}

let allUsers = [];
let allDonors = [];
let currentAdminId = null;
const userNameById = new Map();


// --- Data Population Functions ---

async function populateStats() {
    const stats = await fetchData('/api/admin/stats');
    const n = (v) => {
        const num = typeof v === 'number' ? v : parseInt(v, 10);
        return Number.isFinite(num) ? num : 0;
    };
    document.getElementById('total-donors').textContent = n(stats.total_donors);
    document.getElementById('active-donors').textContent = n(stats.active_donors);
    document.getElementById('total-units').textContent = n(stats.total_blood_units);
    document.getElementById('expired-units').textContent = n(stats.expired_units);
    document.getElementById('pending-tests').textContent = n(stats.pending_tests);
    document.getElementById('total-requests').textContent = n(stats.total_requests);
    document.getElementById('pending-requests').textContent = n(stats.pending_requests);
    document.getElementById('completed-requests').textContent = n(stats.completed_requests);
    document.getElementById('cancelled-requests').textContent = n(stats.cancelled_requests);
    const upcomingEl = document.getElementById('upcoming-donations');
    const pendingVerifyEl = document.getElementById('pending-verifications');
    if (upcomingEl) upcomingEl.textContent = n(stats.upcoming_donations);
    if (pendingVerifyEl) pendingVerifyEl.textContent = n(stats.pending_verifications);
}

async function populateDonorsTable() {
    const tbody = document.getElementById('donors-table-body');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="7">Loading...</td></tr>';

    try {
        const [donors, stats] = await Promise.all([
            adminApi.getDonors(),
            adminApi.getStats().catch(() => null),
        ]);
        allDonors = Array.isArray(donors) ? donors : [];
        renderDonorStats(allDonors, stats);
        renderBloodTypeStats(allDonors);
        renderDonorsTable(allDonors);
    } catch (error) {
        console.error('Failed to load donor data:', error);
        tbody.innerHTML = '<tr><td colspan="7">Failed to load donors. Please refresh.</td></tr>';
        throw error;
    }
}

function renderDonorStats(donors, stats = null) {
    const total = donors.length;
    const active = donors.filter(
        (d) => d.last_donated && new Date(Date.now() - 365 * 24 * 60 * 60 * 1000) < new Date(d.last_donated)
    ).length;
    const upcoming = stats?.upcoming_donations ?? donors.reduce((sum, d) => sum + (d.upcoming_donations || 0), 0);

    const totalEl = document.getElementById('total-donors');
    const activeEl = document.getElementById('active-donors');
    const upcomingEl = document.getElementById('upcoming-donations');
    const pendingEl = document.getElementById('pending-verifications');

    if (totalEl) totalEl.textContent = String(total);
    if (activeEl) activeEl.textContent = String(active);
    if (upcomingEl) upcomingEl.textContent = String(upcoming);
    if (pendingEl) pendingEl.textContent = String(stats?.pending_verifications ?? 0);
}

function renderBloodTypeStats(donors) {
    const container = document.getElementById('blood-type-stats');
    if (!container) return;

    container.innerHTML = '';
    const counts = donors.reduce((acc, d) => {
        const bt = d.blood_type || 'Unknown';
        acc[bt] = (acc[bt] || 0) + 1;
        return acc;
    }, {});

    const colorMap = {
        'A+': '#FF6B6B', 'A-': '#FF8E8E',
        'B+': '#45B7D1', 'B-': '#6ECFF5',
        'AB+': '#FFEEAD', 'AB-': '#FFF3C4',
        'O+': '#4ECDC4', 'O-': '#7BDFD9',
        Unknown: '#9CA3AF',
    };

    Object.entries(counts).forEach(([bloodType, count]) => {
        const card = document.createElement('div');
        card.className = 'stat-card';
        const color = colorMap[bloodType] || '#9CA3AF';
        card.innerHTML = `
            <div class="stat-icon"><i class="fas fa-tint" style="color: ${color};"></i></div>
            <div class="stat-number">${count}</div>
            <div class="stat-label">${escapeHtml(bloodType)}</div>
        `;
        container.appendChild(card);
    });
}

function renderDonorsTable(donors) {
    const tbody = document.getElementById('donors-table-body');
    if (!tbody) return;

    tbody.innerHTML = '';
    if (!donors.length) {
        tbody.innerHTML = '<tr><td colspan="7">No donors found.</td></tr>';
        return;
    }

    donors.forEach((donor) => {
        const row = tbody.insertRow();
        const joined = donor.created_at ? new Date(donor.created_at).toLocaleDateString() : 'N/A';
        const isActive = donor.last_donated
            && new Date(Date.now() - 365 * 24 * 60 * 60 * 1000) < new Date(donor.last_donated);
        const statusClass = isActive ? 'status-completed' : 'status-pending';

        row.innerHTML = `
            <td>${donor.id}</td>
            <td>${escapeHtml(donor.full_name)}</td>
            <td>${escapeHtml(donor.blood_type || 'N/A')}</td>
            <td>${joined}</td>
            <td>${escapeHtml(donor.phone_number || 'N/A')}</td>
            <td><span class="status-badge ${statusClass}">${isActive ? 'Active' : 'Inactive'}</span></td>
            <td>
                <button type="button" class="action-btn view-btn" data-donor-id="${donor.id}">
                    <i class="fas fa-eye"></i> View
                </button>
            </td>
        `;
    });
}

function openDonorDetailsModal(donorId) {
    const donor = allDonors.find((item) => item.id === donorId);
    if (!donor) return;

    const lastDonated = donor.last_donated
        ? new Date(donor.last_donated).toLocaleDateString()
        : 'Never';
    const isActive = donor.last_donated
        && new Date(Date.now() - 365 * 24 * 60 * 60 * 1000) < new Date(donor.last_donated);

    document.getElementById('donorId').textContent = donor.id;
    document.getElementById('donorName').textContent = donor.full_name || 'N/A';
    document.getElementById('bloodType').textContent = donor.blood_type || 'N/A';
    document.getElementById('donorStatus').textContent = isActive ? 'Active' : 'Inactive';
    document.getElementById('lastDonation').textContent = lastDonated;
    document.getElementById('totalDonations').textContent = String(donor.total_donations ?? 0);
    document.getElementById('contactNumber').textContent = donor.phone_number || 'N/A';
    document.getElementById('email').textContent = donor.email || 'N/A';
    document.getElementById('address').textContent = donor.city || 'N/A';

    const modal = document.getElementById('donorDetailsModal');
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
}

function closeDonorDetailsModal() {
    const modal = document.getElementById('donorDetailsModal');
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
}

function setupDonorManagement() {
    const donorsTable = document.getElementById('donors-table');
    const closeDonorModalBtn = document.getElementById('closeDonorModalBtn');
    const donorModal = document.getElementById('donorDetailsModal');

    if (donorsTable) {
        donorsTable.addEventListener('click', (event) => {
            const viewBtn = event.target.closest('.view-btn');
            if (viewBtn) {
                openDonorDetailsModal(Number(viewBtn.dataset.donorId));
            }
        });
    }

    if (closeDonorModalBtn) {
        closeDonorModalBtn.addEventListener('click', closeDonorDetailsModal);
    }

    if (donorModal) {
        donorModal.addEventListener('click', (event) => {
            if (event.target === donorModal) {
                closeDonorDetailsModal();
            }
        });
    }
}

async function populateSecuritySection() {
    await Promise.all([
        populateSecurityStats(),
        populateAuditLogs(),
    ]);
}

async function populateSecurityStats() {
    try {
        const stats = await adminApi.getSecurityStats();
        document.getElementById('active-users-count').textContent = stats.active_users || 0;
        document.getElementById('login-attempts-count').textContent = stats.total_login_attempts || 0;
        document.getElementById('security-alerts-count').textContent = stats.recent_security_alerts || 0;
        document.getElementById('system-integrity').textContent = `${stats.system_integrity || 0}%`;
    } catch (error) {
        console.error('Failed to fetch security stats:', error);
        ['active-users-count', 'login-attempts-count', 'security-alerts-count', 'system-integrity']
            .forEach((id) => {
                const el = document.getElementById(id);
                if (el) el.textContent = '—';
            });
        throw error;
    }
}

async function populateAuditLogs() {
    const tbody = document.getElementById('audit-log-body');
    if (!tbody) return;

    try {
        const users = await adminApi.getUsers();
        userNameById.clear();
        (Array.isArray(users) ? users : []).forEach((user) => {
            if (user && typeof user.id !== 'undefined') {
                userNameById.set(user.id, user.full_name || user.email || `User #${user.id}`);
            }
        });

        const logs = await adminApi.getRecentSecurityEvents(20);
        const filtered = (Array.isArray(logs) ? logs : []).filter((log) => log && log.location !== 'logout');
        renderAuditLogs(filtered);
    } catch (error) {
        console.error('Failed to fetch audit logs:', error);
        tbody.innerHTML = '<tr><td colspan="5">Failed to load audit logs. Please refresh.</td></tr>';
        throw error;
    }
}

function renderAuditLogs(logs) {
    const tbody = document.getElementById('audit-log-body');
    if (!tbody) return;

    if (!logs.length) {
        tbody.innerHTML = '<tr><td colspan="5">No audit logs found.</td></tr>';
        return;
    }

    tbody.innerHTML = logs.map((log) => {
        const date = log.login_time ? new Date(log.login_time) : new Date();
        const isSuccess = String(log.status).toLowerCase() === 'success';
        const statusClass = isSuccess ? 'status-success' : 'status-failed';
        const displayName = userNameById.get(log.user_id) || (log.user_id ? `User #${log.user_id}` : 'System');

        return `
            <tr>
                <td>${log.id ?? '—'}</td>
                <td>${escapeHtml(displayName)}</td>
                <td>${escapeHtml(log.ip_address || 'N/A')}</td>
                <td><span class="status-badge ${statusClass}">${isSuccess ? 'Success' : 'Failed'}</span></td>
                <td>${formatDateTime(log.login_time)}</td>
            </tr>
        `;
    }).join('');
}

const SECTION_META = {
    'donor-management': {
        title: 'Donor Management',
        description: 'Track donor counts, activity, and blood type distribution across the network.',
    },
    'blood-bank': {
        title: 'Blood Bank Management',
        description: 'Overview of inventory levels, transfers, and testing status across facilities.',
    },
    requests: {
        title: 'Drive Management',
        description: 'Monitor upcoming, active, and completed blood drives across the platform.',
    },
    'user-management': {
        title: 'User Management',
        description: 'View, filter, edit roles, and manage all registered platform users.',
    },
    'system-usage': {
        title: 'System Monitoring',
        description: 'Live app CPU, RAM, and server network activity for production health checks.',
    },
    security: {
        title: 'Security Management',
        description: 'Monitor login activity, security alerts, and platform integrity from one view.',
    },
};

function updateAdminHero(sectionId) {
    const meta = SECTION_META[sectionId] || SECTION_META['donor-management'];
    const titleEl = document.getElementById('admin-hero-title');
    const descEl = document.getElementById('admin-hero-desc');
    const eyebrowEl = document.getElementById('admin-hero-eyebrow');

    if (titleEl) titleEl.textContent = meta.title;
    if (descEl) descEl.textContent = meta.description;
    if (eyebrowEl) eyebrowEl.textContent = 'Admin Dashboard';
}

function showDashboardSection(sectionId) {
    const sections = document.querySelectorAll('.dashboard-section');
    const links = document.querySelectorAll('.sidebar-nav .sidebar-link[href^="#"]');
    const targetId = SECTION_META[sectionId] ? sectionId : 'donor-management';

    sections.forEach((section) => {
        section.classList.toggle('is-active', section.id === targetId);
    });

    links.forEach((link) => {
        link.classList.toggle('active', link.getAttribute('href') === `#${targetId}`);
    });

    updateAdminHero(targetId);
    history.replaceState(null, '', `#${targetId}`);

    if (targetId === 'system-usage') {
        startSystemMonitoring();
    } else {
        stopSystemMonitoring();
    }
}

function setupSidebarNavigation() {
    const links = document.querySelectorAll('.sidebar-nav .sidebar-link[href^="#"]');
    const initialSection = window.location.hash.slice(1) || 'donor-management';

    links.forEach((link) => {
        link.addEventListener('click', (event) => {
            event.preventDefault();
            const targetId = link.getAttribute('href').slice(1);
            if (!document.getElementById(targetId)) return;
            showDashboardSection(targetId);
        });
    });

    showDashboardSection(initialSection);

    window.addEventListener('hashchange', () => {
        showDashboardSection(window.location.hash.slice(1) || 'donor-management');
    });
}

async function populateBloodUnitsTable() {
    const units = await fetchData('/api/admin/blood-units');
    const tableBody = document.querySelector('#blood-inventory-table tbody');
    if (!tableBody) return;
    tableBody.innerHTML = '';
    units.forEach(unit => {
        const row = tableBody.insertRow();
        row.innerHTML = `
            <td>${unit.blood_type}</td>
            <td>${unit.units_available}</td>
            <td>${formatDate(unit.expiry_date)}</td>
            <td><span class="status-badge status-${(unit.status || '').toLowerCase().replace('_', '-')}">${(unit.status || '').replace('_', ' ')}</span></td>
        `;
    });
}

async function populateRequestsTable() {
    // Now shows drives
    const drives = await fetchData('/api/drives');
    const tableBody = document.querySelector('#recent-requests-table tbody');
    if (!tableBody) return;
    tableBody.innerHTML = '';
    drives.forEach(drive => {
        const row = tableBody.insertRow();
        row.innerHTML = `
            <td>DRV${drive.id}</td>
            <td>${drive.initiator_name || 'N/A'}</td>
            <td>${drive.location || 'N/A'}</td>
            <td>${formatDate(drive.start_date)}</td>
            <td>${formatDate(drive.end_date)}</td>
            <td><span class="status-badge status-${(drive.status || '').toLowerCase()}">${drive.status || ''}</span></td>
            <td>${drive.team_size ?? 0}</td>
        `;
    });
}

async function populateLoginActivityTable() {
    await populateSecuritySection();
}

function renderUserStats(users) {
    const counts = users.reduce((acc, user) => {
        const role = user.role || 'donor';
        acc.total += 1;
        if (role === 'admin') acc.admin += 1;
        if (role === 'manager') acc.manager += 1;
        if (role === 'blood_bank') acc.blood_bank += 1;
        return acc;
    }, { total: 0, admin: 0, manager: 0, blood_bank: 0 });

    document.getElementById('total-users').textContent = String(counts.total);
    document.getElementById('admin-users').textContent = String(counts.admin);
    document.getElementById('manager-users').textContent = String(counts.manager);
    document.getElementById('blood-bank-users').textContent = String(counts.blood_bank);
}

function renderUsersTable(users) {
    const tableBody = document.querySelector('#users-table tbody');
    if (!tableBody) return;
    tableBody.innerHTML = '';

    if (!users.length) {
        tableBody.innerHTML = '<tr><td colspan="7">No users found.</td></tr>';
        return;
    }

    users.forEach(user => {
        const row = tableBody.insertRow();
        const isSelf = currentAdminId === user.id;
        row.innerHTML = `
            <td>${user.id}</td>
            <td>${escapeHtml(user.full_name)}</td>
            <td>${escapeHtml(user.email)}</td>
            <td>${escapeHtml(user.phone_number || 'N/A')}</td>
            <td><span class="${roleBadgeClass(user.role)}">${escapeHtml(formatRoleLabel(user.role))}</span></td>
            <td>${formatDate(user.created_at)}</td>
            <td>
                <button class="action-btn edit-btn" data-user-id="${user.id}">Edit</button>
                <button class="action-btn delete-btn" data-user-id="${user.id}" ${isSelf ? 'disabled title="Cannot delete your own account"' : ''}>Delete</button>
            </td>
        `;
    });
}

async function populateUsersTable(roleFilter = '') {
    const tableBody = document.querySelector('#users-table tbody');
    try {
        const users = await adminApi.getUsers(roleFilter || null);
        if (!Array.isArray(users)) {
            throw new Error('Invalid users response from server. Restart the backend and refresh the page.');
        }
        allUsers = users;
        renderUserStats(allUsers);
        renderUsersTable(allUsers);
    } catch (error) {
        console.error('Failed to load users:', error);
        if (tableBody) {
            tableBody.innerHTML = `<tr><td colspan="7">${escapeHtml(error.message || 'Failed to load users.')}</td></tr>`;
        }
        throw error;
    }
}

function openUserEditModal(userId) {
    const user = allUsers.find(item => item.id === userId);
    if (!user) return;

    document.getElementById('edit-user-id').value = String(user.id);
    document.getElementById('edit-user-name').value = user.full_name || '';
    document.getElementById('edit-user-email').value = user.email || '';
    document.getElementById('edit-user-phone').value = user.phone_number || '';
    document.getElementById('edit-user-role').value = user.role || 'donor';

    const modal = document.getElementById('userEditModal');
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
}

function closeUserEditModal() {
    const modal = document.getElementById('userEditModal');
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
}

async function handleUserEditSubmit(event) {
    event.preventDefault();

    const userId = Number(document.getElementById('edit-user-id').value);
    const payload = {
        full_name: document.getElementById('edit-user-name').value.trim(),
        phone_number: document.getElementById('edit-user-phone').value.trim(),
        role: document.getElementById('edit-user-role').value,
    };

    try {
        await adminApi.updateUser(userId, payload);
        showMessage('User updated successfully.', 'success');
        closeUserEditModal();
        const roleFilter = document.getElementById('user-role-filter')?.value || '';
        await populateUsersTable(roleFilter);
    } catch (error) {
        showMessage(error.message || 'Failed to update user.', 'error');
    }
}

async function handleDeleteUser(userId) {
    const user = allUsers.find(item => item.id === userId);
    if (!user) return;

    const confirmed = window.confirm(`Delete user "${user.full_name}"? This cannot be undone.`);
    if (!confirmed) return;

    try {
        await adminApi.deleteUser(userId);
        showMessage('User deleted successfully.', 'success');
        const roleFilter = document.getElementById('user-role-filter')?.value || '';
        await populateUsersTable(roleFilter);
    } catch (error) {
        showMessage(error.message || 'Failed to delete user.', 'error');
    }
}

function setupUserManagement() {
    const usersTable = document.getElementById('users-table');
    const roleFilter = document.getElementById('user-role-filter');
    const userEditForm = document.getElementById('userEditForm');
    const closeModalBtn = document.getElementById('closeUserModalBtn');
    const modal = document.getElementById('userEditModal');

    if (roleFilter) {
        roleFilter.addEventListener('change', async () => {
            try {
                await populateUsersTable(roleFilter.value);
            } catch (error) {
                console.error('Failed to filter users:', error);
            }
        });
    }

    if (usersTable) {
        usersTable.addEventListener('click', async (event) => {
            const editBtn = event.target.closest('.edit-btn');
            const deleteBtn = event.target.closest('.delete-btn');

            if (editBtn) {
                openUserEditModal(Number(editBtn.dataset.userId));
                return;
            }

            if (deleteBtn && !deleteBtn.disabled) {
                await handleDeleteUser(Number(deleteBtn.dataset.userId));
            }
        });
    }

    if (userEditForm) {
        userEditForm.addEventListener('submit', handleUserEditSubmit);
    }

    if (closeModalBtn) {
        closeModalBtn.addEventListener('click', closeUserEditModal);
    }

    if (modal) {
        modal.addEventListener('click', (event) => {
            if (event.target === modal) {
                closeUserEditModal();
            }
        });
    }
}

// ── CodeRed Project Monitoring Functions ───────────────────────────────────

let systemUpdateInterval = null;

async function populateSystemMetrics() {
    try {
        const metrics = await fetchData('/api/admin/system-metrics');
        const current = metrics.current;
        
        // Keep metric scope explicit: app CPU/RAM, server-wide network activity.
        updateSystemCardWithMB('cpu-usage', 'cpu-bar', current.cpu_percent, '%', current.cpu_usage_cores, ' cores');
        updateSystemCardWithMB('ram-usage', 'ram-bar', current.ram_percent, '%', current.ram_mb, ' MB (app)');
        updateSystemCardWithMB('bandwidth-usage', 'bandwidth-bar', current.network_speed_mb, ' MB/s', current.network_mb, ' total MB', 10);
        
    } catch (error) {
        console.error('Error fetching CodeRed project metrics:', error);
    }
}

function updateSystemCard(usageId, barId, value, unit) {
    const usageElement = document.getElementById(usageId);
    const barElement = document.getElementById(barId);
    
    if (usageElement && barElement) {
        usageElement.textContent = `${value}${unit}`;
        barElement.style.width = `${Math.min(value, 100)}%`;
        
        // Update bar color based on usage
        barElement.className = 'usage-fill';
        if (value > 90) {
            barElement.classList.add('danger');
        } else if (value > 80) {
            barElement.classList.add('warning');
        }
    }
}

function updateSystemCardWithMB(usageId, barId, percentValue, percentUnit, mbValue, mbUnit, barMax = 100) {
    const usageElement = document.getElementById(usageId);
    const barElement = document.getElementById(barId);
    
    if (usageElement && barElement) {
        usageElement.innerHTML = `${percentValue}${percentUnit}<br><small>${mbValue}${mbUnit}</small>`;
        const barPercent = barMax > 0 ? Math.min((percentValue / barMax) * 100, 100) : 0;
        barElement.style.width = `${barPercent}%`;
        
        // Update bar color based on usage
        barElement.className = 'usage-fill';
        if (percentValue > 90) {
            barElement.classList.add('danger');
        } else if (percentValue > 80) {
            barElement.classList.add('warning');
        }
    }
}

function startSystemMonitoring() {
    // Update immediately
    populateSystemMetrics();
    
    // Set up periodic updates
    systemUpdateInterval = setInterval(() => {
        populateSystemMetrics();
    }, 5000); // Update every 5 seconds
}

function stopSystemMonitoring() {
    if (systemUpdateInterval) {
        clearInterval(systemUpdateInterval);
        systemUpdateInterval = null;
    }
}

// Show a dashboard section by id (used for deep links)
function scrollToSection(sectionId) {
    showDashboardSection(sectionId);
}

// --- Dashboard Initialization ---

async function initializeDashboard() {
    const tasks = [
        populateStats(),
        populateDonorsTable(),
        populateBloodUnitsTable(),
        populateRequestsTable(),
        populateUsersTable(),
        populateLoginActivityTable()
    ];
    const results = await Promise.allSettled(tasks);
    const failures = results.filter(r => r.status === 'rejected');
    if (failures.length) {
        console.warn('Some dashboard widgets failed to load:', failures);
        showMessage('Some dashboard data failed to load. Other sections are shown.', 'warning');
    }

    // Monitoring starts only when the Monitoring section is active
    if (document.getElementById('system-usage')?.classList.contains('is-active')) {
        startSystemMonitoring();
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    // Initialize auth service and check for current user
    await authService.initPromise;
    const user = authService.currentUser;

    // Redirect if not logged in or not an admin
    if (!user) {
        window.location.href = '/login.html';
        return;
    }
    if (!user.is_admin) {
        window.location.href = '/dashboard.html';
        return;
    }

    currentAdminId = user.id;
    setupUserManagement();
    setupDonorManagement();
    setupSidebarNavigation();

    // Attach logout listener
    document.getElementById('logoutBtn').addEventListener('click', async (e) => {
        e.preventDefault();
        await logout();
        window.location.href = '/login.html';
    });

    // Load all dashboard data
    await initializeDashboard();
    
    // Clean up system monitoring when page is unloaded
    window.addEventListener('beforeunload', () => {
        stopSystemMonitoring();
    });
});
