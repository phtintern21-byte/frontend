import { logout, getCurrentUser, enforceSessionSecurity } from './auth.js';

document.addEventListener('DOMContentLoaded', async function() {
    // 0. Verify authentication and manager/admin role (with bfcache protection)
    try {
        const user = await enforceSessionSecurity(['manager', 'admin']);
        if (!user) return;
    } catch (err) {
        window.location.replace('login.html?redirect=managerDashboard.html');
        return;
    }
    // ──────────────────────────────────────────────────────────
    // 1. Manager Statistics & Drives
    // ──────────────────────────────────────────────────────────
    const createDriveForm = document.getElementById('create-drive-form');
    const drivesTableBody = document.getElementById('drives-table-body');

    fetchManagerStats();
    if (drivesTableBody) fetchAndDisplayDrives();

    if (createDriveForm) {
        createDriveForm.addEventListener('submit', function(event) {
            event.preventDefault();

            const coordinatorsValue = document.getElementById('coordinators')?.value || '';
            const coordinatorsArray = coordinatorsValue ? coordinatorsValue.split(',').map(name => name.trim()) : [];

            const driveData = {
                manager_name: document.getElementById('manager-name')?.value || '',
                initiator_name: document.getElementById('initiator-name')?.value || '',
                location: document.getElementById('location')?.value || '',
                start_date: document.getElementById('start-date')?.value || '',
                end_date: document.getElementById('end-date')?.value || '',
                blood_units_collected: parseInt(document.getElementById('blood-units-collected')?.value || '0', 10),
                team_size: parseInt(document.getElementById('team-size')?.value || '1', 10),
                coordinators: coordinatorsArray,
            };

            fetch('/api/drives', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(driveData),
            })
            .then(res => {
                if (!res.ok) throw new Error('Failed to create drive');
                return res.json();
            })
            .then(() => {
                createDriveForm.reset();
                fetchAndDisplayDrives();
                loadEmailHistory(); // Camp invite emails may have been generated!
                alert('Blood drive created successfully! Camp notifications have been triggered for eligible donors.');
            })
            .catch(err => {
                console.error('Error creating drive:', err);
                alert('Could not create the drive. Please try again.');
            });
        });
    }

    function fetchAndDisplayDrives() {
        fetch('/api/drives')
            .then(res => res.json())
            .then(drives => {
                if (!drivesTableBody) return;
                drivesTableBody.innerHTML = '';

                if (!Array.isArray(drives) || drives.length === 0) {
                    drivesTableBody.innerHTML = '<tr><td colspan="8" style="text-align: center; color: #94a3b8; padding: 1.5rem;">No blood drives found.</td></tr>';
                    return;
                }

                drives.forEach(drive => {
                    const row = document.createElement('tr');
                    const startDate = drive.start_date ? new Date(drive.start_date).toLocaleDateString() : 'N/A';
                    const endDate = drive.end_date ? new Date(drive.end_date).toLocaleDateString() : 'N/A';
                    const dateRange = `${startDate} - ${endDate}`;
                    const coordinatorsList = Array.isArray(drive.coordinators) ? drive.coordinators.join(', ') : (drive.coordinators || 'None');
                    const status = drive.status || 'Active';

                    row.innerHTML = `
                        <td><strong>${escapeHtml(drive.manager_name || '—')}</strong></td>
                        <td>${escapeHtml(drive.initiator_name || '—')}</td>
                        <td>${escapeHtml(drive.location || '—')}</td>
                        <td>${escapeHtml(dateRange)}</td>
                        <td><span style="font-weight: 700; color: #b3263a;">${drive.blood_units_collected ?? 0}</span> units</td>
                        <td>${drive.team_size ?? 0}</td>
                        <td>${escapeHtml(coordinatorsList)}</td>
                        <td><span class="status-badge status-${status.toLowerCase()}">${escapeHtml(status)}</span></td>
                    `;
                    drivesTableBody.appendChild(row);
                });
            })
            .catch(err => {
                console.error('Error fetching drives:', err);
            });
    }

    function fetchManagerStats() {
        fetch('/api/manager/stats')
            .then(res => res.json())
            .then(data => {
                const totalUsers = document.getElementById('total-users');
                const totalDonations = document.getElementById('total-donations');
                const bloodRequests = document.getElementById('blood-requests');

                if (totalUsers) totalUsers.textContent = data.total_users ?? 0;
                if (totalDonations) totalDonations.textContent = data.total_blood_units ?? 0;
                if (bloodRequests) bloodRequests.textContent = data.total_requests ?? 0;
            })
            .catch(err => console.error('Stats error:', err));
    }

    // ──────────────────────────────────────────────────────────
    // 2. Email Settings & Automatic Triggers
    // ──────────────────────────────────────────────────────────
    const intervalSelect = document.getElementById('reminder-interval-select');
    const toggleWelcome = document.getElementById('toggle-welcome-emails');
    const toggleReminders = document.getElementById('toggle-donation-reminders');
    const toggleCamp = document.getElementById('toggle-camp-invites');
    const toggleUrgent = document.getElementById('toggle-urgent-alerts');
    const lastReminderDisplay = document.getElementById('last-reminder-run-display');
    const totalEmailsSentEl = document.getElementById('total-emails-sent');
    const heroGmailAddress = document.getElementById('hero-gmail-address');
    const settingsForm = document.getElementById('emailSettingsForm');
    const runRemindersBtn = document.getElementById('runRemindersNowBtn');
    const settingsStatusMsg = document.getElementById('settings-status-msg');

    function loadEmailSettings() {
        fetch('/api/manager/email-settings')
            .then(res => res.json())
            .then(cfg => {
                if (intervalSelect && cfg.reminder_interval_days) {
                    intervalSelect.value = String(cfg.reminder_interval_days);
                }
                if (toggleWelcome) toggleWelcome.checked = Boolean(cfg.welcome_enabled);
                if (toggleReminders) toggleReminders.checked = Boolean(cfg.reminders_enabled);
                if (toggleCamp) toggleCamp.checked = Boolean(cfg.camp_invitations_enabled);
                if (toggleUrgent) toggleUrgent.checked = Boolean(cfg.urgent_alerts_enabled);

                if (lastReminderDisplay) {
                    lastReminderDisplay.value = cfg.last_reminder_run
                        ? new Date(cfg.last_reminder_run).toLocaleString()
                        : 'Never (Ready to run)';
                }
                if (totalEmailsSentEl) {
                    totalEmailsSentEl.textContent = cfg.total_sent ?? 0;
                }
                if (heroGmailAddress && cfg.smtp_sender) {
                    heroGmailAddress.textContent = cfg.smtp_sender;
                }
            })
            .catch(err => console.error('Error loading email settings:', err));
    }

    loadEmailSettings();

    if (settingsForm) {
        settingsForm.addEventListener('submit', function(e) {
            e.preventDefault();
            const payload = {
                reminder_interval_days: parseInt(intervalSelect?.value || '90', 10),
                welcome_enabled: toggleWelcome?.checked ?? true,
                reminders_enabled: toggleReminders?.checked ?? true,
                camp_invitations_enabled: toggleCamp?.checked ?? true,
                urgent_alerts_enabled: toggleUrgent?.checked ?? true,
            };

            fetch('/api/manager/email-settings', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            })
            .then(res => res.json())
            .then(data => {
                if (settingsStatusMsg) {
                    settingsStatusMsg.textContent = 'Settings saved successfully!';
                    settingsStatusMsg.style.display = 'inline-block';
                    setTimeout(() => { settingsStatusMsg.style.display = 'none'; }, 3000);
                }
            })
            .catch(err => {
                console.error('Failed to save settings:', err);
                alert('Could not save email settings.');
            });
        });
    }

    if (runRemindersBtn) {
        runRemindersBtn.addEventListener('click', function() {
            runRemindersBtn.disabled = true;
            runRemindersBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Checking & Sending...';

            fetch('/api/manager/email-reminders/run', { method: 'POST' })
            .then(res => res.json())
            .then(result => {
                runRemindersBtn.disabled = false;
                runRemindersBtn.innerHTML = '<i class="fas fa-bolt" style="color: #eab308;"></i> Run Reminder Check Now';
                alert(`Reminder Check Complete!\n• Sent: ${result.sent}\n• Skipped (Opt-out/Recent): ${result.skipped}\n• Failed: ${result.failed}`);
                loadEmailSettings();
                loadEmailHistory();
            })
            .catch(err => {
                runRemindersBtn.disabled = false;
                runRemindersBtn.innerHTML = '<i class="fas fa-bolt" style="color: #eab308;"></i> Run Reminder Check Now';
                console.error('Error running reminders:', err);
                alert('Error running reminders.');
            });
        });
    }

    // ──────────────────────────────────────────────────────────
    // 3. Live Template Previews & Real Test Sending
    // ──────────────────────────────────────────────────────────
    const templateIframe = document.getElementById('templatePreviewIframe');
    const previewFrameWrap = document.getElementById('previewFrameWrap');
    const btnPreviewDesktop = document.getElementById('btnPreviewDesktop');
    const btnPreviewMobile = document.getElementById('btnPreviewMobile');
    const testRecipientInput = document.getElementById('test-recipient-email');
    const sendTestEmailBtn = document.getElementById('sendTestEmailBtn');
    const testStatusMsg = document.getElementById('test-email-status-msg');
    let currentTemplateType = 'welcome';

    function loadTemplatePreview(type) {
        currentTemplateType = type || 'welcome';
        fetch(`/api/manager/email-templates/preview?template_type=${currentTemplateType}&sample_name=Rahul+Sharma`)
            .then(res => res.json())
            .then(data => {
                if (templateIframe && data.html) {
                    templateIframe.srcdoc = data.html;
                }
            })
            .catch(err => console.error('Error loading template preview:', err));
    }

    loadTemplatePreview('welcome');

    document.querySelectorAll('.template-tab-btn').forEach(btn => {
        btn.addEventListener('click', function() {
            document.querySelectorAll('.template-tab-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            const type = btn.dataset.type;
            loadTemplatePreview(type);
        });
    });

    if (btnPreviewDesktop && btnPreviewMobile && previewFrameWrap) {
        btnPreviewDesktop.addEventListener('click', () => {
            previewFrameWrap.classList.remove('mobile');
            previewFrameWrap.classList.add('desktop');
        });
        btnPreviewMobile.addEventListener('click', () => {
            previewFrameWrap.classList.remove('desktop');
            previewFrameWrap.classList.add('mobile');
        });
    }

    if (sendTestEmailBtn) {
        sendTestEmailBtn.addEventListener('click', function() {
            const email = (testRecipientInput?.value || '').trim();
            if (!email || !email.includes('@')) {
                alert('Please enter a valid email address to send the test email.');
                testRecipientInput?.focus();
                return;
            }

            sendTestEmailBtn.disabled = true;
            sendTestEmailBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sending via Gmail...';
            if (testStatusMsg) testStatusMsg.style.display = 'none';

            fetch('/api/manager/email-test', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    to_email: email,
                    email_type: currentTemplateType,
                    sample_name: 'CodeRed Tester'
                })
            })
            .then(async res => {
                const data = await res.json();
                if (!res.ok) throw new Error(data.detail || data.error || 'Failed to send test email');
                return data;
            })
            .then(data => {
                sendTestEmailBtn.disabled = false;
                sendTestEmailBtn.innerHTML = '<i class="fas fa-envelope-circle-check"></i> Send Real Test Email';
                if (testStatusMsg) {
                    testStatusMsg.style.display = 'block';
                    testStatusMsg.style.color = '#15803d';
                    testStatusMsg.innerHTML = `<i class="fas fa-check-circle"></i> Success: Real test email delivered to <strong>${escapeHtml(email)}</strong>! Check inbox.`;
                }
                loadEmailHistory();
                loadEmailSettings();
            })
            .catch(err => {
                sendTestEmailBtn.disabled = false;
                sendTestEmailBtn.innerHTML = '<i class="fas fa-envelope-circle-check"></i> Send Real Test Email';
                if (testStatusMsg) {
                    testStatusMsg.style.display = 'block';
                    testStatusMsg.style.color = '#b91c1c';
                    testStatusMsg.innerHTML = `<i class="fas fa-exclamation-circle"></i> ${escapeHtml(err.message)}`;
                }
            });
        });
    }

    // ──────────────────────────────────────────────────────────
    // 4. Real Email Delivery History Table
    // ──────────────────────────────────────────────────────────
    const logsTbody = document.getElementById('email-logs-tbody');
    const filterLogType = document.getElementById('filter-log-type');
    const refreshLogsBtn = document.getElementById('refreshEmailLogsBtn');

    function loadEmailHistory() {
        const typeFilter = filterLogType?.value || '';
        const url = `/api/manager/email-history?limit=50${typeFilter ? '&email_type=' + encodeURIComponent(typeFilter) : ''}`;

        fetch(url)
            .then(res => res.json())
            .then(logs => {
                if (!logsTbody) return;
                logsTbody.innerHTML = '';

                if (!Array.isArray(logs) || logs.length === 0) {
                    logsTbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: #94a3b8; padding: 2rem;">No email records found.</td></tr>';
                    return;
                }

                logs.forEach(item => {
                    const row = document.createElement('tr');
                    const statusClass = item.status === 'sent' ? 'status-sent' : (item.status === 'failed' ? 'status-failed' : 'status-skipped');
                    const statusIcon = item.status === 'sent' ? 'fa-check-circle' : (item.status === 'failed' ? 'fa-times-circle' : 'fa-ban');
                    const formattedDate = item.sent_at ? new Date(item.sent_at).toLocaleString() : 'N/A';

                    row.innerHTML = `
                        <td>
                            <strong>${escapeHtml(item.recipient_email)}</strong>
                            <div style="font-size: 0.8rem; color: #64748b;">${escapeHtml(item.recipient_name || 'Donor')}</div>
                        </td>
                        <td><span class="type-pill">${escapeHtml(item.email_type.replace('_', ' '))}</span></td>
                        <td><span style="font-weight: 500; font-size: 0.88rem;">${escapeHtml(item.subject)}</span></td>
                        <td>
                            <span class="status-pill ${statusClass}">
                                <i class="fas ${statusIcon}"></i> ${escapeHtml(item.status)}
                            </span>
                        </td>
                        <td style="font-size: 0.84rem; color: #475569;">${escapeHtml(formattedDate)}</td>
                        <td style="font-size: 0.8rem; color: ${item.error_message ? '#dc2626' : '#16a34a'};">
                            ${escapeHtml(item.error_message || 'Delivered to inbox')}
                        </td>
                    `;
                    logsTbody.appendChild(row);
                });
            })
            .catch(err => {
                console.error('Error loading email logs:', err);
            });
    }

    loadEmailHistory();

    if (filterLogType) filterLogType.addEventListener('change', loadEmailHistory);
    if (refreshLogsBtn) refreshLogsBtn.addEventListener('click', loadEmailHistory);

    // ──────────────────────────────────────────────────────────
    // Helpers & Logout
    // ──────────────────────────────────────────────────────────
    function escapeHtml(text) {
        if (text === null || text === undefined) return '';
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    document.getElementById('logoutBtn')?.addEventListener('click', async (e) => {
        e.preventDefault();
        try {
            await logout();
        } catch (err) {
            sessionStorage.removeItem('currentUser');
            window.location.replace('login.html');
        }
    });
});
