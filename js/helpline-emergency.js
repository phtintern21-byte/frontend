/**
 * CodeRed — Helpline, Emergency Connect & Interactive Features
 */
(function () {
    'use strict';

    // ── Toast Notification Helper ─────────────────────────────
    function showToast(message, iconClass) {
        var toast = document.getElementById('coderedToast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'coderedToast';
            toast.className = 'codered-toast';
            document.body.appendChild(toast);
        }

        var icon = iconClass || 'fas fa-check-circle';
        toast.innerHTML = '<i class="' + icon + '"></i> <span>' + message + '</span>';
        toast.classList.add('show');

        if (window.toastTimeout) clearTimeout(window.toastTimeout);
        window.toastTimeout = setTimeout(function () {
            toast.classList.remove('show');
        }, 3200);
    }

    window.showCodeRedToast = showToast;

    // ── Copy to Clipboard ─────────────────────────────────────
    function initCopyButtons() {
        document.addEventListener('click', function (e) {
            var copyBtn = e.target.closest('[data-copy-number]');
            if (!copyBtn) return;
            e.preventDefault();

            var text = copyBtn.getAttribute('data-copy-number') || '';
            if (!text) return;

            var performCopy = function () {
                var originalHtml = copyBtn.innerHTML;
                copyBtn.innerHTML = '<i class="fas fa-check"></i> Copied!';
                showToast(text + ' copied to clipboard!', 'fas fa-copy');

                setTimeout(function () {
                    copyBtn.innerHTML = originalHtml;
                }, 2200);
            };

            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text).then(performCopy).catch(function () {
                    legacyCopy(text, performCopy);
                });
            } else {
                legacyCopy(text, performCopy);
            }
        });
    }

    function legacyCopy(text, callback) {
        var input = document.createElement('textarea');
        input.value = text;
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        try {
            document.execCommand('copy');
            if (callback) callback();
        } catch (_) {}
        document.body.removeChild(input);
    }

    // ── Emergency Connect SOS Modal ───────────────────────────
    function initEmergencyModal() {
        var modal = document.getElementById('emergencyConnectModal');
        if (!modal) return;

        // Open triggers
        document.addEventListener('click', function (e) {
            var trigger = e.target.closest('.emergency-connect-trigger, [data-open-sos]');
            if (trigger) {
                e.preventDefault();
                openModal(modal);
            }
        });

        // Close triggers
        modal.addEventListener('click', function (e) {
            if (e.target === modal || e.target.closest('.sos-modal-close-btn') || e.target.closest('[data-close-sos]')) {
                e.preventDefault();
                closeModal(modal);
            }
        });

        // Form Submit
        var form = document.getElementById('sosConnectForm');
        if (form) {
            form.addEventListener('submit', function (e) {
                e.preventDefault();

                var patientName = (document.getElementById('sosPatientName') || {}).value || 'Patient';
                var bloodGroup = (document.getElementById('sosBloodGroup') || {}).value || 'O+';
                var units = (document.getElementById('sosUnits') || {}).value || '1';
                var hospital = (document.getElementById('sosHospital') || {}).value || 'Emergency Hospital';
                var phone = (document.getElementById('sosPhone') || {}).value || '';
                var urgency = (document.getElementById('sosUrgency') || {}).value || 'Immediate';

                // Generate Reference Code
                var refCode = 'CR-SOS-' + Math.floor(1000 + Math.random() * 9000);

                // Prepare WhatsApp link
                var waMessage = encodeURIComponent(
                    '🚨 *URGENT BLOOD REQUIRED — CodeRed SOS Alert*' + '\n' +
                    'Incident Code: #' + refCode + '\n' +
                    'Patient: ' + patientName + '\n' +
                    'Blood Group: ' + bloodGroup + '\n' +
                    'Units Required: ' + units + ' Unit(s)\n' +
                    'Hospital / City: ' + hospital + '\n' +
                    'Urgency: ' + urgency + '\n' +
                    'Contact: ' + phone + '\n\n' +
                    'Please connect with on-duty emergency coordinator immediately.'
                );
                var waUrl = 'https://wa.me/919880463355?text=' + waMessage;

                var refDisplay = document.getElementById('sosGeneratedRef');
                if (refDisplay) refDisplay.textContent = '#' + refCode;

                var waBtn = document.getElementById('sosSuccessWaBtn');
                if (waBtn) waBtn.href = waUrl;

                var formView = document.getElementById('sosFormView');
                var successView = document.getElementById('sosSuccessView');

                if (formView) formView.style.display = 'none';
                if (successView) successView.classList.add('active');

                showToast('🚨 SOS Incident #' + refCode + ' registered! Coordinators alerted.', 'fas fa-shield-heart');
            });
        }

        // Reset button
        var resetBtn = document.getElementById('sosNewRequestBtn');
        if (resetBtn) {
            resetBtn.addEventListener('click', function () {
                var formView = document.getElementById('sosFormView');
                var successView = document.getElementById('sosSuccessView');
                if (formView) formView.style.display = 'block';
                if (successView) successView.classList.remove('active');
                if (form) form.reset();
            });
        }
    }

    function openModal(modal) {
        modal.classList.add('active');
        document.body.style.overflow = 'hidden';
    }

    function closeModal(modal) {
        modal.classList.remove('active');
        document.body.style.overflow = '';
    }

    // ── Story & Mission Pill Tabs ─────────────────────────────
    function initStoryTabs() {
        var tabButtons = document.querySelectorAll('.story-tab-btn');
        if (!tabButtons.length) return;

        tabButtons.forEach(function (btn) {
            btn.addEventListener('click', function () {
                var targetId = btn.getAttribute('data-tab');
                if (!targetId) return;

                tabButtons.forEach(function (b) { b.classList.remove('active'); });
                document.querySelectorAll('.story-tab-pane').forEach(function (pane) {
                    pane.classList.remove('active');
                });

                btn.classList.add('active');
                var targetPane = document.getElementById(targetId);
                if (targetPane) targetPane.classList.add('active');
            });
        });
    }

    // ── FAQ Accordion ─────────────────────────────────────────
    function initFaqAccordion() {
        var faqItems = document.querySelectorAll('.faq-item-v2');
        if (!faqItems.length) return;

        faqItems.forEach(function (item) {
            var btn = item.querySelector('.faq-question-btn');
            if (!btn) return;

            btn.addEventListener('click', function () {
                var isOpen = item.classList.contains('active');
                // Close other items
                faqItems.forEach(function (other) { other.classList.remove('active'); });
                if (!isOpen) {
                    item.classList.add('active');
                }
            });
        });
    }

    // ── Animated Counter Numbers ──────────────────────────────
    function initStatCounters() {
        var counters = document.querySelectorAll('[data-counter-target]');
        if (!counters.length) return;

        var observer = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) {
                    var el = entry.target;
                    var target = parseInt(el.getAttribute('data-counter-target'), 10) || 0;
                    var suffix = el.getAttribute('data-counter-suffix') || '';
                    var duration = 1800;
                    var start = 0;
                    var startTime = null;

                    function step(timestamp) {
                        if (!startTime) startTime = timestamp;
                        var progress = Math.min((timestamp - startTime) / duration, 1);
                        var current = Math.floor(progress * target);
                        el.textContent = current.toLocaleString() + suffix;
                        if (progress < 1) {
                            requestAnimationFrame(step);
                        } else {
                            el.textContent = target.toLocaleString() + suffix;
                        }
                    }

                    requestAnimationFrame(step);
                    observer.unobserve(el);
                }
            });
        }, { threshold: 0.2 });

        counters.forEach(function (counter) {
            observer.observe(counter);
        });
    }

    // ── Document Ready ────────────────────────────────────────
    document.addEventListener('DOMContentLoaded', function () {
        initCopyButtons();
        initEmergencyModal();
        initStoryTabs();
        initFaqAccordion();
        initStatCounters();
    });

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
            var modal = document.getElementById('emergencyConnectModal');
            if (modal && modal.classList.contains('active')) {
                closeModal(modal);
            }
        }
    });
})();
