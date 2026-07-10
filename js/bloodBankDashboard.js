import { showError, showMessage, setLoading } from './utils.js';
import { bloodBankApi } from './api.js';
import { authService, isAuthenticated, logout } from './auth.js';
import { getDashboardPath, isBloodBank } from './roles.js';

let currentBank = null;
let dashboardData = null;
const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];

const NEED_LABELS = {
    critical: 'Critical',
    high: 'High',
    moderate: 'Moderate',
    adequate: 'Adequate',
};

document.addEventListener('DOMContentLoaded', async () => {
    try {
        await authService.initPromise;

        if (!isAuthenticated()) {
            window.location.href = 'login.html?redirect=bloodBankDashboard.html';
            return;
        }

        const user = authService.currentUser;
        if (!isBloodBank(user)) {
            window.location.href = getDashboardPath(user);
            return;
        }

        document.getElementById('logoutBtn')?.addEventListener('click', async () => {
            await logout();
            window.location.href = 'index.html';
        });

        document.getElementById('profileForm')?.addEventListener('submit', handleProfileSave);
        document.getElementById('inventoryForm')?.addEventListener('submit', handleInventorySave);

        await loadDashboard();
    } catch (err) {
        console.error(err);
        window.location.href = 'login.html?redirect=bloodBankDashboard.html';
    }
});

async function loadDashboard() {
    try {
        dashboardData = await bloodBankApi.getDashboard();
        currentBank = dashboardData.facility;
        renderStatus(currentBank);
        renderHero(currentBank);
        fillProfileForm(currentBank);

        const isApproved = currentBank.status === 'approved';
        updateInventoryAccess(isApproved);
        updateDrivesAccess(isApproved);

        renderSummary(dashboardData.summary, currentBank.status);
        renderNeedsGrid(dashboardData.blood_types || [], isApproved);
        renderProvisions(dashboardData.provisions || [], dashboardData.drive_commitments || []);
        renderDriveCollaborations(
            dashboardData.collaborations || [],
            dashboardData.open_drives || [],
            isApproved
        );
        renderInventoryTable(dashboardData.blood_types || []);
    } catch (err) {
        showError(err.message || 'Failed to load dashboard');
    }
}

function renderHero(bank) {
    const title = document.getElementById('dashboardTitle');
    const subtitle = document.getElementById('dashboardSubtitle');
    if (title) {
        title.textContent = bank?.facility_name
            ? `${bank.facility_name} Dashboard`
            : 'Blood Bank Overview';
    }
    if (subtitle) {
        const city = bank?.city ? `${bank.city}, ` : '';
        const state = bank?.state || '';
        const location = (city || state) ? ` for ${city}${state}` : '';
        subtitle.textContent = `Monitor shortages, manage supply, and coordinate with blood drives${location}.`;
    }
}

function renderSummary(summary, status) {
    const approved = status === 'approved';
    document.getElementById('statTotalUnits').textContent = approved ? String(summary?.total_units ?? 0) : '—';
    document.getElementById('statProvidingUnits').textContent = approved ? String(summary?.providing_units ?? 0) : '—';
    document.getElementById('statCriticalNeeds').textContent = approved ? String(summary?.critical_needs ?? 0) : '—';
    document.getElementById('statActiveDrives').textContent = approved
        ? String(summary?.active_drive_collaborations ?? 0)
        : '—';
    document.getElementById('statFacilityStatus').textContent =
        (status || 'pending').replace(/^\w/, c => c.toUpperCase());
}

function renderStatus(bank) {
    const banner = document.getElementById('statusBanner');
    if (!banner) return;

    const status = bank.status || 'pending';
    banner.className = 'bb-status-banner ' + status;

    const messages = {
        pending: {
            icon: 'fa-clock',
            title: 'Registration Under Review',
            text: 'Your facility registration is pending admin approval. You can update your profile while you wait.',
        },
        approved: {
            icon: 'fa-check-circle',
            title: 'Facility Approved',
            text: 'Track inventory needs, see what you\'re providing, and collaborate on blood drives below.',
        },
        rejected: {
            icon: 'fa-times-circle',
            title: 'Registration Not Approved',
            text: 'Please contact support or update your details and reach out for re-review.',
        },
        suspended: {
            icon: 'fa-pause-circle',
            title: 'Account Suspended',
            text: 'Your facility access is temporarily suspended. Contact CodeRed support.',
        },
    };

    const msg = messages[status] || messages.pending;
    banner.innerHTML = `
        <i class="fas ${msg.icon}"></i>
        <div>
            <h3>${escapeHtml(bank.facility_name)} — ${msg.title}</h3>
            <p>${msg.text}</p>
        </div>
    `;
}

