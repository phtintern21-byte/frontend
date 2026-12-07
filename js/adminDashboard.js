import { authService, logout, enforceSessionSecurity } from './auth.js';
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
        tbody.innerHTML = '<tr><td colspan="8">No donors found.</td></tr>';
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
            <td><strong>${escapeHtml(donor.full_name)}</strong></td>
            <td><a href="mailto:${escapeHtml(donor.email || '')}" style="color: #b3263a; text-decoration: none; font-weight: 500;">${escapeHtml(donor.email || 'N/A')}</a></td>
            <td><span class="blood-type-badge">${escapeHtml(donor.blood_type || 'N/A')}</span></td>
            <td>${joined}</td>
            <td>${escapeHtml(donor.phone_number || 'N/A')}</td>
            <td><span class="status-badge ${statusClass}">${isActive ? 'Active' : 'Inactive'}</span></td>
            <td>
                <div style="display: flex; gap: 6px;">
                    <button type="button" class="action-btn view-btn" data-donor-id="${donor.id}">
                        <i class="fas fa-eye"></i> View
                    </button>
                    <button type="button" class="action-btn remind-donor-btn" data-donor-id="${donor.id}" style="background: #FFE4E6; color: #B3263A; border: 1px solid #FECDD3;" title="Send Blood Donation Reminder">
                        <i class="fas fa-paper-plane"></i> Remind
                    </button>
                </div>
            </td>
        `;
    });

    const donorSelect = document.getElementById('admin-select-donor');
    if (donorSelect && Array.isArray(donors)) {
        const cur = donorSelect.value;
        donorSelect.innerHTML = '<option value="">-- Choose a Registered Donor --</option>';
        donors.forEach(d => {
            const opt = document.createElement('option');
            opt.value = d.id;
            opt.textContent = `${d.full_name} (${d.email || 'No email'}) — Blood Group: ${d.blood_type || 'N/A'}`;
            donorSelect.appendChild(opt);
        });
        if (cur) donorSelect.value = cur;
    }
    if (typeof window.renderReminderDonorsList === 'function') {
        window.renderReminderDonorsList(donors);
    }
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
                return;
            }
            const remindBtn = event.target.closest('.remind-donor-btn');
            if (remindBtn) {
                const donorId = Number(remindBtn.dataset.donorId);
                selectDonorForReminder(donorId);
            }
        });
    }

    const modalSendReminderBtn = document.getElementById('modalSendReminderBtn');
    if (modalSendReminderBtn) {
        modalSendReminderBtn.addEventListener('click', () => {
            const donorIdText = document.getElementById('donorId')?.textContent;
            const donorId = parseInt(donorIdText, 10);
            if (donorId) {
                closeDonorDetailsModal();
                selectDonorForReminder(donorId);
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
    outreach: {
        title: 'Donor Outreach & Reminders',
        description: 'Send targeted blood alerts, camp reminders, and invitations with automated de-duplication and opt-out compliance.',
    },
    'email-sender': {
        title: 'Donor Email Reminder',
        description: 'Select a registered donor from the list to compose and send a personalized blood donation reminder directly to their email.',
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

// --- Outreach & Reminders Management ---

const OUTREACH_TEMPLATES = {
    urgent: {
        title: 'Urgent Blood Requirement: Donors Needed',
        category: 'urgent_requirement',
        audience: 'registered_donors',
        subject: 'Urgent Blood Requirement: Can you help save a life today?',
        message: 'A patient in our community is in critical need of a blood transfusion. If you are feeling healthy, eligible, and available to donate, your support can make an immediate life-saving impact. Please visit the nearest blood center or contact CodeRed. Thank you for being a registered lifesaver in our community.',
        action_url: `${window.location.origin}/index.html#findBloodSection`,
    },
    camp: {
        title: 'Community Blood Donation Drive Announcement',
        category: 'camp_reminder',
        audience: 'registered_donors',
        subject: 'Reminder: Join our Upcoming Community Blood Donation Drive',
        message: 'We are organizing an upcoming voluntary blood donation drive to ensure that local emergency centers and blood banks maintain adequate supplies. Walk in, bring a friend or colleague, and make a vital difference together. Safe protocols and light refreshments will be provided.',
        action_url: `${window.location.origin}/index.html#blood-drives`,
    },
    awareness: {
        title: 'Donor Awareness: The Power of Voluntary Donation',
        category: 'awareness',
        audience: 'registered_donors',
        subject: 'Every Drop Counts: Thank you for being a CodeRed Lifesaver',
        message: 'Did you know that each blood donation can help save up to three separate lives? Regular blood donation is also associated with positive cardiovascular health and includes a complimentary mini health screening. We want to thank you for standing ready to support patients across our community.',
        action_url: `${window.location.origin}/index.html`,
    },
    invite: {
        title: 'Join the CodeRed Voluntary Blood Donor Community',
        category: 'registration_invite',
        audience: 'unregistered_invites',
        subject: "You're Invited: Become a Blood Donor and Lifesaver with CodeRed",
        message: "You have been recommended by someone who believes in community care. CodeRed connects voluntary donors with hospital patients in urgent need. Registering takes only 2 minutes, and you are never pressured to donate until you are ready, healthy, and eligible. Join our voluntary network today and be someone's hero.",
        action_url: `${window.location.origin}/register.html`,
    },
};

