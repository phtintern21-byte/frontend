import { showError, showMessage, setLoading } from './utils.js';
import { getCurrentUser, logout } from './auth.js';
import { bloodRequestsApi, donationsApi } from './api.js';
import { maybeStartDonorLocationSync, isDonorLocationSyncActive } from './locationSync.js';

document.addEventListener('DOMContentLoaded', async () => {
    try {
        // Check if user is authenticated
        const user = await getCurrentUser();
        
        if (!user) {
            window.location.href = '/login.html';
            return;
        }
        
        // Update UI with user data
        renderHealthConditions(user.health_conditions || []);
        populateEditForm(user);
        updateDonorLocationStatus(user);
        
        // Load dashboard data (also updates donation stats)
        await loadDashboardData(user);
        
        // Setup event listeners
        setupEventListeners();
        await maybeStartDonorLocationSync();
        updateDonorLocationStatus(await getCurrentUser().catch(() => user));
        
    } catch (error) {
        console.error('Dashboard error:', error);
        showError('Failed to load dashboard. Please try again.');
        
        // If unauthorized, redirect to login
        if (error.message === 'Not authenticated') {
            window.location.href = '/login.html';
        }
    }
});

function updateUserInfo(user, summary = null) {
    const nameEl = document.getElementById('userName');
    const bloodEl = document.getElementById('userBloodType');
    const summaryEl = document.getElementById('userDonationSummary');
    const lastDonationStat = document.getElementById('statLastDonation');
    const totalDonationsStat = document.getElementById('statTotalDonations');
    const myRequestsStat = document.getElementById('statMyRequests');

    if (nameEl) nameEl.textContent = user.full_name || 'User';
    if (bloodEl) bloodEl.textContent = `Blood Type: ${user.blood_type || '—'}`;

    const heroTitle = document.getElementById('dashHeroTitle');
    const heroBlood = document.getElementById('dashHeroBloodType');
    if (heroTitle) heroTitle.textContent = `Welcome, ${user.full_name?.split(' ')[0] || 'Donor'}`;
    if (heroBlood) heroBlood.innerHTML = `<i class="fas fa-tint"></i> ${user.blood_type || '—'}`;

    const lastDate = summary?.last_donation_date || user.last_donated;
    const lastDonatedText = lastDate ? new Date(lastDate).toLocaleDateString() : 'Never';
    if (summaryEl) summaryEl.textContent = `Last Donation: ${lastDonatedText}`;
    if (lastDonationStat) lastDonationStat.textContent = lastDonatedText;

    if (totalDonationsStat) {
        totalDonationsStat.textContent = summary ? String(summary.total_donations ?? 0) : '—';
    }

    renderEligibilityStatus(summary);
}

function renderEligibilityStatus(summary) {
    const indicator = document.getElementById('eligibilityIndicator');
    const statusEl = document.getElementById('eligibilityStatus');
    if (!indicator && !statusEl) return;

    const eligible = summary?.eligible ?? false;
    const status = summary?.eligibility_status || (eligible ? 'eligible' : 'waiting_period');
    const message = summary?.eligibility_message
        || (eligible ? 'You are eligible to donate' : `Eligible in ${summary?.days_until_eligible ?? 0} days`);

    if (indicator) {
        indicator.classList.toggle('eligible', eligible);
        indicator.classList.toggle('ineligible', !eligible);
        indicator.title = message;
    }

    if (statusEl) {
        statusEl.dataset.state = status;
        statusEl.textContent = message;

        let detailList = statusEl.parentElement?.querySelector('.eligibility-detail-list');
        const reasons = Array.isArray(summary?.eligibility_reasons) ? summary.eligibility_reasons : [];

        if (reasons.length > 0) {
            if (!detailList) {
                detailList = document.createElement('ul');
                detailList.className = 'eligibility-detail-list';
                statusEl.insertAdjacentElement('afterend', detailList);
            }
            detailList.innerHTML = reasons.map((reason) => `<li>${escapeHtml(reason)}</li>`).join('');
        } else if (detailList) {
            detailList.remove();
        }

        if (status === 'waiting_period' && summary?.next_eligible_date) {
            const nextDate = new Date(summary.next_eligible_date).toLocaleDateString();
            statusEl.textContent = `${message} (${nextDate})`;
        }
    }
}