function fillProfileForm(bank) {
    const map = {
        editFacilityName: bank.facility_name,
        editLicense: bank.license_number || '',
        editContact: bank.contact_person,
        editPhone: bank.phone,
        editHours: bank.operating_hours || '',
        editAddress: bank.address,
        editCity: bank.city,
        editState: bank.state,
        editPostal: bank.postal_code || '',
        editDescription: bank.description || '',
    };

    Object.entries(map).forEach(([id, value]) => {
        const el = document.getElementById(id);
        if (el) el.value = value;
    });
}

function updateInventoryAccess(enabled) {
    const form = document.getElementById('inventoryForm');
    const lockMsg = document.getElementById('inventoryLockMsg');
    if (lockMsg) lockMsg.style.display = enabled ? 'none' : 'block';
    if (form) {
        form.querySelectorAll('input, select, button').forEach(el => {
            el.disabled = !enabled;
        });
    }
}

function updateDrivesAccess(enabled) {
    const lockMsg = document.getElementById('drivesLockMsg');
    if (lockMsg) lockMsg.style.display = enabled ? 'none' : 'block';
}

function renderNeedsGrid(bloodTypes, isApproved) {
    const grid = document.getElementById('needsGrid');
    if (!grid) return;

    if (!isApproved) {
        grid.innerHTML = '<p class="text-muted">Blood need tracking unlocks after admin approval.</p>';
        return;
    }

    if (!bloodTypes.length) {
        grid.innerHTML = '<p class="text-muted">No blood type data yet. Add inventory to see needs.</p>';
        return;
    }

    const sorted = [...bloodTypes].sort((a, b) => {
        const order = { critical: 0, high: 1, moderate: 2, adequate: 3 };
        return (order[a.need_level] ?? 4) - (order[b.need_level] ?? 4);
    });

    grid.innerHTML = sorted.map(item => {
        const level = item.need_level || 'adequate';
        const pct = item.min_threshold
            ? Math.min(100, Math.round((item.units_available / item.min_threshold) * 100))
            : 0;
        const demandNote = item.pending_requests_demand > 0
            ? `<span class="bb-need-demand">+${item.pending_requests_demand} units requested regionally</span>`
            : '';

        return `
            <button type="button" class="bb-need-card need-${level}" data-prefill-type="${escapeHtml(item.blood_type)}" data-prefill-threshold="${item.min_threshold ?? 10}">
                <div class="bb-need-header">
                    <strong class="bb-need-type">${escapeHtml(item.blood_type)}</strong>
                    <span class="bb-need-badge">${NEED_LABELS[level] || level}</span>
                </div>
                <div class="bb-need-bar-wrap">
                    <div class="bb-need-bar" style="width: ${pct}%"></div>
                </div>
                <div class="bb-need-stats">
                    <span>${item.units_available ?? 0} / ${item.min_threshold ?? 10} units</span>
                    ${item.shortage > 0 ? `<span class="bb-need-shortage">Short ${item.shortage}</span>` : ''}
                </div>
                ${demandNote}
            </button>
        `;
    }).join('');

    grid.querySelectorAll('[data-prefill-type]').forEach(card => {
        card.addEventListener('click', () => prefillInventoryForm(card));
    });
}

function renderProvisions(provisions, commitments) {
    const tbody = document.getElementById('provisionsTableBody');
    const commitList = document.getElementById('driveCommitmentsList');

    if (tbody) {
        if (!provisions.length) {
            tbody.innerHTML = '<tr><td colspan="4" class="bb-empty-cell">No available units to provide right now.</td></tr>';
        } else {
            tbody.innerHTML = provisions.map(p => `
                <tr>
                    <td><strong>${escapeHtml(p.blood_type)}</strong></td>
                    <td>${p.units_providing ?? 0}</td>
                    <td>${escapeHtml(p.status || 'available')}</td>
                    <td>${p.expiry_date ? escapeHtml(p.expiry_date) : '—'}</td>
                </tr>
            `).join('');
        }
    }

    if (commitList) {
        if (!commitments.length) {
            commitList.innerHTML = '<div class="bb-empty-state"><i class="fas fa-handshake"></i><p>No active drive commitments yet.</p><span>Joined drives will appear here once your bank commits support.</span></div>';
        } else {
            commitList.innerHTML = commitments.map(c => `
                <div class="bb-commitment-card">
                    <div class="bb-commitment-head">
                        <strong>${escapeHtml(c.drive_name || 'Blood Drive')}</strong>
                        <span class="bb-drive-status status-${c.drive_status}">${escapeHtml(c.drive_status)}</span>
                    </div>
                    <p>Role: ${escapeHtml(formatRole(c.role))} · ${c.units_committed} units committed</p>
                    <p class="bb-commitment-types">Types: ${(c.blood_types || []).map(escapeHtml).join(', ') || 'All types'}</p>
                    ${c.start_date ? `<p class="bb-commitment-date">Starts ${escapeHtml(c.start_date)}</p>` : ''}
                </div>
            `).join('');
        }
    }
}