let previewDebounceTimer = null;

function applyOutreachTemplate(key) {
    const tpl = OUTREACH_TEMPLATES[key];
    if (!tpl) return;

    document.querySelectorAll('.template-pill').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.template === key);
    });

    const titleEl = document.getElementById('outreach-title');
    const catEl = document.getElementById('outreach-category');
    const audEl = document.getElementById('outreach-audience');
    const subEl = document.getElementById('outreach-subject');
    const msgEl = document.getElementById('outreach-message');
    const urlEl = document.getElementById('outreach-action-url');

    if (titleEl) titleEl.value = tpl.title;
    if (catEl) catEl.value = tpl.category;
    if (audEl) {
        audEl.value = tpl.audience;
        handleAudienceChange(tpl.audience);
    }
    if (subEl) subEl.value = tpl.subject;
    if (msgEl) msgEl.value = tpl.message;
    if (urlEl) urlEl.value = tpl.action_url || '';

    updateRecipientPreview();
}

function handleAudienceChange(audience) {
    const isUnregistered = audience === 'unregistered_invites';
    const contactsWrap = document.getElementById('unregistered-contacts-wrapper');
    const bloodWrap = document.getElementById('filter-blood-wrapper');
    const locWrap = document.getElementById('filter-location-wrapper');

    if (contactsWrap) contactsWrap.style.display = isUnregistered ? 'block' : 'none';
    if (bloodWrap) bloodWrap.style.display = isUnregistered ? 'none' : 'block';
    if (locWrap) locWrap.style.display = isUnregistered ? 'none' : 'block';

    updateRecipientPreview();
}

async function updateRecipientPreview() {
    clearTimeout(previewDebounceTimer);
    previewDebounceTimer = setTimeout(async () => {
        const audEl = document.getElementById('outreach-audience');
        const bloodEl = document.getElementById('outreach-blood-filter');
        const locEl = document.getElementById('outreach-location-filter');
        const contactsEl = document.getElementById('outreach-contacts');

        const audience = audEl?.value || 'registered_donors';
        const payload = {
            target_audience: audience,
            filter_blood_type: bloodEl?.value || 'all',
            filter_location: locEl?.value || 'all',
            unregistered_contacts: contactsEl?.value || '',
        };

        const summaryEl = document.getElementById('preview-summary-text');
        const eligEl = document.getElementById('preview-eligible-count');
        const skipEl = document.getElementById('preview-skipped-count');

        try {
            const res = await fetch('/api/admin/outreach/preview', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify(payload),
            });
            if (!res.ok) return;
            const data = await res.json();
            if (eligEl) eligEl.textContent = data.eligible_count;
            if (skipEl) skipEl.textContent = data.skipped_count;
            if (summaryEl) {
                if (audience === 'unregistered_invites') {
                    summaryEl.textContent = `${data.eligible_count} valid invite contacts ready. ${data.skipped_count} excluded (already registered or opted out).`;
                } else {
                    summaryEl.textContent = `${data.eligible_count} matching registered donors ready to message. ${data.skipped_count} excluded (opted out or messaged within 24h).`;
                }
            }
        } catch (err) {
            console.error('Preview error:', err);
        }
    }, 300);
}

async function loadOutreachStats() {
    try {
        const stats = await fetchData('/api/admin/outreach/stats');
        const totalSentEl = document.getElementById('outreach-total-sent');
        const scheduledEl = document.getElementById('outreach-scheduled-count');
        const totalCampEl = document.getElementById('outreach-total-campaigns');
        const optoutsEl = document.getElementById('outreach-optouts-count');
        const badgeEl = document.getElementById('optout-count-badge');

        if (totalSentEl) totalSentEl.textContent = stats.total_messages_sent || 0;
        if (scheduledEl) scheduledEl.textContent = stats.scheduled_campaigns || 0;
        if (totalCampEl) totalCampEl.textContent = stats.total_campaigns || 0;
        if (optoutsEl) optoutsEl.textContent = stats.total_opt_outs || 0;
        if (badgeEl) badgeEl.textContent = stats.total_opt_outs || 0;
    } catch (err) {
        console.error('Failed to load outreach stats:', err);
    }
}