async function loadDashboardData(user) {
    try {
        const [summary, donations, upcoming, items] = await Promise.all([
            donationsApi.getSummary(),
            donationsApi.getMy(),
            donationsApi.getUpcoming(),
            bloodRequestsApi.getAll(),
        ]);

        updateUserInfo(user, summary);
        renderDonationHistory(Array.isArray(donations) ? donations : [], Array.isArray(upcoming) ? upcoming : []);
        renderMyRequests(Array.isArray(items) ? items : []);
    } catch (error) {
        console.error('Failed to load dashboard data:', error);
        throw error;
    }
}

function formatDonationStatus(status) {
    return String(status || 'completed').replace(/_/g, ' ');
}

function donationStatusClass(status) {
    const value = String(status || 'completed').toLowerCase();
    if (value === 'completed') return 'status-badge completed';
    if (value === 'cancelled') return 'status-badge cancelled';
    if (value === 'scheduled') return 'status-badge pending';
    return 'status-badge pending';
}

function renderDonationHistory(donations, upcoming) {
    const tbody = document.getElementById('donationHistoryBody');
    const empty = document.getElementById('noDonations');
    if (!tbody) return;

    const combined = [
        ...upcoming.map(item => ({ ...item, _upcoming: true })),
        ...donations.filter(item => item.status !== 'scheduled'),
    ].sort((a, b) => {
        const da = new Date(a.donation_date).getTime();
        const db = new Date(b.donation_date).getTime();
        return db - da;
    });

    tbody.innerHTML = '';

    if (combined.length === 0) {
        if (empty) empty.style.display = 'block';
        return;
    }
    if (empty) empty.style.display = 'none';

    combined.forEach(item => {
        const tr = document.createElement('tr');
        const dateStr = item.donation_date ? new Date(item.donation_date).toLocaleDateString() : '—';
        const status = item._upcoming ? 'scheduled' : (item.status || 'completed');
        tr.innerHTML = `
            <td>${dateStr}</td>
            <td>${escapeHtml(item.blood_type || '—')}</td>
            <td>${item.units_donated ?? 1}</td>
            <td><span class="${donationStatusClass(status)}">${escapeHtml(formatDonationStatus(status))}</span></td>
            <td>${escapeHtml(item.verified_by || item.location || '—')}</td>
        `;
        tbody.appendChild(tr);
    });
}

function renderMyRequests(items) {
    const tbody = document.getElementById('myRequestsBody');
    const empty = document.getElementById('noMyRequests');
    const myRequestsStat = document.getElementById('statMyRequests');
    if (!tbody) return;
    tbody.innerHTML = '';

    const list = Array.isArray(items) ? items : [];
    if (myRequestsStat) myRequestsStat.textContent = String(list.length);

    if (list.length === 0) {
        if (empty) empty.style.display = 'block';
        return;
    }
    if (empty) empty.style.display = 'none';

    list.forEach(req => {
        const tr = document.createElement('tr');
        const status = (req.status || 'pending').toLowerCase();
        const statusClass = status === 'completed' || status === 'approved' ? 'status-badge completed' : status === 'cancelled' || status === 'rejected' ? 'status-badge cancelled' : 'status-badge pending';
        const dateStr = req.requested_date ? new Date(req.requested_date).toLocaleDateString() : '-';
        tr.innerHTML = `
            <td>REQ${req.id}</td>
            <td>${req.blood_type || '—'}</td>
            <td>${req.units_required ?? '—'}</td>
            <td>${dateStr}</td>
            <td><span class="${statusClass}">${req.status || 'pending'}</span></td>
        `;
        tbody.appendChild(tr);
    });
}

