import { adminApi } from './api.js';
import { getCurrentUser, enforceSessionSecurity } from './auth.js';

// Global state
let allDonors = [];

// Modal functionality
const modal = document.getElementById('donorDetailsModal');
const closeModalBtn = document.querySelector('.close-modal');

function showDonorDetailsById(donorId) {
    const donor = allDonors.find(d => d.id === donorId);
    if (!donor) return;

    const lastDonated = donor.last_donated ? new Date(donor.last_donated).toLocaleDateString() : 'Never';
    const isActive = donor.last_donated && (new Date(Date.now() - 365 * 24 * 60 * 60 * 1000) < new Date(donor.last_donated));

    document.getElementById('donorId').textContent = donor.id;
    document.getElementById('donorName').textContent = donor.full_name;
    document.getElementById('bloodType').textContent = donor.blood_type || 'N/A';
    document.getElementById('donorStatus').textContent = isActive ? 'Active' : 'Inactive';
    document.getElementById('donorStatus').className = `value status ${isActive ? 'status-completed' : 'status-pending'}`;
    document.getElementById('lastDonation').textContent = lastDonated;
    document.getElementById('totalDonations').textContent = String(donor.total_donations ?? 0);
    document.getElementById('contactNumber').textContent = donor.phone_number || 'N/A';
    document.getElementById('email').textContent = donor.email || 'N/A';
    document.getElementById('address').textContent = donor.city || 'N/A'; // Using city as address

    modal.style.display = 'block';
}

// Make function globally accessible for inline onclick
window.showDonorDetailsById = showDonorDetailsById;

closeModalBtn.onclick = () => { modal.style.display = 'none'; };
window.onclick = (event) => {
    if (event.target == modal) {
        modal.style.display = 'none';
    }
};

// Data Loading & Rendering
document.addEventListener('DOMContentLoaded', loadDonorManagement);

async function loadDonorManagement() {
    try {
        const user = await enforceSessionSecurity(['admin', 'manager']);
        if (!user) return;
    } catch (_) {
        window.location.replace('login.html?redirect=donorManagement.html');
        return;
    }
        window.location.replace('login.html?redirect=donorManagement.html');
        return;
    }

    const tbody = document.getElementById('donors-table-body');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-center">Loading...</td></tr>';
    }
    
    try {
        const [donors, stats] = await Promise.all([
            adminApi.getDonors(),
            adminApi.getStats().catch(() => null),
        ]);
        allDonors = Array.isArray(donors) ? donors : [];
        renderStats(allDonors, stats);
        renderBloodTypeStats(allDonors);
        renderDonorsTable(allDonors);
    } catch (error) {
        console.error('Failed to load donor data:', error);
        if (tbody) {
             tbody.innerHTML = '<tr><td colspan="7" class="text-center text-red-500">Failed to load data. Please try again.</td></tr>';
        }
    }
}

function renderStats(donors, stats = null) {
    const total = donors.length;
    const active = donors.filter(d => d.last_donated && (new Date(Date.now() - 365 * 24 * 60 * 60 * 1000) < new Date(d.last_donated))).length;
    const upcoming = stats?.upcoming_donations ?? donors.reduce((sum, d) => sum + (d.upcoming_donations || 0), 0);
    
    document.getElementById('total-donors-count').textContent = total;
    document.getElementById('active-donors-count').textContent = active;
    document.getElementById('upcoming-donations-count').textContent = upcoming;
    document.getElementById('pending-verifications-count').textContent = stats?.pending_verifications ?? 0;
}

function renderBloodTypeStats(donors) {
    const container = document.getElementById('blood-type-stats');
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
        'Unknown': '#9CA3AF'
    };
    Object.entries(counts).forEach(([bloodType, count]) => {
        const card = document.createElement('div');
        card.className = 'stat-card';
        const color = colorMap[bloodType] || '#9CA3AF';
        card.innerHTML = `
            <div class="stat-icon"><i class="fas fa-tint" style="color: ${color};"></i></div>
            <div class="stat-number">${count}</div>
            <div class="stat-label">${bloodType}</div>
        `;
        container.appendChild(card);
    });
}

function renderDonorsTable(donors) {
    const tbody = document.getElementById('donors-table-body');
    tbody.innerHTML = '';
    if (!donors.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-center">No donors found.</td></tr>';
        return;
    }

    donors.forEach(d => {
        const row = document.createElement('tr');
        const joined = d.created_at ? new Date(d.created_at).toLocaleDateString() : 'N/A';
        const isActive = d.last_donated && (new Date(Date.now() - 365 * 24 * 60 * 60 * 1000) < new Date(d.last_donated));
        const statusClass = isActive ? 'status-completed' : 'status-pending';

        row.innerHTML = `
            <td>${d.id}</td>
            <td>${d.full_name || ''}</td>
            <td>${d.blood_type || 'N/A'}</td>
            <td>${joined}</td>
            <td>${d.phone_number || 'N/A'}</td>
            <td class="${statusClass}">${isActive ? 'Active' : 'Inactive'}</td>
            <td>
                <button class="action-btn view-btn" onclick="showDonorDetailsById(${d.id})">
                    <i class="fas fa-eye"></i> View
                </button>
            </td>
        `;
        tbody.appendChild(row);
    });
}