function formatCampaignTypeLabel(cat) {
    const labels = {
        urgent_requirement: 'Urgent Requirement',
        camp_reminder: 'Camp Reminder',
        awareness: 'Donor Awareness',
        registration_invite: 'Registration Invite',
        general_update: 'General Update',
    };
    return labels[cat] || cat;
}

function getStatusBadge(status) {
    const cls = `outreach-badge badge-${status || 'draft'}`;
    const txt = (status || 'draft').toUpperCase();
    return `<span class="${cls}">${txt}</span>`;
}

async function loadOutreachCampaigns() {
    const tbody = document.getElementById('outreach-campaigns-body');
    if (!tbody) return;

    try {
        const campaigns = await fetchData('/api/admin/outreach/campaigns');
        if (!Array.isArray(campaigns) || campaigns.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: #94a3b8; padding: 2rem;">No outreach campaigns sent or scheduled yet.</td></tr>';
            return;
        }

        tbody.innerHTML = campaigns.map(c => {
            const titleHtml = `
                <strong>${escapeHtml(c.title)}</strong>
                <div style="font-size: 0.78rem; color: #64748b; margin-top: 2px;">
                    <i class="fas fa-tag"></i> ${formatCampaignTypeLabel(c.campaign_type)}
                </div>
            `;
            const audInfo = c.target_audience === 'unregistered_invites'
                ? '<span style="color: #0284c7; font-weight: 600;"><i class="fas fa-user-plus"></i> Unregistered Invites</span>'
                : `<span style="font-weight: 600;"><i class="fas fa-users"></i> Donors</span> (${c.filter_blood_type}, ${c.filter_location})`;

            const sentRatio = `<strong>${c.successful_sends || 0}</strong> / ${c.total_recipients || 0}`;

            const dateStr = c.scheduled_at
                ? `<span style="color: #0284c7;"><i class="fas fa-calendar-alt"></i> ${formatDateTime(c.scheduled_at)}</span>`
                : (c.sent_at ? formatDateTime(c.sent_at) : (c.created_at ? formatDateTime(c.created_at) : '—'));

            let actionsHtml = `
                <button type="button" class="table-action-btn view-campaign-btn" data-id="${c.id}" title="View delivery logs">
                    <i class="fas fa-eye"></i> Details
                </button>
            `;

            if (c.status === 'scheduled') {
                actionsHtml += `
                    <button type="button" class="table-action-btn btn-send-now send-now-campaign-btn" data-id="${c.id}" title="Send right now">
                        <i class="fas fa-paper-plane"></i> Send Now
                    </button>
                    <button type="button" class="table-action-btn btn-danger delete-campaign-btn" data-id="${c.id}" title="Cancel campaign">
                        <i class="fas fa-trash"></i> Cancel
                    </button>
                `;
            }

            return `
                <tr>
                    <td>${titleHtml}</td>
                    <td>${audInfo}</td>
                    <td>${sentRatio}</td>
                    <td>${getStatusBadge(c.status)}</td>
                    <td style="font-size: 0.85rem;">${dateStr}</td>
                    <td><div class="outreach-btn-group">${actionsHtml}</div></td>
                </tr>
            `;
        }).join('');

        // Attach listeners for dynamic action buttons
        tbody.querySelectorAll('.view-campaign-btn').forEach(btn => {
            btn.addEventListener('click', () => showCampaignDetails(btn.dataset.id));
        });
        tbody.querySelectorAll('.send-now-campaign-btn').forEach(btn => {
            btn.addEventListener('click', () => sendCampaignNow(btn.dataset.id));
        });
        tbody.querySelectorAll('.delete-campaign-btn').forEach(btn => {
            btn.addEventListener('click', () => deleteCampaign(btn.dataset.id));
        });
    } catch (err) {
        console.error('Failed to load campaigns:', err);
        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: #dc2626; padding: 2rem;">Error loading campaigns. Please refresh.</td></tr>';
    }
}