function renderDriveCollaborations(collaborations, openDrives, isApproved) {
    const collabList = document.getElementById('collaborationsList');
    const openList = document.getElementById('openDrivesList');

    if (collabList) {
        if (!collaborations.length) {
            collabList.innerHTML = '<div class="bb-empty-state"><i class="fas fa-calendar-plus"></i><p>You haven\'t joined any blood drives yet.</p><span>Use the join section below to start collaborating with upcoming campaigns.</span></div>';
        } else {
            collabList.innerHTML = collaborations.map(c => renderCollaborationCard(c, isApproved)).join('');
            collabList.querySelectorAll('[data-edit-collab]').forEach(btn => {
                btn.addEventListener('click', () => handleEditCollaboration(btn));
            });
            collabList.querySelectorAll('[data-delete-collab]').forEach(btn => {
                btn.addEventListener('click', () => handleDeleteCollaboration(btn));
            });
        }
    }

    if (openList) {
        if (!isApproved) {
            openList.innerHTML = '<div class="bb-empty-state"><i class="fas fa-lock"></i><p>Available drives will appear after approval.</p><span>Your bank must be approved before it can collaborate on drives.</span></div>';
            return;
        }
        if (!openDrives.length) {
            openList.innerHTML = '<div class="bb-empty-state"><i class="fas fa-calendar-check"></i><p>No open drives to join right now.</p><span>Check back soon for upcoming campaigns in your network.</span></div>';
        } else {
            openList.innerHTML = openDrives.map(d => renderOpenDriveCard(d)).join('');
            openList.querySelectorAll('[data-join-drive]').forEach(btn => {
                btn.addEventListener('click', () => handleJoinDrive(btn));
            });
        }
    }
}

function renderCollaborationCard(collab, isApproved) {
    const drive = collab.drive || {};
    const types = (collab.blood_types || []).join(', ') || 'Not specified';
    return `
        <div class="bb-drive-card">
            <div class="bb-drive-card-head">
                <div>
                    <strong>${escapeHtml(drive.location || 'Blood Drive')}</strong>
                    <p class="bb-drive-meta">${escapeHtml(drive.initiator_name || '')} · ${formatDateRange(drive.start_date, drive.end_date)}</p>
                </div>
                <span class="bb-drive-status status-${drive.status || 'upcoming'}">${escapeHtml(drive.status || 'upcoming')}</span>
            </div>
            <div class="bb-drive-card-body">
                <span><i class="fas fa-user-tag"></i> ${escapeHtml(formatRole(collab.role))}</span>
                <span><i class="fas fa-tint"></i> ${escapeHtml(types)}</span>
                <span><i class="fas fa-box"></i> ${collab.units_committed || 0} units</span>
            </div>
            ${collab.notes ? `<p class="bb-drive-note">${escapeHtml(collab.notes)}</p>` : ''}
            ${isApproved && drive.status !== 'completed' && drive.status !== 'cancelled' ? `
                <div class="bb-drive-actions">
                    <button type="button" class="btn btn-outline btn-sm" data-edit-collab="${collab.id}">
                        <i class="fas fa-edit"></i> Update
                    </button>
                    <button type="button" class="btn btn-outline btn-sm btn-danger-soft" data-delete-collab="${collab.id}">
                        <i class="fas fa-trash-alt"></i> Delete
                    </button>
                </div>
            ` : ''}
        </div>
    `;
}