function updateDonorLocationStatus(user, eventDetail = null) {
    const statusEl = document.getElementById('donorLocationStatus');
    const card = document.getElementById('donorLocationCard');
    if (!statusEl || !card) return;

    if (eventDetail?.error) {
        card.dataset.state = 'error';
        statusEl.textContent = `Location sharing paused: ${eventDetail.error}. Allow location access in your browser.`;
        return;
    }

    const updatedAt = eventDetail?.location_updated_at || user?.location_updated_at;
    const syncing = isDonorLocationSyncActive();

    if (updatedAt) {
        const when = new Date(updatedAt);
        const ageMin = Math.max(0, Math.round((Date.now() - when.getTime()) / 60000));
        card.dataset.state = 'active';
        statusEl.textContent = syncing
            ? `Live sharing on. Last GPS update ${ageMin === 0 ? 'just now' : `${ageMin} min ago`}.`
            : `Last GPS update ${when.toLocaleString()}. Open this page to resume live sharing.`;
        return;
    }

    card.dataset.state = syncing ? 'pending' : 'inactive';
    statusEl.textContent = syncing
        ? 'Waiting for GPS fix… allow location access when prompted.'
        : 'Location not shared yet. Allow GPS access to appear in nearby donor searches.';
}

function setupEventListeners() {
    // Logout button
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', async () => {
            try {
                await logout();
                window.location.href = '/login.html';
            } catch (error) {
                console.error('Logout error:', error);
                showError('Failed to logout. Please try again.');
            }
        });
    }
    
    // Navigation links
    document.querySelectorAll('.nav-link').forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const page = link.getAttribute('href');
            if (page) {
                window.location.href = page;
            }
        });
    });

    // Sidebar in-page navigation with explicit offset for fixed navbar
    document.querySelectorAll('.sidebar-link[href^="#"]').forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const targetId = link.getAttribute('href');
            const target = document.querySelector(targetId);
            if (!target) return;
            const nav = document.querySelector('.navbar');
            const offset = (nav ? nav.offsetHeight : 0) + 16; // add small gap
            const top = Math.max(0, target.getBoundingClientRect().top + window.scrollY - offset);
            window.scrollTo({ top, behavior: 'smooth' });
        });
    });

    // Edit profile form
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
                    const err = await safeJson(res);
                    throw new Error(err.detail || 'Failed to update profile');
                }
                const updated = await res.json();
                const summary = await donationsApi.getSummary().catch(() => null);
                updateUserInfo(updated, summary);
                renderHealthConditions(updated.health_conditions || []);
                populateEditForm(updated);
                showMessage('Profile updated');
            } catch (err) {
                console.error('Update profile error:', err);
                showError(err.message || 'Failed to update profile');
            } finally {
                setLoading(saveBtn, false);
            }
        });

        const resetBtn = document.getElementById('resetProfileBtn');
        if (resetBtn) {
            resetBtn.addEventListener('click', async () => {
                try {
                    const fresh = await getCurrentUser();
                    populateEditForm(fresh);
                } catch (_) {}
            });
        }
    }

    window.addEventListener('codered:location-updated', (e) => {
        updateDonorLocationStatus(null, e.detail || {});
    });

    const refreshLocationBtn = document.getElementById('refreshDonorLocationBtn');
    if (refreshLocationBtn) {
        refreshLocationBtn.addEventListener('click', async () => {
            refreshLocationBtn.disabled = true;
            try {
                await maybeStartDonorLocationSync();
                const user = await getCurrentUser();
                updateDonorLocationStatus(user);
                showMessage('Refreshing your live location…');
            } catch (err) {
                showError(err.message || 'Could not refresh location');
            } finally {
                refreshLocationBtn.disabled = false;
            }
        });
    }
}

function renderHealthConditions(conditions) {
    const section = document.getElementById('healthConditionsSection');
    if (!section) return;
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
        list.innerHTML = items.map(c => `<span class="health-chip"><i class="fas fa-notes-medical"></i>${escapeHtml(c)}</span>`).join('');
    }
}

function populateEditForm(user) {
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v ?? ''; };
    set('full_name', user.full_name);
    set('phone_number', user.phone_number);
    set('gender', user.gender);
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
    const payload = {
        full_name: emptyToNull(val('full_name')),
        phone_number: emptyToNull(val('phone_number')),
        gender: emptyToNull(val('gender')),
        city: emptyToNull(val('city')),
        state: emptyToNull(val('state')),
        postal_code: emptyToNull(val('postal_code')),
        address: emptyToNull(val('address')),
        health_conditions: hcRaw ? hcRaw.split(',').map(s => s.trim()).filter(Boolean) : []
    };
    return payload;
}

function emptyToNull(v) { return v === '' ? null : v; }

async function safeJson(res) { try { return await res.json(); } catch { return {}; } }

function escapeHtml(s) {
    return String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}