async function showCampaignDetails(campaignId) {
    const modal = document.getElementById('campaignRecipientsModal');
    if (!modal) return;

    try {
        const camp = await fetchData(`/api/admin/outreach/campaigns/${campaignId}`);
        document.getElementById('modal-campaign-title').textContent = camp.title;
        document.getElementById('modal-campaign-meta').textContent = `Audience: ${camp.target_audience === 'unregistered_invites' ? 'Unregistered Contact Invitations' : 'Registered Donors'} • Created: ${formatDateTime(camp.created_at)}`;

        const statusEl = document.getElementById('modal-campaign-status');
        if (statusEl) {
            statusEl.className = `outreach-badge badge-${camp.status || 'draft'}`;
            statusEl.textContent = (camp.status || 'draft').toUpperCase();
        }

        document.getElementById('modal-recipients-total').textContent = camp.total_recipients || 0;
        document.getElementById('modal-recipients-sent').textContent = camp.successful_sends || 0;
        document.getElementById('modal-recipients-failed').textContent = camp.failed_sends || 0;

        document.getElementById('modal-message-subject').textContent = camp.subject || '—';
        document.getElementById('modal-message-body').textContent = camp.message_body || '—';

        const tbody = document.getElementById('modal-recipients-tbody');
        if (tbody) {
            const recs = camp.recipients || [];
            if (recs.length === 0) {
                tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: #94a3b8; padding: 1.5rem;">No individual recipient records available.</td></tr>';
            } else {
                tbody.innerHTML = recs.map(r => `
                    <tr>
                        <td>
                            <strong>${escapeHtml(r.recipient_name || 'Lifesaver')}</strong>
                            <div style="font-size: 0.78rem; color: #64748b;">${escapeHtml(r.recipient_email)}</div>
                        </td>
                        <td><span style="font-size: 0.8rem; text-transform: capitalize;">${r.recipient_type}</span></td>
                        <td>${r.blood_type || '—'}</td>
                        <td>${getStatusBadge(r.status)}</td>
                        <td style="font-size: 0.82rem;">${formatDateTime(r.sent_at)}</td>
                        <td style="font-size: 0.8rem; color: ${r.status === 'failed' ? '#dc2626' : '#64748b'};">${escapeHtml(r.error_message || '—')}</td>
                    </tr>
                `).join('');
            }
        }

        modal.classList.add('open');
        modal.setAttribute('aria-hidden', 'false');
    } catch (err) {
        console.error('Error fetching campaign details:', err);
        showMessage('Failed to load campaign breakdown', 'error');
    }
}

async function sendCampaignNow(campaignId) {
    if (!confirm('Are you sure you want to dispatch this campaign right now?')) return;
    try {
        const res = await fetch(`/api/admin/outreach/campaigns/${campaignId}/send-now`, {
            method: 'POST',
            credentials: 'include',
        });
        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Failed to dispatch campaign');
        }
        showMessage('Outreach campaign dispatched successfully!', 'success');
        await Promise.all([loadOutreachStats(), loadOutreachCampaigns()]);
    } catch (err) {
        console.error(err);
        showMessage(err.message, 'error');
    }
}

async function deleteCampaign(campaignId) {
    if (!confirm('Are you sure you want to cancel and remove this scheduled campaign?')) return;
    try {
        const res = await fetch(`/api/admin/outreach/campaigns/${campaignId}`, {
            method: 'DELETE',
            credentials: 'include',
        });
        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Failed to delete campaign');
        }
        showMessage('Campaign cancelled successfully', 'info');
        await Promise.all([loadOutreachStats(), loadOutreachCampaigns()]);
    } catch (err) {
        console.error(err);
        showMessage(err.message, 'error');
    }
}

async function loadOutreachOptOuts() {
    const tbody = document.getElementById('opt-outs-tbody');
    if (!tbody) return;

    try {
        const optOuts = await fetchData('/api/admin/outreach/opt-outs');
        if (!Array.isArray(optOuts) || optOuts.length === 0) {
            tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: #94a3b8; padding: 2rem;">No opted-out contacts found.</td></tr>';
            return;
        }

        tbody.innerHTML = optOuts.map(item => `
            <tr>
                <td><strong>${escapeHtml(item.email)}</strong></td>
                <td style="font-size: 0.82rem;">${formatDateTime(item.opted_out_at)}</td>
                <td style="font-size: 0.82rem; color: #64748b;">${escapeHtml(item.reason || 'User opted out')}</td>
                <td>
                    <button type="button" class="table-action-btn delete-optout-btn" data-id="${item.id}" title="Remove opt-out restriction">
                        <i class="fas fa-undo"></i> Restore
                    </button>
                </td>
            </tr>
        `).join('');

        tbody.querySelectorAll('.delete-optout-btn').forEach(btn => {
            btn.addEventListener('click', () => deleteOptOut(btn.dataset.id));
        });
    } catch (err) {
        console.error('Failed to load opt-outs:', err);
        tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: #dc2626;">Failed to load opt-outs</td></tr>';
    }
}