function renderOpenDriveCard(drive) {
    return `
        <div class="bb-drive-card bb-drive-card-open">
            <div class="bb-drive-card-head">
                <div>
                    <strong>${escapeHtml(drive.location)}</strong>
                    <p class="bb-drive-meta">${escapeHtml(drive.initiator_name)} · ${formatDateRange(drive.start_date, drive.end_date)}</p>
                </div>
                <span class="bb-drive-status status-${drive.status}">${escapeHtml(drive.status)}</span>
            </div>
            <p class="bb-drive-helper">Choose how your bank will participate and how much support you can commit.</p>
            <div class="bb-drive-join-form" data-drive-id="${drive.id}">
                <div class="bb-join-grid">
                    <div class="form-group">
                        <label>Your Role</label>
                        <select class="join-role">
                            <option value="collection_point">Collection Point</option>
                            <option value="supply_partner">Supply Partner</option>
                            <option value="host">Co-Host</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label>Units Committed</label>
                        <input type="number" class="join-units" min="0" value="0">
                    </div>
                    <div class="form-group full-width">
                        <label>Blood Types You'll Provide</label>
                        <div class="bb-type-checks">
                            ${BLOOD_TYPES.map(t =>
                                `<label class="bb-type-check"><input type="checkbox" value="${t}" class="join-type"> ${t}</label>`
                            ).join('')}
                        </div>
                    </div>
                    <div class="form-group full-width">
                        <label>Notes (optional)</label>
                        <input type="text" class="join-notes" placeholder="e.g. Cold storage available">
                    </div>
                </div>
                <button type="button" class="btn btn-primary btn-sm" data-join-drive="${drive.id}">
                    <i class="fas fa-handshake"></i> Join Drive
                </button>
            </div>
        </div>
    `;
}

async function handleJoinDrive(btn) {
    const driveId = parseInt(btn.dataset.joinDrive, 10);
    const form = btn.closest('[data-drive-id]');
    if (!form) return;

    const role = form.querySelector('.join-role')?.value || 'collection_point';
    const units = parseInt(form.querySelector('.join-units')?.value, 10) || 0;
    const bloodTypes = [...form.querySelectorAll('.join-type:checked')].map(cb => cb.value);
    const notes = form.querySelector('.join-notes')?.value.trim() || null;

    try {
        setLoading(btn, true);
        await bloodBankApi.collaborateOnDrive(driveId, {
            role,
            blood_types: bloodTypes,
            units_committed: units,
            notes,
        });
        showMessage('Successfully joined the blood drive', 'success');
        await loadDashboard();
    } catch (err) {
        showError(err.message || 'Failed to join drive');
    } finally {
        setLoading(btn, false);
    }
}

async function handleEditCollaboration(btn) {
    const collabId = parseInt(btn.dataset.editCollab, 10);
    const collaboration = (dashboardData?.collaborations || []).find(item => item.id === collabId);
    if (!collaboration) {
        showError('Unable to find this collaboration');
        return;
    }

    const currentRole = collaboration.role || 'collection_point';
    const roleInput = window.prompt(
        'Update role: collection_point, supply_partner, or host',
        currentRole
    );
    if (roleInput === null) return;

    const unitsInput = window.prompt(
        'Update committed units',
        String(collaboration.units_committed || 0)
    );
    if (unitsInput === null) return;

    const typesInput = window.prompt(
        'Update blood types as comma-separated values (e.g. A+, O-, AB+)',
        (collaboration.blood_types || []).join(', ')
    );
    if (typesInput === null) return;

    const notesInput = window.prompt(
        'Update notes (optional)',
        collaboration.notes || ''
    );
    if (notesInput === null) return;

    const units = parseInt(unitsInput, 10);
    if (Number.isNaN(units) || units < 0) {
        showError('Committed units must be 0 or greater');
        return;
    }

    const bloodTypes = typesInput
        .split(',')
        .map(item => item.trim().toUpperCase())
        .filter(Boolean);

    const invalidTypes = bloodTypes.filter(type => !BLOOD_TYPES.includes(type));
    if (invalidTypes.length) {
        showError(`Invalid blood types: ${invalidTypes.join(', ')}`);
        return;
    }

    try {
        setLoading(btn, true);
        await bloodBankApi.updateCollaboration(collabId, {
            role: roleInput.trim() || currentRole,
            units_committed: units,
            blood_types: bloodTypes,
            notes: notesInput.trim() || null,
        });
        showMessage('Collaboration updated successfully', 'success');
        await loadDashboard();
    } catch (err) {
        showError(err.message || 'Failed to update collaboration');
    } finally {
        setLoading(btn, false);
    }
}

