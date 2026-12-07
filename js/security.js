import { adminApi } from './api.js';
import { getCurrentUser, enforceSessionSecurity } from './auth.js';

// Cache userId → displayName map for audit log rendering
const userNameById = new Map();

document.addEventListener('DOMContentLoaded', async () => {
    try {
        const user = await enforceSessionSecurity(['admin', 'manager']);
        if (!user) return;
    } catch (_) {
        window.location.replace('login.html?redirect=security.html');
        return;
    }

    Promise.all([
        loadSecurityStats(),
        loadUsers(),
        loadAuditLogs()
    ]).catch(err => {
        console.error('Failed to load security data:', err);
        if (err.message.includes('401') || err.message.includes('403')) {
            window.location.href = 'login.html?redirect=security.html';
        }
    });

    // Modal functionality
    const modal = document.getElementById('userDetailsModal');
    const closeModalBtn = document.querySelector('.close-modal');

    if(closeModalBtn) {
        closeModalBtn.onclick = function() {
            if(modal) modal.style.display = 'none';
        }
    }

    window.onclick = function(event) {
        if (event.target == modal) {
            modal.style.display = 'none';
        }
    }

    // The 'add-user-form' does not exist in security.html, so this will not run.
    const addUserForm = document.querySelector('.add-user-form');
    if (addUserForm) {
        addUserForm.addEventListener('submit', function(e) {
            e.preventDefault();
            alert('User added successfully!');
            addUserForm.reset();
        });
    }
});

async function loadSecurityStats() {
    try {
        // Load security stats from the new endpoint
        const stats = await adminApi.getSecurityStats();
        
        // Update the UI with the stats
        document.getElementById('active-users-count').textContent = stats.active_users || 0;
        // Show total attempts in the "Login Attempts" card
        document.getElementById('login-attempts-count').textContent = stats.total_login_attempts || 0;
        document.getElementById('security-alerts-count').textContent = stats.recent_security_alerts || 0;
        document.getElementById('system-integrity').textContent = `${stats.system_integrity || 0}%`;
        
        // Store stats for potential use elsewhere
        return stats;
    } catch (error) {
        console.error('Failed to fetch security stats:', error);
        document.getElementById('active-users-count').textContent = 'Err';
        document.getElementById('login-attempts-count').textContent = 'Err';
        document.getElementById('security-alerts-count').textContent = 'Err';
        document.getElementById('system-integrity').textContent = 'Err';
        throw error;
    }
}

async function loadAuditLogs() {
    try {
        // Prefer recent security events with a sensible limit
        const logs = await adminApi.getRecentSecurityEvents(20);
        const list = Array.isArray(logs) ? logs : [];
        // Exclude logout events from display
        const filtered = list.filter(l => l && l.location !== 'logout');
        renderAuditLogs(filtered);
    } catch (error) {
        console.error('Failed to fetch audit logs:', error);
        const tbody = document.getElementById('audit-log-body');
        if (tbody) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="5" class="text-center text-danger">
                        Failed to load audit logs. Please try again.
                    </td>
                </tr>`;
        }
        throw error;
    }
}

function renderAuditLogs(logs) {
    const tbody = document.getElementById('audit-log-body');
    if (!tbody) return;

    if (!Array.isArray(logs) || logs.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="text-center">No audit logs found</td>
            </tr>`;
        return;
    }

    tbody.innerHTML = logs.map(log => {
        const date = log.login_time ? new Date(log.login_time) : new Date();
        const formattedDate = date.toLocaleString();
        const isSuccess = String(log.status).toLowerCase() === 'success';
        const statusClass = isSuccess ? 'status-success' : 'status-failed';
        const displayName = userNameById.get(log.user_id) || (log.user_id ? `User #${log.user_id}` : 'System');
        
        return `
            <tr>
                <td>${log.id ?? 'N/A'}</td>
                <td>${displayName}</td>
                <td>${log.ip_address || 'N/A'}</td>
                <td><span class="status-badge ${statusClass}">${isSuccess ? 'Success' : 'Failed'}</span></td>
                <td>${formattedDate}</td>
            </tr>`;
    }).join('');
}

const style = document.createElement('style');
style.textContent = `
    .status-badge {
        padding: 4px 8px;
        border-radius: 12px;
        font-size: 0.8rem;
        font-weight: 500;
    }
    
    .status-success {
        background-color: #d1fae5;
        color: #065f46;
    }
    
    .status-failed {
        background-color: #fee2e2;
        color: #b91c1c;
    }
    
    .text-center {
        text-align: center;
    }
    
    .text-danger {
        color: #dc2626;
    }
`;
document.head.appendChild(style);

async function loadUsers() {
    try {
        const users = await adminApi.getUsers();
        const list = Array.isArray(users) ? users : [];
        // Build a map for quick lookup by id when rendering logs
        userNameById.clear();
        for (const u of list) {
            if (u && typeof u.id !== 'undefined') {
                const name = u.full_name || u.email || `User #${u.id}`;
                userNameById.set(u.id, name);
            }
        }
        renderUserCards(list);
    } catch (error) {
        console.error('Failed to fetch users:', error);
        throw error;
    }
}

function renderUserCards(users) {
    const container = document.getElementById('user-list');
    if (!container) return;
    container.innerHTML = '';

    if (!Array.isArray(users) || users.length === 0) {
        const empty = document.createElement('div');
        empty.textContent = 'No users found';
        container.appendChild(empty);
        return;
    }

    users.forEach(user => {
        const initials = (user.full_name || user.email || '?')
            .split(' ')
            .map(s => s.charAt(0).toUpperCase())
            .slice(0, 2)
            .join('');
        const roleLabel = user.role || 'User';

        const card = document.createElement('div');
        card.className = 'user-card';
        card.innerHTML = `
            <div class="user-avatar">${initials || ''}</div>
            <div class="user-info">
                <div class="user-name">${user.full_name || user.email || 'Unnamed User'}</div>
                <div class="user-role">${roleLabel}</div>
            </div>
            <div class="user-actions">
                <button class="action-btn" data-user-id="${user.id}">
                    <i class="fas fa-eye"></i> View
                </button>
            </div>
        `;
        container.appendChild(card);
        card.querySelector('.action-btn').addEventListener('click', () => showUserDetails(user));
    });
}

function showUserDetails(user) {
    const modal = document.getElementById('userDetailsModal');
    if (!modal) return;

    document.getElementById('username').textContent = user.username || 'N/A';
    document.getElementById('fullName').textContent = user.full_name || 'N/A';
    document.getElementById('role').textContent = user.role || 'N/A';
    document.getElementById('email').textContent = user.email || 'N/A';
    document.getElementById('lastLogin').textContent = user.last_login ? new Date(user.last_login).toLocaleString() : 'N/A';
    document.getElementById('status').textContent = user.is_active ? 'Active' : 'Inactive';
    
    // Permissions are not part of the user model from the API.
    document.getElementById('permissions').innerHTML = `<span class="permission">${user.role || 'User'}</span>`;

    modal.style.display = 'block';
}