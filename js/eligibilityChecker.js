/**
 * CodeRed — Donor Eligibility Checker
 * First-screen experience shown on first visit and re-shown after 12 hours.
 * When the user completes, skips, or exits the checker, it is hidden for 12 hours.
 * Stored via localStorage and persistent cookie so the 12-hour cooldown is strictly preserved.
 */
(function () {
    'use strict';

    const STORAGE_KEY_TIME = 'codered_eligibility_last_time';
    const STORAGE_KEY_STATUS = 'codered_eligibility_last_status';
    const STORAGE_KEY_STATE = 'codered_eligibility_state';
    const COOLDOWN_HOURS = 12;
    const COOLDOWN_MS = 12 * 60 * 60 * 1000; // 12 hours in milliseconds

    /**
     * Determines whether the eligibility checker should be shown automatically.
     * Returns true only on guest visits when 12 hours have elapsed since last completion/skip/exit.
     * Never auto-pops up for logged-in users.
     */
    function shouldShowEligibilityChecker() {
        try {
            // Do not show automatically if user is logged in
            const isUserLoggedIn = !!sessionStorage.getItem('currentUser') || !!localStorage.getItem('currentUser');
            if (isUserLoggedIn) {
                return false;
            }

            // Check localStorage first
            let lastTimeStr = localStorage.getItem(STORAGE_KEY_TIME);

            // Cookie fallback in case localStorage was cleared
            if (!lastTimeStr) {
                const match = document.cookie.match(/(?:^|;\s*)codered_eligibility_last_time=([^;]+)/);
                if (match && match[1]) {
                    lastTimeStr = match[1];
                    try { localStorage.setItem(STORAGE_KEY_TIME, lastTimeStr); } catch (_) {}
                }
            }

            if (!lastTimeStr) {
                return true; // First visit
            }

            const lastTime = parseInt(lastTimeStr, 10);
            if (isNaN(lastTime)) {
                return true;
            }

            const elapsed = Date.now() - lastTime;
            return elapsed >= COOLDOWN_MS;
        } catch (e) {
            console.warn('[CodeRed] Error reading eligibility cooldown:', e);
            return false;
        }
    }

    /**
     * Records the dismissal timestamp and status to localStorage and cookie for 12 hours.
     * @param {string} status - Reason/action for dismissal ('completed', 'skipped_homepage', 'skipped_emergency', 'escaped', 'closed')
     */
    function recordCheckerDismissed(status) {
        try {
            const now = Date.now();
            localStorage.setItem(STORAGE_KEY_TIME, now.toString());
            localStorage.setItem(STORAGE_KEY_STATUS, status || 'dismissed');
            localStorage.setItem(STORAGE_KEY_STATE, JSON.stringify({
                timestamp: now,
                status: status || 'dismissed',
                date: new Date(now).toISOString()
            }));

            // Set 12-hour cookie (12 hours = 43200 seconds)
            const maxAge = COOLDOWN_HOURS * 60 * 60;
            document.cookie = `codered_eligibility_last_time=${now}; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
            document.cookie = `codered_eligibility_last_status=${encodeURIComponent(status || 'dismissed')}; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
        } catch (e) {
            console.warn('[CodeRed] Unable to save eligibility checker state:', e);
        }
    }

    const questions = [
        {
            category: 'Age Requirement',
            icon: 'fas fa-birthday-cake',
            title: 'Are you between 18 and 65 years old?',
            subtitle: 'Standard blood donation guidelines require donors to be within this age bracket for personal safety and healthy recovery.',
            options: [
                {
                    id: 'opt_age_yes',
                    title: 'Yes, I am between 18 and 65 years old',
                    desc: 'I meet the standard adult donor age requirement.',
                    qualifying: true,
                    summaryText: 'Age is between 18 and 65'
                },
                {
                    id: 'opt_age_no',
                    title: 'No, I am under 18 or over 65',
                    desc: 'Currently outside the standard donor age window.',
                    qualifying: false,
                    summaryText: 'Age is outside 18–65 range (requires 18–65)',
                    flagMessage: 'Whole blood donors must be between 18 and 65 years old.'
                }
            ]
        },
        {
            category: 'Weight Standard',
            icon: 'fas fa-weight',
            title: 'Do you weigh at least 50 kg (110 lbs)?',
            subtitle: 'Adequate body weight ensures that your body has sufficient circulating blood volume to donate safely without feeling faint.',
            options: [
                {
                    id: 'opt_weight_yes',
                    title: 'Yes, I weigh at least 50 kg (110 lbs)',
                    desc: 'I meet or exceed the minimum donor weight standard.',
                    qualifying: true,
                    summaryText: 'Weight is 50 kg (110 lbs) or above'
                },
                {
                    id: 'opt_weight_no',
                    title: 'No, I weigh less than 50 kg (110 lbs)',
                    desc: 'Currently under the minimum weight requirement.',
                    qualifying: false,
                    summaryText: 'Weight is below 50 kg (minimum 50 kg needed)',
                    flagMessage: 'Minimum weight must be at least 50 kg for safe blood replenishment.'
                }
            ]
        },
        {
            category: 'Health Status',
            icon: 'fas fa-heartbeat',
            title: 'Are you currently feeling well and in good health?',
            subtitle: 'You should be free of active fever, cold, flu, infection, and not currently taking antibiotics or other acute medication.',
            options: [
                {
                    id: 'opt_health_yes',
                    title: 'Yes, I feel healthy and in good wellness today',
                    desc: 'No active fever, flu, infection, or antibiotic treatment.',
                    qualifying: true,
                    summaryText: 'Feeling well and in good health'
                },
                {
                    id: 'opt_health_no',
                    title: 'No, I am unwell, feverish, or on antibiotics',
                    desc: 'Currently recovering from an illness or infection.',
                    qualifying: false,
                    summaryText: 'Currently feeling unwell or under treatment',
                    flagMessage: 'Donors must be symptom-free and fully recovered from infection before donating.'
                }
            ]
        },
        {
            category: 'Donation Frequency',
            icon: 'fas fa-clock',
            title: 'Has it been at least 56 days since your last whole blood donation?',
            subtitle: 'Or select Yes if this will be your very first time donating blood.',
            options: [
                {
                    id: 'opt_interval_yes',
                    title: 'Yes, 56+ days have passed (or first-time donor)',
                    desc: 'My body has had ample time to replenish red blood cells.',
                    qualifying: true,
                    summaryText: '56+ days since last donation (or first time)'
                },
                {
                    id: 'opt_interval_no',
                    title: 'No, I donated whole blood less than 56 days ago',
                    desc: 'Still within the standard post-donation recovery window.',
                    qualifying: false,
                    summaryText: 'Less than 56 days since last donation',
                    flagMessage: 'Please wait at least 56 days between whole blood donations to protect your iron stores.'
                }
            ]
        },
        {
            category: 'Medical & Safety Screening',
            icon: 'fas fa-shield-alt',
            title: 'Have you had major surgery, dental extraction, tattoos, or piercings in the last 6 months?',
            subtitle: 'Also select Yes if you are currently pregnant or breastfeeding within the past 6 months.',
            options: [
                {
                    id: 'opt_safety_no',
                    title: 'No, none of these apply to me',
                    desc: 'No recent surgery, tattoos, piercings, or ongoing pregnancy.',
                    qualifying: true,
                    summaryText: 'No recent surgery, tattoo, or pregnancy deferral'
                },
                {
                    id: 'opt_safety_yes',
                    title: 'Yes, one or more of these applies to me',
                    desc: 'Recent tattoo, piercing, surgical procedure, or pregnancy.',
                    qualifying: false,
                    summaryText: 'Recent procedure / tattoo / pregnancy deferral applies',
                    flagMessage: 'A 6-month temporary deferral is required following major surgeries, tattoos, or childbirth.'
                }
            ]
        }
    ];

    let currentStep = 0; // 0 = welcome, 1..5 = questions, 6 = result
    let userAnswers = {}; // { questionIndex: optionIndex }

    function initEligibilityChecker() {
        const screenEl = document.getElementById('donorEligibilityChecker');
        if (!screenEl) return;

        // Elements
        const welcomeView = document.getElementById('decWelcomeView');
        const questionView = document.getElementById('decQuestionView');
        const resultView = document.getElementById('decResultView');

        const progressWrap = document.getElementById('decProgressWrap');
        const progressBar = document.getElementById('decProgressBar');
        const progressMetaStep = document.getElementById('decProgressMetaStep');
        const progressMetaPct = document.getElementById('decProgressMetaPct');

        const startBtn = document.getElementById('decStartBtn');
        const backBtn = document.getElementById('decBackBtn');
        const nextBtn = document.getElementById('decNextBtn');
        const continueBtn = document.getElementById('decContinueHomeBtn');
        const retakeBtn = document.getElementById('decRetakeBtn');
        const skipHomeBtns = document.querySelectorAll('.dec-skip-home-trigger');
        const emergencyBtns = document.querySelectorAll('.dec-emergency-trigger');

        // Question display elements
        const qCategory = document.getElementById('decQCategory');
        const qTitle = document.getElementById('decQTitle');
        const qSubtitle = document.getElementById('decQSubtitle');
        const optionsGroup = document.getElementById('decOptionsGroup');

        function openCheckerScreen(startFromWelcome = true) {
            document.documentElement.classList.add('dec-checker-active');
            document.documentElement.classList.add('dec-first-visit-active');
            document.body.classList.add('dec-checker-open');
            screenEl.style.display = 'flex';
            if (startFromWelcome) {
                userAnswers = {};
                showWelcome();
                // Immediately record presented so page refresh, navigation, or exit honors the 12-hour cooldown
                recordCheckerDismissed('presented');
            } else {
                currentStep = 1;
                showQuestion(0);
            }
        }

        function closeCheckerScreen() {
            document.documentElement.classList.remove('dec-checker-active');
            document.documentElement.classList.remove('dec-first-visit-active');
            document.body.classList.remove('dec-checker-open');
            screenEl.style.display = 'none';
            document.body.style.overflow = '';
        }

        function showWelcome() {
            currentStep = 0;
            welcomeView.classList.add('dec-view-active');
            questionView.classList.remove('dec-view-active');
            resultView.classList.remove('dec-view-active');
            if (progressWrap) progressWrap.style.display = 'none';
        }

        function showQuestion(qIdx) {
            currentStep = qIdx + 1;
            const q = questions[qIdx];
            if (!q) return;

            welcomeView.classList.remove('dec-view-active');
            questionView.classList.add('dec-view-active');
            resultView.classList.remove('dec-view-active');

            if (progressWrap) {
                progressWrap.style.display = 'block';
                const pct = Math.round(((qIdx + 1) / questions.length) * 100);
                progressBar.style.width = pct + '%';
                progressMetaStep.textContent = `Question ${qIdx + 1} of ${questions.length}`;
                progressMetaPct.textContent = `${pct}%`;
            }

            qCategory.innerHTML = `<i class="${q.icon}"></i> ${q.category}`;
            qTitle.textContent = q.title;
            qSubtitle.textContent = q.subtitle;

            // Render options
            optionsGroup.innerHTML = '';
            const selectedOptIdx = userAnswers[qIdx];

            q.options.forEach((opt, optIdx) => {
                const card = document.createElement('div');
                card.className = 'dec-option-card' + (selectedOptIdx === optIdx ? ' dec-selected' : '');
                card.setAttribute('role', 'radio');
                card.setAttribute('aria-checked', selectedOptIdx === optIdx ? 'true' : 'false');
                card.tabIndex = 0;

                card.innerHTML = `
                    <div class="dec-option-radio"></div>
                    <div class="dec-option-content">
                        <div class="dec-option-title">${opt.title}</div>
                        <div class="dec-option-desc">${opt.desc}</div>
                    </div>
                `;

                function selectThisOption() {
                    userAnswers[qIdx] = optIdx;
                    optionsGroup.querySelectorAll('.dec-option-card').forEach(c => {
                        c.classList.remove('dec-selected');
                        c.setAttribute('aria-checked', 'false');
                    });
                    card.classList.add('dec-selected');
                    card.setAttribute('aria-checked', 'true');
                    nextBtn.disabled = false;
                }

                card.addEventListener('click', selectThisOption);
                card.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        selectThisOption();
                    }
                });

                optionsGroup.appendChild(card);
            });

            // Back button state
            backBtn.disabled = false;

            // Next button state
            nextBtn.disabled = typeof userAnswers[qIdx] === 'undefined';
            if (qIdx === questions.length - 1) {
                nextBtn.innerHTML = `See Result <i class="fas fa-chart-pie"></i>`;
            } else {
                nextBtn.innerHTML = `Next Question <i class="fas fa-arrow-right"></i>`;
            }
        }

        function showResult() {
            currentStep = questions.length + 1;
            welcomeView.classList.remove('dec-view-active');
            questionView.classList.remove('dec-view-active');
            resultView.classList.add('dec-view-active');

            if (progressWrap) {
                progressWrap.style.display = 'block';
                progressBar.style.width = '100%';
                progressMetaStep.textContent = `Completed`;
                progressMetaPct.textContent = `100%`;
            }

            // Record completion status and timestamp to localStorage
            recordCheckerDismissed('completed');

            // Calculate eligibility
            let isEligible = true;
            const flaggedReasons = [];
            const summaryItems = [];

            questions.forEach((q, qIdx) => {
                const chosenOptIdx = userAnswers[qIdx];
                const opt = q.options[chosenOptIdx] || q.options[0];
                if (!opt.qualifying) {
                    isEligible = false;
                    flaggedReasons.push(opt.flagMessage || opt.summaryText);
                    summaryItems.push({ text: opt.summaryText, ok: false });
                } else {
                    summaryItems.push({ text: opt.summaryText, ok: true });
                }
            });

            const iconWrap = document.getElementById('decResultIconWrap');
            const badge = document.getElementById('decResultBadge');
            const title = document.getElementById('decResultTitle');
            const desc = document.getElementById('decResultDesc');
            const summaryGrid = document.getElementById('decSummaryGrid');

            if (isEligible) {
                iconWrap.className = 'dec-result-icon-wrap dec-eligible';
                iconWrap.innerHTML = `<i class="fas fa-check"></i>`;
                badge.className = 'dec-result-badge dec-eligible';
                badge.textContent = 'Preliminary Result: Likely Eligible';
                title.textContent = 'You Appear Eligible to Donate Blood!';
                desc.textContent = 'Great news! Based on your preliminary responses to the core criteria, you meet the initial qualifications to donate whole blood and help save lives.';
            } else {
                iconWrap.className = 'dec-result-icon-wrap dec-deferred';
                iconWrap.innerHTML = `<i class="fas fa-clock"></i>`;
                badge.className = 'dec-result-badge dec-deferred';
                badge.textContent = 'Preliminary Result: Temporary Deferral';
                title.textContent = 'You May Need to Wait Before Donating';
                desc.textContent = 'Based on your answers, you may currently have a temporary deferral: ' + flaggedReasons.join(' ') + ' You can still help in emergencies by sharing requests or volunteering!';
            }

            // Render summary checklist
            summaryGrid.innerHTML = '';
            summaryItems.forEach(item => {
                const div = document.createElement('div');
                div.className = 'dec-summary-item';
                div.innerHTML = `
                    <i class="fas ${item.ok ? 'fa-check-circle' : 'fa-times-circle'}"></i>
                    <span>${item.text}</span>
                `;
                summaryGrid.appendChild(div);
            });
        }

        // Event listeners
        if (startBtn) {
            startBtn.addEventListener('click', () => {
                showQuestion(0);
            });
        }

        if (nextBtn) {
            nextBtn.addEventListener('click', () => {
                const currentQIdx = currentStep - 1;
                if (currentQIdx < questions.length - 1) {
                    showQuestion(currentQIdx + 1);
                } else {
                    showResult();
                }
            });
        }

        if (backBtn) {
            backBtn.addEventListener('click', () => {
                const currentQIdx = currentStep - 1;
                if (currentQIdx === 0) {
                    showWelcome();
                } else if (currentQIdx > 0) {
                    showQuestion(currentQIdx - 1);
                }
            });
        }

        // "Continue to CodeRed" -> opens existing homepage and records completed
        if (continueBtn) {
            continueBtn.addEventListener('click', () => {
                recordCheckerDismissed('completed');
                closeCheckerScreen();
            });
        }

        if (retakeBtn) {
            retakeBtn.addEventListener('click', () => {
                userAnswers = {};
                showQuestion(0);
            });
        }

        // "Skip to Homepage" -> opens existing homepage and records skipped
        skipHomeBtns.forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                recordCheckerDismissed('skipped_homepage');
                closeCheckerScreen();
            });
        });

        // "Skip / Find Blood" -> also opens existing homepage and records skipped
        emergencyBtns.forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                recordCheckerDismissed('skipped_emergency');
                closeCheckerScreen();
            });
        });

        // Close on ESC key when the checker modal is open
        window.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && document.body.classList.contains('dec-checker-open')) {
                recordCheckerDismissed('escaped');
                closeCheckerScreen();
            }
        });

        // Close on clicking backdrop outside modal
        screenEl.addEventListener('click', (e) => {
            if (e.target === screenEl) {
                recordCheckerDismissed('backdrop_click');
                closeCheckerScreen();
            }
        });

        // Expose global methods
        window.CodeRedEligibilityChecker = {
            open: openCheckerScreen,
            close: function (status) {
                recordCheckerDismissed(status || 'closed');
                closeCheckerScreen();
            },
            shouldShow: shouldShowEligibilityChecker,
            recordDismissed: recordCheckerDismissed,
            resetCooldown: function () {
                try {
                    localStorage.removeItem(STORAGE_KEY_TIME);
                    localStorage.removeItem(STORAGE_KEY_STATUS);
                    localStorage.removeItem(STORAGE_KEY_STATE);
                } catch (e) {}
            },
            getStatus: function () {
                try {
                    const time = localStorage.getItem(STORAGE_KEY_TIME);
                    return {
                        lastTime: time ? parseInt(time, 10) : null,
                        lastStatus: localStorage.getItem(STORAGE_KEY_STATUS),
                        cooldownPassed: shouldShowEligibilityChecker()
                    };
                } catch (e) {
                    return null;
                }
            }
        };

        // Hook trigger button on homepage (in eligibility section)
        const openTriggerBtn = document.getElementById('openEligibilityCheckerBtn');
        if (openTriggerBtn) {
            openTriggerBtn.addEventListener('click', () => {
                openCheckerScreen(false);
            });
        }

        // Automatically open the checker only on first visit or after 12 hours
        if (shouldShowEligibilityChecker()) {
            openCheckerScreen(true);
        } else {
            closeCheckerScreen();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initEligibilityChecker);
    } else {
        initEligibilityChecker();
    }
})();