async function handleDeleteCollaboration(btn) {
    const collabId = parseInt(btn.dataset.deleteCollab, 10);
    const collaboration = (dashboardData?.collaborations || []).find(item => item.id === collabId);
    const driveName = collaboration?.drive?.location || 'this drive collaboration';
    const confirmed = window.confirm(`Delete ${driveName}? This will remove the collaboration record.`);
    if (!confirmed) return;

    try {
        setLoading(btn, true);
        await bloodBankApi.deleteCollaboration(collabId);
        showMessage('Collaboration deleted successfully', 'success');
        await loadDashboard();
    } catch (err) {
        showError(err.message || 'Failed to delete collaboration');
    } finally {
        setLoading(btn, false);
    }
}

function renderInventoryTable(items) {
    const tbody = document.getElementById('inventoryTableBody');
    if (!tbody) return;
    tbody.innerHTML = '';

    const tracked = items.filter(i => i.units_available > 0 || i.id);
    if (!tracked.length) {
        tbody.innerHTML = '<tr><td colspan="6">No inventory recorded yet.</td></tr>';
        return;
    }

    tracked.forEach(item => {
        const level = item.need_level || 'adequate';
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong>${escapeHtml(item.blood_type)}</strong></td>
            <td>${item.units_available ?? 0}</td>
            <td>${item.min_threshold ?? 10}</td>
            <td><span class="bb-need-badge inline need-${level}">${NEED_LABELS[level] || level}</span></td>
            <td>${item.expiry_date ? escapeHtml(item.expiry_date) : '—'}</td>
            <td>${escapeHtml(item.status || 'available')}</td>
        `;
        tbody.appendChild(tr);
    });
}

async function handleProfileSave(event) {
    event.preventDefault();
    const btn = event.target.querySelector('button[type="submit"]');

    const payload = {
        facility_name: document.getElementById('editFacilityName').value.trim(),
        license_number: document.getElementById('editLicense').value.trim() || null,
        contact_person: document.getElementById('editContact').value.trim(),
        phone: document.getElementById('editPhone').value.trim(),
        operating_hours: document.getElementById('editHours').value.trim() || null,
        address: document.getElementById('editAddress').value.trim(),
        city: document.getElementById('editCity').value.trim(),
        state: document.getElementById('editState').value.trim(),
        postal_code: document.getElementById('editPostal').value.trim() || null,
        description: document.getElementById('editDescription').value.trim() || null,
    };

    try {
        setLoading(btn, true);
        currentBank = await bloodBankApi.updateProfile(payload);
        renderStatus(currentBank);
        showMessage('Profile updated successfully', 'success');
    } catch (err) {
        showError(err.message || 'Failed to update profile');
    } finally {
        setLoading(btn, false);
    }
}

async function handleInventorySave(event) {
    event.preventDefault();
    const btn = event.target.querySelector('button[type="submit"]');

    const bloodType = document.getElementById('invBloodType').value;
    const units = parseInt(document.getElementById('invUnits').value, 10);
    const threshold = parseInt(document.getElementById('invThreshold').value, 10);
    const expiry = document.getElementById('invExpiry').value || null;
    const status = document.getElementById('invStatus').value;

    if (!bloodType || Number.isNaN(units) || units < 0) {
        showError('Please enter a valid blood type and unit count');
        return;
    }

    try {
        setLoading(btn, true);
        await bloodBankApi.upsertInventory({
            blood_type: bloodType,
            units_available: units,
            min_threshold: Number.isNaN(threshold) ? 10 : Math.max(1, threshold),
            expiry_date: expiry,
            status,
        });
        showMessage('Inventory updated', 'success');
        event.target.reset();
        document.getElementById('invThreshold').value = '10';
        await loadDashboard();
    } catch (err) {
        showError(err.message || 'Failed to update inventory');
    } finally {
        setLoading(btn, false);
    }
}

function prefillInventoryForm(card) {
    const type = card.dataset.prefillType;
    const threshold = card.dataset.prefillThreshold;
    const typeInput = document.getElementById('invBloodType');
    const thresholdInput = document.getElementById('invThreshold');

    if (typeInput) typeInput.value = type;
    if (thresholdInput && threshold) thresholdInput.value = threshold;
    document.getElementById('inventory')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    document.getElementById('invUnits')?.focus();
}

function formatRole(role) {
    const labels = {
        collection_point: 'Collection Point',
        supply_partner: 'Supply Partner',
        host: 'Co-Host',
    };
    return labels[role] || role;
}

function formatDateRange(start, end) {
    if (!start) return '';
    if (!end || start === end) return start;
    return `${start} → ${end}`;
}

function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str ?? '';
    return div.innerHTML;
}
