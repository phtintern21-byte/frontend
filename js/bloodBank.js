// Try to import from api.js, but fall back to window.API_BASE_URL if needed
// Import auth service along with API
import { adminApi, API_BASE_URL as importedBaseUrl } from './api.js';
import { authService, isAuthenticated, logout } from './auth.js';

// Use the imported value or fall back to the global one
const API_BASE_URL = importedBaseUrl || window.API_BASE_URL;

document.addEventListener('DOMContentLoaded', async () => {
    // Wait for auth service to initialize
    try {
        // Wait for auth initialization
        await authService.initPromise;
        
        // Check if user is authenticated
        if (!isAuthenticated()) {
            // Redirect to login page if not authenticated
            window.location.replace('login.html?redirect=bloodBank.html');
            return;
        }

        document.getElementById('logoutBtn')?.addEventListener('click', async () => {
            try {
                await logout();
            } catch (error) {
                console.error('Logout error:', error);
                sessionStorage.removeItem('currentUser');
                window.location.replace('login.html');
            }
        });
        
        // Only load inventory data if authenticated
        Promise.all([loadBloodBankStats()]).catch(err => {
            console.error('Failed to load blood bank data:', err);
        });
    } catch (err) {
        console.error('Authentication check failed:', err);
        window.location.replace('login.html?redirect=bloodBank.html');
    }
});

async function loadBloodBankStats() {
    const tbody = document.getElementById('inventory-table-body');
    if (tbody) tbody.innerHTML = '<tr><td colspan="5">Loading...</td></tr>';

    try {
        const inventory = await adminApi.getInventory();

        const getUnits = (type) => {
            const item = Array.isArray(inventory) ? inventory.find(i => i.blood_type === type) : null;
            return item ? (item.units_available ?? 0) : 0;
        };

        const a = document.getElementById('a-plus-units');
        const o = document.getElementById('o-plus-units');
        const b = document.getElementById('b-plus-units');
        const ab = document.getElementById('ab-plus-units');
        if (a) a.textContent = getUnits('A+');
        if (o) o.textContent = getUnits('O+');
        if (b) b.textContent = getUnits('B+');
        if (ab) ab.textContent = getUnits('AB+');

        renderInventoryTable(Array.isArray(inventory) ? inventory : []);
    } catch (err) {
        console.error('Inventory load failed:', err);
        if (tbody) tbody.innerHTML = '<tr><td colspan="5" class="text-center text-red-500">Failed to load inventory</td></tr>';
        if (err && (err.status === 401 || err.status === 403)) {
            window.location.href = 'login.html';
        }
    }
}


function renderInventoryTable(inventory) {
    const tbody = document.getElementById('inventory-table-body');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (!Array.isArray(inventory) || inventory.length === 0) {
        const row = document.createElement('tr');
        row.innerHTML = '<td colspan="5" class="text-center">No inventory data</td>';
        tbody.appendChild(row);
        return;
    }

    inventory.forEach(item => {
        const row = document.createElement('tr');
        const statusText = item.status || 'Unknown';
        const statusClass = statusText === 'available' || statusText === 'Active' ? 'status-completed' : 'status-pending';
        row.innerHTML = `
            <td>${item.blood_type || 'N/A'}</td>
            <td>${item.units_available ?? 0}</td>
            <td>${item.expiry_date || 'N/A'}</td>
            <td class="${statusClass}">${statusText}</td>
            <td>${item.location || 'N/A'}</td>
        `;
        tbody.appendChild(row);
    });
}

// Recent requests functionality removed per requirement

