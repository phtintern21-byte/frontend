/**
 * CodeRed AI Donor Assistant
 * Interactive chatbot connected to CodeRed backend database.
 * ONLY included on index.html.
 */

(function () {
    'use strict';

    // State machine
    const state = {
        isOpen: false,
        step: 'idle', // 'idle' | 'waiting_blood_group' | 'waiting_city' | 'waiting_units' | 'waiting_avail_group'
        searchQuery: {
            bloodGroup: '',
            city: '',
            units: 1
        }
    };

    // DOM Elements
    let launcherBtn, chatWindow, closeBtn, resetBtn, chatBody, chatForm, chatInput, sendBtn;

    const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
    const POPULAR_CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Chennai', 'Hyderabad', 'Kolkata', 'Pune'];
    const DONATION_COOLDOWN_DAYS = 56;

    function initChatbot() {
        launcherBtn = document.getElementById('crChatbotLauncher');
        chatWindow = document.getElementById('crChatWindow');
        closeBtn = document.getElementById('crChatCloseBtn');
        resetBtn = document.getElementById('crChatResetBtn');
        chatBody = document.getElementById('crChatBody');
        chatForm = document.getElementById('crChatForm');
        chatInput = document.getElementById('crChatInput');
        sendBtn = document.getElementById('crChatSendBtn');

        if (!launcherBtn || !chatWindow) {
            console.warn('[CodeRed Assistant] Chatbot container not found in DOM.');
            return;
        }

        // Toggle chat window
        launcherBtn.addEventListener('click', toggleChat);
        if (closeBtn) closeBtn.addEventListener('click', closeChat);
        if (resetBtn) resetBtn.addEventListener('click', resetChat);

        // Handle text submission
        if (chatForm) {
            chatForm.addEventListener('submit', function (e) {
                e.preventDefault();
                handleUserSubmit();
            });
        }

        // Delegate clicks for quick options & chips
        if (chatBody) {
            chatBody.addEventListener('click', handleChatBodyClick);
        }

        // Close on Escape key
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && state.isOpen) {
                closeChat();
            }
        });

        // Initialize welcome message
        renderInitialWelcome();
    }

    function toggleChat() {
        if (state.isOpen) {
            closeChat();
        } else {
            openChat();
        }
    }

    function openChat() {
        state.isOpen = true;
        chatWindow.classList.add('cr-chat-open');
        launcherBtn.classList.add('cr-launcher-active');
        launcherBtn.setAttribute('aria-expanded', 'true');
        chatWindow.setAttribute('aria-hidden', 'false');
        if (chatInput) {
            setTimeout(() => chatInput.focus(), 250);
        }
        scrollToBottom();
    }

    function closeChat() {
        state.isOpen = false;
        chatWindow.classList.remove('cr-chat-open');
        launcherBtn.classList.remove('cr-launcher-active');
        launcherBtn.setAttribute('aria-expanded', 'false');
        chatWindow.setAttribute('aria-hidden', 'true');
    }

    function resetChat() {
        state.step = 'idle';
        state.searchQuery = { bloodGroup: '', city: '', units: 1 };
        if (chatBody) {
            chatBody.innerHTML = '';
        }
        renderInitialWelcome();
        if (chatInput) chatInput.value = '';
    }

    function scrollToBottom() {
        if (chatBody) {
            chatBody.scrollTop = chatBody.scrollHeight;
        }
    }

    function getFormattedTime() {
        const now = new Date();
        return now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }

    // ── Message Renderers ──────────────────────────────────────────

    function appendUserMessage(text) {
        const row = document.createElement('div');
        row.className = 'cr-msg-row cr-msg-user';
        row.innerHTML = `
            <div class="cr-msg-bubble">
                ${escapeHtml(text)}
                <span class="cr-msg-time">${getFormattedTime()}</span>
            </div>
        `;
        chatBody.appendChild(row);
        scrollToBottom();
    }

    function appendBotMessage(htmlContent) {
        const row = document.createElement('div');
        row.className = 'cr-msg-row cr-msg-bot';
        row.innerHTML = `
            <div class="cr-msg-avatar" aria-hidden="true">
                <i class="fas fa-robot"></i>
            </div>
            <div class="cr-msg-bubble">
                ${htmlContent}
                <span class="cr-msg-time">${getFormattedTime()}</span>
            </div>
        `;
        chatBody.appendChild(row);
        scrollToBottom();
    }

    function showTypingIndicator(text = 'Checking CodeRed database...') {
        const row = document.createElement('div');
        row.className = 'cr-msg-row cr-msg-bot cr-typing-row';
        row.id = 'crTypingRow';
        row.innerHTML = `
            <div class="cr-msg-avatar" aria-hidden="true"><i class="fas fa-robot"></i></div>
            <div class="cr-typing-wrap">
                <span class="cr-typing-dot"></span>
                <span class="cr-typing-dot"></span>
                <span class="cr-typing-dot"></span>
                <span style="font-size: 0.76rem; color: #64748B; margin-left: 0.35rem;">${escapeHtml(text)}</span>
            </div>
        `;
        chatBody.appendChild(row);
        scrollToBottom();
    }

    function hideTypingIndicator() {
        const row = document.getElementById('crTypingRow');
        if (row) row.remove();
    }

    // ── Initial Welcome Screen ────────────────────────────────────

    function renderInitialWelcome() {
        const datePill = document.createElement('div');
        datePill.className = 'cr-chat-date-pill';
        datePill.textContent = 'Today • CodeRed Assistant';
        chatBody.appendChild(datePill);

        const welcomeHtml = `
            <p style="margin: 0 0 0.5rem 0; font-weight: 600; color: #B3263A;">
                Hi! How can I help you today?
            </p>
            <p style="margin: 0 0 0.75rem 0; font-size: 0.84rem; color: #334155;">
                I can search our live database for donors, check real-time donor availability & cooldowns, locate blood camps, or assist with emergency requests.
            </p>
            <div class="cr-quick-options">
                <button type="button" class="cr-quick-opt-btn" data-action="find-donor">
                    <i class="fas fa-search-location"></i>
                    <span>Find a Blood Donor</span>
                </button>
                <button type="button" class="cr-quick-opt-btn" data-action="check-availability">
                    <i class="fas fa-user-clock"></i>
                    <span>Check Donor Availability</span>
                </button>
                <button type="button" class="cr-quick-opt-btn" data-action="find-camps">
                    <i class="fas fa-campground"></i>
                    <span>Find Blood Camps</span>
                </button>
                <button type="button" class="cr-quick-opt-btn emergency-opt" data-action="emergency-request">
                    <i class="fas fa-ambulance"></i>
                    <span>Emergency Blood Request</span>
                </button>
            </div>
        `;
        appendBotMessage(welcomeHtml);
    }

    // ── Click Delegation for Buttons & Chips ──────────────────────

    function handleChatBodyClick(e) {
        // Quick Options
        const optBtn = e.target.closest('.cr-quick-opt-btn');
        if (optBtn) {
            const action = optBtn.dataset.action;
            handleActionSelection(action);
            return;
        }

        // Blood Group Chip
        const bgChip = e.target.closest('.cr-chip-btn[data-bg]');
        if (bgChip) {
            const bg = bgChip.dataset.bg;
            if (state.step === 'waiting_blood_group') {
                processBloodGroupSelection(bg);
            } else if (state.step === 'waiting_avail_group') {
                processAvailabilityGroupSelection(bg);
            }
            return;
        }

        // City Chip
        const cityChip = e.target.closest('.cr-chip-pill[data-city]');
        if (cityChip) {
            const city = cityChip.dataset.city;
            if (state.step === 'waiting_city') {
                processCitySelection(city);
            }
            return;
        }

        // Units Chip
        const unitChip = e.target.closest('.cr-chip-pill[data-units]');
        if (unitChip) {
            const units = parseInt(unitChip.dataset.units, 10) || 1;
            if (state.step === 'waiting_units') {
                processUnitsSelection(units);
            }
            return;
        }

        // Request Donor Info Button
        const reqInfoBtn = e.target.closest('.cr-donor-req-info-btn');
        if (reqInfoBtn) {
            const donorId = reqInfoBtn.dataset.donorId;
            handleRequestDonorInfo(donorId, reqInfoBtn);
            return;
        }

        // SOS Trigger inside Chat
        const sosTrigger = e.target.closest('.cr-sos-open-modal');
        if (sosTrigger) {
            const modal = document.getElementById('emergencyConnectModal');
            if (modal) {
                modal.classList.add('active');
                modal.setAttribute('aria-hidden', 'false');
                document.body.style.overflow = 'hidden';
            }
            return;
        }
    }

    // ── Action Handlers ───────────────────────────────────────────

    function handleActionSelection(action) {
        switch (action) {
            case 'find-donor':
                startFindDonorFlow();
                break;
            case 'check-availability':
                startCheckAvailabilityFlow();
                break;
            case 'find-camps':
                startFindCampsFlow();
                break;
            case 'emergency-request':
                startEmergencyRequestFlow();
                break;
            default:
                break;
        }
    }

    // ── Flow 1: Find a Blood Donor ────────────────────────────────

    function startFindDonorFlow() {
        appendUserMessage('Find a Blood Donor');
        state.step = 'waiting_blood_group';
        state.searchQuery = { bloodGroup: '', city: '', units: 1 };

        let chipsHtml = '<div class="cr-chips-grid">';
        BLOOD_GROUPS.forEach(bg => {
            chipsHtml += `<button type="button" class="cr-chip-btn" data-bg="${bg}">${bg}</button>`;
        });
        chipsHtml += '</div>';

        const msgHtml = `
            <p style="margin: 0 0 0.35rem 0;"><strong>Step 1 of 3:</strong> What <strong>blood group</strong> is required?</p>
            <p style="margin: 0; font-size: 0.8rem; color: #64748B;">Select from below or type it in the chat:</p>
            ${chipsHtml}
        `;
        appendBotMessage(msgHtml);
    }

    function processBloodGroupSelection(bg) {
        const normalized = normalizeBloodGroup(bg);
        if (!normalized) {
            appendUserMessage(bg);
            appendBotMessage(`"<strong>${escapeHtml(bg)}</strong>" is not recognized as a standard blood group. Please select or type one of: <strong>${BLOOD_GROUPS.join(', ')}</strong>.`);
            return;
        }

        state.searchQuery.bloodGroup = normalized;
        appendUserMessage(normalized);

        state.step = 'waiting_city';

        let cityChipsHtml = '<div class="cr-chips-flex">';
        POPULAR_CITIES.forEach(c => {
            cityChipsHtml += `<button type="button" class="cr-chip-pill" data-city="${c}"><i class="fas fa-map-marker-alt"></i> ${c}</button>`;
        });
        cityChipsHtml += '</div>';

        const msgHtml = `
            <p style="margin: 0 0 0.35rem 0;">Selected Blood Group: <strong style="color: #B3263A;">${normalized}</strong></p>
            <p style="margin: 0 0 0.35rem 0;"><strong>Step 2 of 3:</strong> Which <strong>City or Area</strong> are you searching in?</p>
            <p style="margin: 0; font-size: 0.8rem; color: #64748B;">Pick a popular city or type your specific city / district:</p>
            ${cityChipsHtml}
        `;
        appendBotMessage(msgHtml);
    }

    function processCitySelection(city) {
        const trimmedCity = String(city || '').trim();
        if (!trimmedCity) {
            appendBotMessage('Please enter a valid city or area name.');
            return;
        }

        state.searchQuery.city = trimmedCity;
        appendUserMessage(trimmedCity);

        state.step = 'waiting_units';

        const unitsHtml = `
            <div class="cr-chips-flex">
                <button type="button" class="cr-chip-pill" data-units="1">1 Unit</button>
                <button type="button" class="cr-chip-pill" data-units="2">2 Units</button>
                <button type="button" class="cr-chip-pill" data-units="3">3 Units</button>
                <button type="button" class="cr-chip-pill" data-units="4">4+ Units</button>
            </div>
        `;

        const msgHtml = `
            <p style="margin: 0 0 0.35rem 0;">Location: <strong>${escapeHtml(trimmedCity)}</strong></p>
            <p style="margin: 0 0 0.35rem 0;"><strong>Step 3 of 3:</strong> How many <strong>units of blood</strong> are needed?</p>
            ${unitsHtml}
        `;
        appendBotMessage(msgHtml);
    }

    function processUnitsSelection(units) {
        const count = Math.max(1, parseInt(units, 10) || 1);
        state.searchQuery.units = count;
        appendUserMessage(`${count} Unit${count > 1 ? 's' : ''}`);

        state.step = 'idle';

        // Execute live query to backend database
        executeDonorSearch();
    }

    async function executeDonorSearch() {
        const { bloodGroup, city, units } = state.searchQuery;

        showTypingIndicator(`Connecting to backend database for ${bloodGroup} donors in ${city}...`);

        try {
            const params = new URLSearchParams();
            if (bloodGroup) params.set('blood_type', bloodGroup);
            if (city) params.set('city', city);

            const res = await fetch(`/api/donors/search?${params.toString()}`, {
                method: 'GET',
                credentials: 'include',
                headers: {
                    'Accept': 'application/json'
                }
            });

            hideTypingIndicator();

            if (res.status === 401 || res.status === 403) {
                // Backend requires authenticated session to access donor database
                renderUnauthenticatedDonorNotice(bloodGroup, city, units);
                return;
            }

            if (!res.ok) {
                const errorData = await res.json().catch(() => ({}));
                renderBackendErrorNotice(errorData.detail || `Server error (${res.status})`);
                return;
            }

            const donors = await res.json();
            renderLiveDonorSearchResults(donors, bloodGroup, city, units);

        } catch (err) {
            hideTypingIndicator();
            console.error('[CodeRed Assistant] Donor query failed:', err);
            renderConnectionOfflineNotice();
        }
    }

    function renderLiveDonorSearchResults(donors, bloodGroup, city, units) {
        if (!Array.isArray(donors) || donors.length === 0) {
            const noMatchHtml = `
                <div class="cr-alert-card warning">
                    <div class="cr-alert-title">
                        <i class="fas fa-exclamation-triangle"></i>
                        <span>No Matching Donors in Database</span>
                    </div>
                    <p class="cr-alert-text">
                        No active donors with Blood Group <strong>${escapeHtml(bloodGroup)}</strong> were found registered in <strong>${escapeHtml(city)}</strong>.
                    </p>
                    <div class="cr-alert-actions">
                        <button type="button" class="cr-alert-link primary" onclick="window.location.href='findDonor.html'">
                            <i class="fas fa-globe"></i> Broaden Search (All Cities)
                        </button>
                        <button type="button" class="cr-alert-link emergency" onclick="window.location.href='tel:1800123733'">
                            <i class="fas fa-phone-alt"></i> Call Helpline
                        </button>
                    </div>
                </div>
            `;
            appendBotMessage(noMatchHtml);
            return;
        }

        let cardsHtml = `
            <p style="margin: 0 0 0.4rem 0;">
                <i class="fas fa-database" style="color: #10B981;"></i>
                Found <strong>${donors.length} matching donor(s)</strong> in the database for <strong>${escapeHtml(bloodGroup)}</strong> in <strong>${escapeHtml(city)}</strong> (Requirement: ${units} unit${units > 1 ? 's' : ''}):
            </p>
        `;

        donors.forEach(donor => {
            const name = escapeHtml(donor.full_name || 'Anonymous Donor');
            const bg = escapeHtml(donor.blood_type || bloodGroup);
            const donorCity = escapeHtml(donor.city || city || 'Location on file');
            const address = escapeHtml(donor.address || '');
            const dist = donor.distance_km ? `<span style="font-size: 0.72rem; color: #0284C7;">(${donor.distance_km} km away)</span>` : '';

            // Calculate actual availability status from database last_donated date
            const avail = evaluateDonorAvailability(donor.last_donated);

            cardsHtml += `
                <div class="cr-donor-card">
                    <div class="cr-donor-card-top">
                        <span class="cr-donor-name">${name}</span>
                        <span class="cr-donor-badge">${bg}</span>
                    </div>
                    <div class="cr-donor-detail">
                        <i class="fas fa-map-marker-alt"></i>
                        <span>${donorCity} ${address ? `• ${address}` : ''} ${dist}</span>
                    </div>
                    <div class="cr-donor-detail">
                        <span class="cr-avail-tag ${avail.isReady ? 'cr-avail-ready' : 'cr-avail-cooldown'}">
                            <i class="fas ${avail.isReady ? 'fa-check-circle' : 'fa-clock'}"></i>
                            ${avail.label}
                        </span>
                    </div>
                    <div class="cr-donor-actions">
                        <button type="button" class="cr-donor-btn cr-donor-btn-primary cr-donor-req-info-btn" data-donor-id="${donor.id}">
                            <i class="fas fa-envelope"></i> Request Contact Info
                        </button>
                        <a href="findDonor.html" class="cr-donor-btn cr-donor-btn-outline">
                            <i class="fas fa-external-link-alt"></i> Portal
                        </a>
                    </div>
                </div>
            `;
        });

        appendBotMessage(cardsHtml);
    }

    function evaluateDonorAvailability(lastDonatedStr) {
        if (!lastDonatedStr) {
            return {
                isReady: true,
                label: 'Available Now (Ready to donate)',
                daysAgo: null
            };
        }

        const lastDate = new Date(lastDonatedStr);
        if (isNaN(lastDate.getTime())) {
            return {
                isReady: true,
                label: 'Available Now',
                daysAgo: null
            };
        }

        const today = new Date();
        const diffMs = today.getTime() - lastDate.getTime();
        const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

        if (diffDays >= DONATION_COOLDOWN_DAYS) {
            return {
                isReady: true,
                label: `Available (Last donated ${diffDays} days ago)`,
                daysAgo: diffDays
            };
        } else {
            const daysRemaining = DONATION_COOLDOWN_DAYS - diffDays;
            return {
                isReady: false,
                label: `In 56-day Cooldown (Eligible in ${daysRemaining} days)`,
                daysAgo: diffDays
            };
        }
    }

    async function handleRequestDonorInfo(donorId, btnElement) {
        const originalHtml = btnElement.innerHTML;
        btnElement.disabled = true;
        btnElement.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Requesting...';

        try {
            const res = await fetch(`/api/donors/${donorId}/request-info`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' }
            });

            if (res.ok) {
                btnElement.innerHTML = '<i class="fas fa-check"></i> Request Sent!';
                btnElement.style.background = '#16A34A';
            } else {
                const data = await res.json().catch(() => ({}));
                btnElement.innerHTML = '<i class="fas fa-info-circle"></i> ' + (data.detail || 'Login Needed');
                btnElement.style.background = '#D97706';
            }
        } catch (err) {
            btnElement.innerHTML = '<i class="fas fa-exclamation-triangle"></i> Failed';
            btnElement.style.background = '#DC2626';
        }

        setTimeout(() => {
            btnElement.disabled = false;
            btnElement.innerHTML = originalHtml;
            btnElement.style.background = '';
        }, 3500);
    }

    // ── Notice Renderers (Auth / Offline / Error) ─────────────────

    function renderUnauthenticatedDonorNotice(bloodGroup, city, units) {
        const noticeHtml = `
            <div class="cr-alert-card info">
                <div class="cr-alert-title">
                    <i class="fas fa-lock"></i>
                    <span>Authentication Required for Live Donor Roster</span>
                </div>
                <p class="cr-alert-text">
                    Your request criteria for <strong>${escapeHtml(bloodGroup)}</strong> in <strong>${escapeHtml(city)}</strong> (${units} unit${units > 1 ? 's' : ''}) is ready.
                </p>
                <p class="cr-alert-text" style="margin-top: 0.35rem;">
                    To protect donors' personal contact details and prevent spam, our live donor database requires an authenticated CodeRed account.
                </p>
                <div class="cr-alert-actions">
                    <a href="login.html" class="cr-alert-link primary">
                        <i class="fas fa-sign-in-alt"></i> Log In to View Donors
                    </a>
                    <a href="register.html" class="cr-alert-link outline">
                        <i class="fas fa-user-plus"></i> Register Free
                    </a>
                    <a href="tel:1800123733" class="cr-alert-link emergency">
                        <i class="fas fa-phone-alt"></i> 24/7 Helpline
                    </a>
                </div>
            </div>
        `;
        appendBotMessage(noticeHtml);
    }

    function renderConnectionOfflineNotice() {
        const offlineHtml = `
            <div class="cr-alert-card warning">
                <div class="cr-alert-title">
                    <i class="fas fa-wifi-slash"></i>
                    <span>Backend Server Connection Notice</span>
                </div>
                <p class="cr-alert-text">
                    Could not establish a connection with the CodeRed backend database at <code>/api/donors/search</code>.
                </p>
                <p class="cr-alert-text" style="margin-top: 0.35rem;">
                    Please ensure the Flask backend service is running on <code>http://127.0.0.1:8000</code>.
                </p>
                <div class="cr-alert-actions">
                    <button type="button" class="cr-alert-link primary" onclick="location.reload()">
                        <i class="fas fa-redo"></i> Retry Connection
                    </button>
                    <a href="tel:1800123733" class="cr-alert-link emergency">
                        <i class="fas fa-phone-alt"></i> Call Emergency Desk
                    </a>
                </div>
            </div>
        `;
        appendBotMessage(offlineHtml);
    }

    function renderBackendErrorNotice(detail) {
        const errorHtml = `
            <div class="cr-alert-card warning">
                <div class="cr-alert-title">
                    <i class="fas fa-exclamation-circle"></i>
                    <span>Database Query Notice</span>
                </div>
                <p class="cr-alert-text">${escapeHtml(detail)}</p>
            </div>
        `;
        appendBotMessage(errorHtml);
    }

    // ── Flow 2: Check Donor Availability ──────────────────────────

    function startCheckAvailabilityFlow() {
        appendUserMessage('Check Donor Availability');
        state.step = 'waiting_avail_group';

        let chipsHtml = '<div class="cr-chips-grid">';
        chipsHtml += `<button type="button" class="cr-chip-btn" data-bg="All" style="grid-column: span 4;">Check All Blood Groups</button>`;
        BLOOD_GROUPS.forEach(bg => {
            chipsHtml += `<button type="button" class="cr-chip-btn" data-bg="${bg}">${bg}</button>`;
        });
        chipsHtml += '</div>';

        const msgHtml = `
            <p style="margin: 0 0 0.35rem 0;">Which blood group's donor availability would you like to verify?</p>
            ${chipsHtml}
        `;
        appendBotMessage(msgHtml);
    }

    async function processAvailabilityGroupSelection(bg) {
        state.step = 'idle';
        const isAll = (bg === 'All');
        const selectedGroup = isAll ? '' : normalizeBloodGroup(bg);

        appendUserMessage(isAll ? 'All Blood Groups' : selectedGroup);

        showTypingIndicator(`Querying donor availability in database...`);

        try {
            const url = selectedGroup
                ? `/api/donors/search?blood_type=${encodeURIComponent(selectedGroup)}`
                : '/api/donors/search';

            const res = await fetch(url, {
                method: 'GET',
                credentials: 'include'
            });

            hideTypingIndicator();

            if (res.status === 401 || res.status === 403) {
                const noticeHtml = `
                    <div class="cr-alert-card info">
                        <div class="cr-alert-title">
                            <i class="fas fa-shield-alt"></i>
                            <span>Donor Availability Privacy Protection</span>
                        </div>
                        <p class="cr-alert-text">
                            Detailed donor availability and cooldown timelines are restricted to logged-in users.
                        </p>
                        <div class="cr-alert-actions">
                            <a href="login.html" class="cr-alert-link primary"><i class="fas fa-sign-in-alt"></i> Log In</a>
                            <a href="register.html" class="cr-alert-link outline"><i class="fas fa-user-plus"></i> Register</a>
                        </div>
                    </div>
                `;
                appendBotMessage(noticeHtml);
                return;
            }

            if (!res.ok) {
                renderBackendErrorNotice('Unable to retrieve availability data.');
                return;
            }

            const donors = await res.json();
            if (!Array.isArray(donors) || donors.length === 0) {
                appendBotMessage(`Currently there are <strong>0 registered donors</strong> in the database matching ${isAll ? 'any blood group' : selectedGroup}.`);
                return;
            }

            let availableCount = 0;
            let cooldownCount = 0;

            donors.forEach(d => {
                const status = evaluateDonorAvailability(d.last_donated);
                if (status.isReady) availableCount++;
                else cooldownCount++;
            });

            const availHtml = `
                <div class="cr-alert-card info">
                    <div class="cr-alert-title">
                        <i class="fas fa-check-circle" style="color: #10B981;"></i>
                        <span>Live Availability: ${isAll ? 'All Blood Groups' : selectedGroup}</span>
                    </div>
                    <p class="cr-alert-text">
                        Total Registered Donors Checked: <strong>${donors.length}</strong>
                    </p>
                    <ul style="margin: 0.4rem 0; padding-left: 1.2rem; font-size: 0.8rem; color: #334155;">
                        <li><strong style="color: #065F46;">🟢 ${availableCount} Ready & Available</strong> (No active cooldown)</li>
                        <li><strong style="color: #92400E;">🟡 ${cooldownCount} in 56-day cooldown</strong> (Recently donated)</li>
                    </ul>
                    <div class="cr-alert-actions">
                        <button type="button" class="cr-alert-link primary" onclick="window.location.href='findDonor.html'">
                            <i class="fas fa-search"></i> Open Donor Directory
                        </button>
                    </div>
                </div>
            `;
            appendBotMessage(availHtml);

        } catch (err) {
            hideTypingIndicator();
            renderConnectionOfflineNotice();
        }
    }

    // ── Flow 3: Find Blood Camps ──────────────────────────────────

    async function startFindCampsFlow() {
        appendUserMessage('Find Blood Camps');
        showTypingIndicator('Checking scheduled blood camps in database...');

        try {
            const res = await fetch('/api/drives', {
                method: 'GET',
                credentials: 'include'
            });

            hideTypingIndicator();

            if (!res.ok) {
                renderBackendErrorNotice('Could not load blood camps at this time.');
                return;
            }

            const drives = await res.json();

            if (!Array.isArray(drives) || drives.length === 0) {
                const noCampsHtml = `
                    <div class="cr-alert-card info">
                        <div class="cr-alert-title">
                            <i class="fas fa-calendar-times"></i>
                            <span>No Blood Camps Scheduled</span>
                        </div>
                        <p class="cr-alert-text">
                            There are currently no active or upcoming blood donation camps registered in the CodeRed database.
                        </p>
                        <p class="cr-alert-text" style="margin-top: 0.35rem;">
                            You can organize or host a new blood drive in your company, college, or community!
                        </p>
                        <div class="cr-alert-actions">
                            <a href="hostBloodDrive.html" class="cr-alert-link primary">
                                <i class="fas fa-plus-circle"></i> Host a Blood Drive
                            </a>
                            <a href="drivePortal.html" class="cr-alert-link outline">
                                <i class="fas fa-external-link-alt"></i> Blood Drive Portal
                            </a>
                        </div>
                    </div>
                `;
                appendBotMessage(noCampsHtml);
                return;
            }

            let campHtml = `<p style="margin: 0 0 0.4rem 0;">Found <strong>${drives.length} blood camp(s)</strong> in the database:</p>`;

            drives.forEach(drive => {
                const title = escapeHtml(drive.initiator_name || drive.manager_name || 'Community Blood Drive');
                const loc = escapeHtml(drive.location || 'Location TBA');
                const start = drive.start_date ? new Date(drive.start_date).toLocaleDateString() : 'TBA';
                const end = drive.end_date ? new Date(drive.end_date).toLocaleDateString() : '';

                campHtml += `
                    <div class="cr-camp-card">
                        <div class="cr-camp-title"><i class="fas fa-campground" style="color: #0284C7;"></i> ${title}</div>
                        <div class="cr-camp-detail"><i class="fas fa-map-marker-alt"></i> ${loc}</div>
                        <div class="cr-camp-detail"><i class="fas fa-calendar-alt"></i> ${start} ${end ? `to ${end}` : ''}</div>
                    </div>
                `;
            });

            appendBotMessage(campHtml);

        } catch (err) {
            hideTypingIndicator();
            renderConnectionOfflineNotice();
        }
    }

    // ── Flow 4: Emergency Blood Request ───────────────────────────

    function startEmergencyRequestFlow() {
        appendUserMessage('Emergency Blood Request');

        const emergencyHtml = `
            <div class="cr-alert-card emergency">
                <div class="cr-alert-title">
                    <i class="fas fa-exclamation-circle" style="color: #DC2626; font-size: 1.1rem;"></i>
                    <span>CodeRed 24/7 Priority Emergency Connect</span>
                </div>
                <p class="cr-alert-text">
                    For critical or life-threatening blood requirements, connect directly to our emergency response system:
                </p>
                <div style="background: #FFFFFF; border-radius: 8px; padding: 0.65rem; margin: 0.5rem 0; border: 1px solid #FECACA;">
                    <div style="font-size: 0.85rem; font-weight: 700; color: #991B1B; margin-bottom: 0.2rem;">
                        <i class="fas fa-phone-alt"></i> Toll-Free Hotline: 1800 123 733
                    </div>
                    <div style="font-size: 0.78rem; color: #475569;">
                        Immediate dispatch to matching donors, blood banks, and verified hospitals.
                    </div>
                </div>
                <div class="cr-alert-actions">
                    <a href="tel:1800123733" class="cr-alert-link emergency">
                        <i class="fas fa-phone-alt"></i> Call Helpline Now
                    </a>
                    <button type="button" class="cr-alert-link primary cr-sos-open-modal">
                        <i class="fas fa-bolt"></i> Launch Emergency SOS
                    </button>
                    <a href="requests.html" class="cr-alert-link outline">
                        <i class="fas fa-file-medical"></i> Post Request Ticket
                    </a>
                </div>
            </div>
        `;
        appendBotMessage(emergencyHtml);
    }

    // ── Free-form User Submission & AI Question Handling ──────────

    function handleUserSubmit() {
        if (!chatInput) return;
        const text = chatInput.value.trim();
        if (!text) return;

        chatInput.value = '';

        // If in step flow
        if (state.step === 'waiting_blood_group') {
            processBloodGroupSelection(text);
            return;
        }

        if (state.step === 'waiting_city') {
            processCitySelection(text);
            return;
        }

        if (state.step === 'waiting_units') {
            processUnitsSelection(text);
            return;
        }

        if (state.step === 'waiting_avail_group') {
            processAvailabilityGroupSelection(text);
            return;
        }

        // Handle general prompt / AI questions
        appendUserMessage(text);
        handleGeneralAiQuery(text);
    }

    function handleGeneralAiQuery(text) {
        const lower = text.toLowerCase();

        // Check for quick option phrases
        if (lower.includes('find') && (lower.includes('donor') || lower.includes('blood'))) {
            startFindDonorFlow();
            return;
        }
        if (lower.includes('availability') || lower.includes('available')) {
            startCheckAvailabilityFlow();
            return;
        }
        if (lower.includes('camp') || lower.includes('drive')) {
            startFindCampsFlow();
            return;
        }
        if (lower.includes('emergency') || lower.includes('urgent') || lower.includes('sos')) {
            startEmergencyRequestFlow();
            return;
        }

        // Clinical FAQ matching
        if (lower.includes('eligib') || lower.includes('who can donate') || lower.includes('can i donate')) {
            const eligHtml = `
                <p><strong>Basic Blood Donation Eligibility Criteria:</strong></p>
                <ul style="margin: 0.3rem 0; padding-left: 1.2rem; font-size: 0.8rem; line-height: 1.45;">
                    <li><strong>Age:</strong> 18 to 65 years</li>
                    <li><strong>Weight:</strong> Minimum 50 kg (110 lbs)</li>
                    <li><strong>Cooldown:</strong> At least 56 days (8 weeks) between donations</li>
                    <li><strong>Pulse & BP:</strong> Normal resting pulse and blood pressure</li>
                    <li><strong>Health:</strong> Good general health, no active fever or antibiotic treatment</li>
                </ul>
                <p style="font-size: 0.78rem; color: #64748B; margin-top: 0.35rem;">Final eligibility is confirmed by on-site medical staff.</p>
            `;
            appendBotMessage(eligHtml);
            return;
        }

        if (lower.includes('universal') || lower.includes('compatibility') || lower.includes('match')) {
            const compatHtml = `
                <p><strong>Blood Group Compatibility Summary:</strong></p>
                <ul style="margin: 0.3rem 0; padding-left: 1.2rem; font-size: 0.8rem; line-height: 1.45;">
                    <li><strong>O- (O Negative):</strong> Universal Red Cell Donor</li>
                    <li><strong>AB+ (AB Positive):</strong> Universal Recipient</li>
                    <li><strong>A+ / B+:</strong> Can receive from respective groups and O type</li>
                </ul>
                <div class="cr-alert-actions" style="margin-top: 0.35rem;">
                    <a href="bloodCompatibility.html" class="cr-alert-link primary">
                        <i class="fas fa-heartbeat"></i> View Interactive Compatibility Chart
                    </a>
                </div>
            `;
            appendBotMessage(compatHtml);
            return;
        }

        // If general AI prompt was asked, explain state of AI configuration
        const aiMissingHtml = `
            <div class="cr-alert-card info">
                <div class="cr-alert-title">
                    <i class="fas fa-robot"></i>
                    <span>CodeRed Assistant (Database Engine)</span>
                </div>
                <p class="cr-alert-text">
                    I am directly connected to your local CodeRed database for verified donor lookups, camp searches, and emergency routing.
                </p>
                <p class="cr-alert-text" style="margin-top: 0.35rem; color: #475569;">
                    <em>Note: External Large Language Model AI (e.g., Google Gemini or OpenAI API key) is not configured in this backend environment.</em>
                </p>
                <p class="cr-alert-text" style="margin-top: 0.35rem;">
                    Please select one of the verified options below to query the database:
                </p>
                <div class="cr-quick-options" style="margin-top: 0.5rem;">
                    <button type="button" class="cr-quick-opt-btn" data-action="find-donor">
                        <i class="fas fa-search-location"></i> <span>Find a Blood Donor</span>
                    </button>
                    <button type="button" class="cr-quick-opt-btn" data-action="check-availability">
                        <i class="fas fa-user-clock"></i> <span>Check Donor Availability</span>
                    </button>
                    <button type="button" class="cr-quick-opt-btn" data-action="find-camps">
                        <i class="fas fa-campground"></i> <span>Find Blood Camps</span>
                    </button>
                    <button type="button" class="cr-quick-opt-btn emergency-opt" data-action="emergency-request">
                        <i class="fas fa-ambulance"></i> <span>Emergency Blood Request</span>
                    </button>
                </div>
            </div>
        `;
        appendBotMessage(aiMissingHtml);
    }

    // ── Helper Utilities ──────────────────────────────────────────

    function normalizeBloodGroup(input) {
        if (!input) return null;
        const cleaned = input.toUpperCase().replace(/\s+/g, '');
        const match = cleaned.match(/^(A|B|AB|O)(\+|\-)$/);
        return match ? match[0] : null;
    }

    function escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    // Initialize once DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initChatbot);
    } else {
        initChatbot();
    }

})();