async function deleteOptOut(optOutId) {
    if (!confirm('Are you sure you want to remove this opt-out restriction? The contact will become eligible for future outreach.')) return;
    try {
        const res = await fetch(`/api/admin/outreach/opt-outs/${optOutId}`, {
            method: 'DELETE',
            credentials: 'include',
        });
        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Failed to delete opt-out');
        }
        showMessage('Opt-out restriction removed', 'success');
        await Promise.all([loadOutreachOptOuts(), loadOutreachStats(), updateRecipientPreview()]);
    } catch (err) {
        console.error(err);
        showMessage(err.message, 'error');
    }
}

function setupOutreachManagement() {
    // 1. Template pills
    document.querySelectorAll('.template-pill').forEach(btn => {
        btn.addEventListener('click', () => {
            const key = btn.dataset.template;
            applyOutreachTemplate(key);
        });
    });

    // 2. Audience selector
    const audienceSelect = document.getElementById('outreach-audience');
    if (audienceSelect) {
        audienceSelect.addEventListener('change', (e) => {
            handleAudienceChange(e.target.value);
        });
    }

    // 3. Filters live preview updates
    const filterBlood = document.getElementById('outreach-blood-filter');
    const filterLoc = document.getElementById('outreach-location-filter');
    const contactsInput = document.getElementById('outreach-contacts');

    if (filterBlood) filterBlood.addEventListener('change', updateRecipientPreview);
    if (filterLoc) filterLoc.addEventListener('input', updateRecipientPreview);
    if (contactsInput) contactsInput.addEventListener('input', updateRecipientPreview);

    // 4. Delivery mode toggle
    const radioImmediate = document.getElementById('mode-immediate');
    const radioScheduled = document.getElementById('mode-scheduled');
    const scheduleWrapper = document.getElementById('schedule-datetime-wrapper');

    function toggleScheduleWrapper() {
        if (scheduleWrapper) {
            scheduleWrapper.style.display = radioScheduled?.checked ? 'block' : 'none';
        }
    }
    if (radioImmediate) radioImmediate.addEventListener('change', toggleScheduleWrapper);
    if (radioScheduled) radioScheduled.addEventListener('change', toggleScheduleWrapper);

    // 5. Form submission
    const form = document.getElementById('outreachCampaignForm');
    if (form) {
        form.addEventListener('submit', async (e) => {
            e.preventDefault();

            const title = document.getElementById('outreach-title')?.value.trim();
            const category = document.getElementById('outreach-category')?.value;
            const audience = document.getElementById('outreach-audience')?.value;
            const blood = document.getElementById('outreach-blood-filter')?.value || 'all';
            const location = document.getElementById('outreach-location-filter')?.value.trim() || 'all';
            const contacts = document.getElementById('outreach-contacts')?.value.trim();
            const subject = document.getElementById('outreach-subject')?.value.trim();
            const message = document.getElementById('outreach-message')?.value.trim();
            const actionUrl = document.getElementById('outreach-action-url')?.value.trim() || null;

            if (audience === 'unregistered_invites' && !contacts) {
                showMessage('Please provide at least one contact email for invitations.', 'warning');
                return;
            }

            let scheduledAt = null;
            if (radioScheduled?.checked) {
                const dtVal = document.getElementById('outreach-scheduled-time')?.value;
                if (!dtVal) {
                    showMessage('Please select a scheduled date and time.', 'warning');
                    return;
                }
                const chosenDate = new Date(dtVal);
                if (chosenDate <= new Date()) {
                    showMessage('Scheduled date & time must be in the future.', 'warning');
                    return;
                }
                scheduledAt = chosenDate.toISOString();
            }

            const sendBtn = document.getElementById('sendOutreachBtn');
            if (sendBtn) {
                sendBtn.disabled = true;
                sendBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing...';
            }

            try {
                const res = await fetch('/api/admin/outreach/campaigns', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'include',
                    body: JSON.stringify({
                        title,
                        campaign_type: category,
                        target_audience: audience,
                        filter_blood_type: blood,
                        filter_location: location,
                        unregistered_contacts: contacts,
                        subject,
                        message_body: message,
                        action_url: actionUrl,
                        scheduled_at: scheduledAt,
                    }),
                });

                if (!res.ok) {
                    const errorData = await res.json();
                    throw new Error(errorData.detail || 'Failed to submit campaign');
                }

                const result = await res.json();
                const isSched = result.status === 'scheduled';
                showMessage(
                    isSched
                        ? `Campaign scheduled successfully for ${formatDateTime(result.scheduled_at)}`
                        : `Outreach broadcast complete! ${result.successful_sends} messages sent successfully.`,
                    'success'
                );

                // Reset form to default template
                applyOutreachTemplate('urgent');
                if (radioImmediate) radioImmediate.checked = true;
                toggleScheduleWrapper();

                await Promise.all([loadOutreachStats(), loadOutreachCampaigns()]);
            } catch (err) {
                console.error('Error submitting outreach campaign:', err);
                showMessage(err.message, 'error');
            } finally {
                if (sendBtn) {
                    sendBtn.disabled = false;
                    sendBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Send Outreach Message';
                }
            }
        });
    }

    // 6. Reset form button
    const resetBtn = document.getElementById('resetOutreachBtn');
    if (resetBtn) {
        resetBtn.addEventListener('click', () => {
            applyOutreachTemplate('urgent');
            if (radioImmediate) radioImmediate.checked = true;
            toggleScheduleWrapper();
        });
    }

    // 7. Refresh campaigns button
    const refreshBtn = document.getElementById('refreshCampaignsBtn');
    if (refreshBtn) {
        refreshBtn.addEventListener('click', async () => {
            refreshBtn.classList.add('fa-spin');
            await Promise.all([loadOutreachStats(), loadOutreachCampaigns()]);
            refreshBtn.classList.remove('fa-spin');
        });
    }

    // 8. Opt-out modal toggle
    const openOptOutBtn = document.getElementById('openOptOutModalBtn');
    const closeOptOutBtn = document.getElementById('closeOptOutModalBtn');
    const optOutModal = document.getElementById('optOutModal');

    if (openOptOutBtn && optOutModal) {
        openOptOutBtn.addEventListener('click', async () => {
            await loadOutreachOptOuts();
            optOutModal.classList.add('open');
            optOutModal.setAttribute('aria-hidden', 'false');
        });
    }
    if (closeOptOutBtn && optOutModal) {
        closeOptOutBtn.addEventListener('click', () => {
            optOutModal.classList.remove('open');
            optOutModal.setAttribute('aria-hidden', 'true');
        });
    }

    // 9. Campaign details modal close
    const closeRecipientsModalBtn = document.getElementById('closeRecipientsModalBtn');
    const campaignRecipientsModal = document.getElementById('campaignRecipientsModal');
    if (closeRecipientsModalBtn && campaignRecipientsModal) {
        closeRecipientsModalBtn.addEventListener('click', () => {
            campaignRecipientsModal.classList.remove('open');
            campaignRecipientsModal.setAttribute('aria-hidden', 'true');
        });
    }

    // Initialize with urgent template
    applyOutreachTemplate('urgent');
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
        populateLoginActivityTable(),
        loadOutreachStats(),
        loadOutreachCampaigns(),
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

function setupEmailSenderManagement() {
    const donorListBody = document.getElementById('admin-reminder-donors-list');
    const donorCountBadge = document.getElementById('admin-reminder-donors-count');
    const donorSearchInput = document.getElementById('admin-donor-search-input');
    const donorSelect = document.getElementById('admin-select-donor');
    const selectedDonorDisplay = document.getElementById('admin-selected-donor-display');
    const reminderSubjectInput = document.getElementById('admin-reminder-subject');
    const reminderMsgTextarea = document.getElementById('admin-reminder-message');
    const resetReminderMsgBtn = document.getElementById('adminResetReminderMsgBtn');
    const donorReminderForm = document.getElementById('adminDonorReminderForm');
    const sendReminderBtn = document.getElementById('adminSendDonorReminderBtn');
    const reminderStatusMsg = document.getElementById('admin-donor-reminder-status-msg');

    let currentSelectedDonor = null;

    function buildDefaultReminderMessage(donor) {
        const name = donor?.full_name || 'Valued Lifesaver';
        const blood = donor?.blood_type || 'Compatible';
        return `Dear ${name},\n\nWe hope you are in good health. This is a friendly reminder from the CodeRed lifesaver community that your voluntary blood donation (Blood Group: ${blood}) can save up to three lives today.\n\nPatients undergoing emergency surgeries, trauma care, and ongoing treatments rely on compassionate donors like you. If you are eligible and feeling well, please consider scheduling your next blood donation at a nearby blood bank or community drive.\n\nEvery drop counts, and you have the power to be someone's hero.\n\nWith heartfelt gratitude,\nCodeRed Lifesaver Network\n24/7 Helpline: 1800-123-RED (733)`;
    }

    window.renderReminderDonorsList = function(donorsList) {
        const listToRender = Array.isArray(donorsList) ? donorsList : (allDonors || []);

        if (donorCountBadge) {
            donorCountBadge.textContent = `${listToRender.length} Donors`;
        }

        if (!donorListBody) return;
        donorListBody.innerHTML = '';

        if (!listToRender.length) {
            donorListBody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: #94a3b8; padding: 1.5rem;">No matching registered donors found.</td></tr>';
            return;
        }

        listToRender.forEach(donor => {
            const row = document.createElement('tr');
            row.style.cursor = 'pointer';
            row.dataset.donorId = String(donor.id);

            const isSelected = currentSelectedDonor && Number(currentSelectedDonor.id) === Number(donor.id);
            if (isSelected) {
                row.style.background = '#fff1f2';
            }

            row.innerHTML = `
                <td style="padding: 0.65rem 0.75rem;">
                    <strong>${escapeHtml(donor.full_name || 'Donor')}</strong>
                </td>
                <td style="padding: 0.65rem 0.75rem;">
                    <a href="mailto:${escapeHtml(donor.email || '')}" style="color: #b3263a; text-decoration: none; font-weight: 500;" onclick="event.stopPropagation();">${escapeHtml(donor.email || 'No email')}</a>
                </td>
                <td style="padding: 0.65rem 0.5rem; text-align: center;">
                    <span class="blood-type-badge" style="background:#fee2e2; color:#b3263a; padding:2px 7px; border-radius:4px; font-weight:700; font-size:0.75rem;">${escapeHtml(donor.blood_type || 'N/A')}</span>
                </td>
                <td style="padding: 0.65rem 0.75rem; text-align: right;">
                    <button type="button" class="btn btn-sm ${isSelected ? 'btn-primary' : 'btn-outline'} select-donor-btn" data-donor-id="${donor.id}" style="padding: 3px 10px; font-size: 0.78rem;">
                        ${isSelected ? '<i class="fas fa-check"></i> Selected' : 'Select'}
                    </button>
                </td>
            `;

            row.addEventListener('click', () => {
                selectDonorForReminder(donor.id);
            });

            donorListBody.appendChild(row);
        });
    };

    function populateDonorPicker() {
        if (!donorSelect) return;
        const currentVal = donorSelect.value;
        donorSelect.innerHTML = '<option value="">-- Choose a Registered Donor --</option>';

        if (Array.isArray(allDonors) && allDonors.length > 0) {
            allDonors.forEach(donor => {
                const opt = document.createElement('option');
                opt.value = donor.id;
                opt.textContent = `${donor.full_name} (${donor.email || 'No email'}) — Blood Group: ${donor.blood_type || 'N/A'}`;
                donorSelect.appendChild(opt);
            });
            if (currentVal) donorSelect.value = currentVal;
            window.renderReminderDonorsList(allDonors);
        } else {
            adminApi.getDonors().then(donors => {
                allDonors = Array.isArray(donors) ? donors : [];
                populateDonorPicker();
            }).catch(() => {});
        }
    }

    function updateComposerForDonor(donor) {
        currentSelectedDonor = donor;
        if (!donor) {
            if (selectedDonorDisplay) {
                selectedDonorDisplay.innerHTML = '<em>Select a donor from the list to view details and load reminder</em>';
            }
            if (reminderSubjectInput) reminderSubjectInput.value = '';
            if (reminderMsgTextarea) reminderMsgTextarea.value = '';
            if (donorSelect) donorSelect.value = '';
            window.renderReminderDonorsList(allDonors);
            return;
        }

        if (donorSelect) {
            donorSelect.value = String(donor.id);
        }

        if (selectedDonorDisplay) {
            selectedDonorDisplay.innerHTML = `
                <div style="display:flex; align-items:center; gap:0.6rem; flex-wrap:wrap;">
                    <strong style="color: #0f172a;">${escapeHtml(donor.full_name)}</strong>
                    <a href="mailto:${escapeHtml(donor.email || '')}" style="color: #b3263a; text-decoration: underline; font-weight: 500;">${escapeHtml(donor.email || 'No email')}</a>
                    <span class="blood-type-badge" style="background:#fee2e2; color:#b3263a; padding:2px 8px; border-radius:4px; font-weight:700;">${escapeHtml(donor.blood_type || 'N/A')}</span>
                    ${donor.city ? `<span style="font-size:0.78rem; color:#64748b;"><i class="fas fa-map-marker-alt"></i> ${escapeHtml(donor.city)}</span>` : ''}
                </div>
            `;
        }

        if (reminderSubjectInput) {
            reminderSubjectInput.value = `Blood Donation Reminder ❤️ Save Lives with CodeRed, ${donor.full_name}`;
        }

        if (reminderMsgTextarea) {
            reminderMsgTextarea.value = buildDefaultReminderMessage(donor);
        }

        window.renderReminderDonorsList(allDonors);
    }

    window.selectDonorForReminder = function(donorId) {
        showDashboardSection('email-sender');

        const donor = allDonors.find(d => Number(d.id) === Number(donorId));
        if (donor) {
            updateComposerForDonor(donor);
        } else {
            adminApi.getDonors().then(donors => {
                allDonors = Array.isArray(donors) ? donors : [];
                populateDonorPicker();
                const found = allDonors.find(d => Number(d.id) === Number(donorId));
                if (found) {
                    updateComposerForDonor(found);
                }
            });
        }

        const card = document.getElementById('directDonorReminderCard');
        if (card) {
            setTimeout(() => {
                card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }, 100);
        }
    };

    if (donorSelect) {
        donorSelect.addEventListener('change', function() {
            const donorId = parseInt(this.value, 10);
            const donor = allDonors.find(d => Number(d.id) === donorId);
            updateComposerForDonor(donor);
        });
    }

    if (donorSearchInput) {
        donorSearchInput.addEventListener('input', function() {
            const q = this.value.trim().toLowerCase();
            if (!q) {
                window.renderReminderDonorsList(allDonors);
                return;
            }
            const filtered = allDonors.filter(d =>
                (d.full_name && d.full_name.toLowerCase().includes(q)) ||
                (d.email && d.email.toLowerCase().includes(q)) ||
                (d.blood_type && d.blood_type.toLowerCase().includes(q))
            );
            window.renderReminderDonorsList(filtered);
        });
    }

    if (resetReminderMsgBtn) {
        resetReminderMsgBtn.addEventListener('click', function() {
            if (currentSelectedDonor && reminderMsgTextarea) {
                reminderMsgTextarea.value = buildDefaultReminderMessage(currentSelectedDonor);
            }
        });
    }

    if (donorReminderForm) {
        donorReminderForm.addEventListener('submit', function(e) {
            e.preventDefault();
            const donorId = donorSelect ? parseInt(donorSelect.value, 10) : null;
            if (!donorId) {
                alert('Please select a registered donor first.');
                return;
            }

            const subject = reminderSubjectInput?.value?.trim();
            const message = reminderMsgTextarea?.value?.trim();

            sendReminderBtn.disabled = true;
            sendReminderBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sending Email...';
            if (reminderStatusMsg) reminderStatusMsg.textContent = '';

            fetch('/api/admin/send-donor-reminder', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    donor_id: donorId,
                    subject: subject,
                    message: message
                })
            })
            .then(res => res.json().then(data => ({ status: res.status, ok: res.ok, body: data })))
            .then(res => {
                sendReminderBtn.disabled = false;
                sendReminderBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Send Email';

                if (res.ok) {
                    if (reminderStatusMsg) {
                        reminderStatusMsg.style.color = '#16a34a';
                        reminderStatusMsg.textContent = `✓ ${res.body?.message || 'Reminder email successfully delivered via Gmail!'}`;
                    }
                } else {
                    if (reminderStatusMsg) {
                        reminderStatusMsg.style.color = '#dc2626';
                        reminderStatusMsg.textContent = `✗ ${res.body?.error || 'Failed to send reminder email.'}`;
                    }
                }
            })
            .catch(err => {
                sendReminderBtn.disabled = false;
                sendReminderBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Send Email';
                if (reminderStatusMsg) {
                    reminderStatusMsg.style.color = '#dc2626';
                    reminderStatusMsg.textContent = '✗ Network error sending reminder email.';
                }
                console.error('Error sending donor reminder:', err);
            });
        });
    }

    populateDonorPicker();
}

document.addEventListener('DOMContentLoaded', async () => {
    // Enforce active session and admin/manager role (with bfcache protection)
    const user = await enforceSessionSecurity(['admin', 'manager']);
    if (!user) return;

    currentAdminId = user.id;
    setupUserManagement();
    setupDonorManagement();
    setupOutreachManagement();
    setupEmailSenderManagement();
    setupSidebarNavigation();

    // Attach logout listener
    document.getElementById('logoutBtn')?.addEventListener('click', async (e) => {
        e.preventDefault();
        try {
            await logout();
        } catch (error) {
            console.error('Logout error:', error);
            sessionStorage.removeItem('currentUser');
            window.location.replace('login.html');
        }
    });

    // Load all dashboard data
    await initializeDashboard();
    
    // Clean up system monitoring when page is unloaded
    window.addEventListener('beforeunload', () => {
        stopSystemMonitoring();
    });

});
