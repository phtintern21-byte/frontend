/**
 * CodeRed UI — public site nav + general fluid interactions
 */
(function () {
    'use strict';

    var BLOOD_TYPES = ['AB+', 'O+', 'A+', 'B+', 'AB-', 'O-', 'A-', 'B-'];
    var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var backdrop = null;

    function isAppShell() {
        return document.body.classList.contains('app-shell') ||
            !!document.querySelector('.admin-container');
    }

    function getCurrentPage() {
        var page = window.location.pathname.split('/').pop().toLowerCase();
        return page || 'index.html';
    }

    function setActiveNavLink() {
        var current = getCurrentPage();
        document.querySelectorAll('.navbar .nav-menu a, .navbar .nav-links > a').forEach(function (link) {
            if (link.classList.contains('btn')) return;
            link.classList.remove('active');
            link.removeAttribute('aria-current');
            var href = (link.getAttribute('href') || '').split('/').pop().toLowerCase();
            if (href && href === current) {
                link.classList.add('active');
                link.setAttribute('aria-current', 'page');
            }
        });
    }

    function escapeHtml(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function initAuthNav() {
        var loginLink = document.getElementById('loginLink');
        var logoutLink = document.getElementById('logoutLink');
        var registerLink = document.getElementById('registerLink');

        if (!loginLink && !logoutLink) return;

        function sync(loggedIn, user) {
            if (typeof loggedIn !== 'boolean') {
                loggedIn = !!sessionStorage.getItem('currentUser') || !!localStorage.getItem('currentUser');
            }
            if (!user) {
                try {
                    user = JSON.parse(sessionStorage.getItem('currentUser') || localStorage.getItem('currentUser') || 'null');
                } catch (_) {}
            }

            if (loginLink) loginLink.style.display = loggedIn ? 'none' : '';
            if (registerLink) registerLink.style.display = loggedIn ? 'none' : '';

            // Clean up old badges or dashboard links
            var oldUserBadge = document.getElementById('navUserBadge');
            if (oldUserBadge) oldUserBadge.remove();
            var oldDashboardLink = document.getElementById('navDashboardLink');
            if (oldDashboardLink) oldDashboardLink.remove();
            var staleNavDashboards = document.querySelectorAll('#dashboardLink, .nav-dashboard-link, .nav-dashboard');
            staleNavDashboards.forEach(function (el) { el.remove(); });

            if (logoutLink) {
                logoutLink.style.display = loggedIn ? 'inline-flex' : 'none';
                if (!logoutLink.classList.contains('nav-cta')) {
                    logoutLink.classList.add('btn', 'btn-outline', 'nav-cta');
                }
                if (!logoutLink.innerHTML.includes('Sign Out')) {
                    logoutLink.innerHTML = '<i class="fas fa-sign-out-alt"></i> Sign Out';
                }
            }

            if (loggedIn && user) {
                var parentNav = (logoutLink && logoutLink.parentNode) || (loginLink && loginLink.parentNode);
                if (parentNav) {
                    // 1. Add user account name / greeting badge
                    var badge = document.createElement('span');
                    badge.id = 'navUserBadge';
                    badge.className = 'nav-user-badge';
                    badge.style.display = 'inline-flex';
                    badge.style.alignItems = 'center';
                    badge.style.gap = '0.4rem';
                    badge.style.fontWeight = '600';
                    badge.style.fontSize = '0.88rem';
                    badge.style.color = 'var(--text-primary, #1e293b)';
                    badge.style.padding = '0.35rem 0.65rem';
                    badge.style.borderRadius = '20px';
                    badge.style.background = 'rgba(179, 38, 58, 0.08)';

                    var displayName = user.full_name || (user.email ? user.email.split('@')[0] : 'Account');
                    var role = user.role || (user.is_admin ? 'admin' : (user.is_manager ? 'manager' : (user.is_blood_bank ? 'blood_bank' : 'donor')));
                    badge.innerHTML = '<i class="fas fa-user-circle" style="color: #b3263a; font-size: 1.05rem;"></i> <span>' + escapeHtml(displayName) + '</span>';

                    // 2. Add role-appropriate dashboard shortcut link
                    var dashLink = document.createElement('a');
                    dashLink.id = 'navDashboardLink';
                    dashLink.className = 'btn btn-outline nav-cta';
                    dashLink.style.display = 'inline-flex';
                    dashLink.style.alignItems = 'center';
                    dashLink.style.gap = '0.35rem';

                    if (role === 'admin' || role === 'manager') {
                        dashLink.href = 'adminDashboard.html';
                        dashLink.innerHTML = '<i class="fas fa-shield-alt"></i> Console';
                    } else if (role === 'blood_bank') {
                        dashLink.href = 'bloodBankDashboard.html';
                        dashLink.innerHTML = '<i class="fas fa-hospital"></i> Bank Dashboard';
                    } else {
                        dashLink.href = 'dashboard.html';
                        dashLink.innerHTML = '<i class="fas fa-gauge"></i> Dashboard';
                    }

                    if (logoutLink) {
                        parentNav.insertBefore(badge, logoutLink);
                        parentNav.insertBefore(dashLink, logoutLink);
                    } else {
                        parentNav.appendChild(badge);
                        parentNav.appendChild(dashLink);
                    }
                }
            }
        }

        sync();
        window.addEventListener('storage', function () { sync(); });

        // Verify with backend /api/me (single-flight shared with auth.js) to keep navbar accurately synced
        function fetchMeShared(forceRefresh) {
            try {
                if (localStorage.getItem('codered_demo_mode') === '1' || sessionStorage.getItem('codered_demo_mode') === '1' || /(?:^|;\s*)codered_demo_mode=1(?:;|$)/.test(document.cookie || '')) {
                    var demoRaw = sessionStorage.getItem('currentUser') || localStorage.getItem('currentUser') || localStorage.getItem('codered_demo_registered_user');
                    if (demoRaw) {
                        return Promise.resolve({ ok: true, status: 200, user: JSON.parse(demoRaw), errorData: null });
                    }
                }
            } catch (_) {}
            if (!forceRefresh && window.__coderedMeCache) {
                if (window.__coderedMeCache.inFlight || (Date.now() - window.__coderedMeCache.ts < 2000)) {
                    return window.__coderedMeCache.promise;
                }
            }
            var t = null;
            try {
                t = localStorage.getItem('token') || sessionStorage.getItem('token');
            } catch (_) {}
            var hdrs = { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' };
            if (t) {
                hdrs['Authorization'] = 'Bearer ' + t;
            }
            var p = fetch('/api/me', { credentials: 'include', cache: 'no-store', headers: hdrs })
                .then(function (res) {
                    return res.json().catch(function () { return null; }).then(function (data) {
                        var result = {
                            ok: res.ok,
                            status: res.status,
                            user: res.ok ? data : null,
                            errorData: res.ok ? null : data
                        };
                        if (window.__coderedMeCache && window.__coderedMeCache.promise === p) {
                            window.__coderedMeCache.inFlight = false;
                            window.__coderedMeCache.ts = Date.now();
                        }
                        return result;
                    });
                })
                .catch(function (err) {
                    if (window.__coderedMeCache && window.__coderedMeCache.promise === p) {
                        window.__coderedMeCache = null;
                    }
                    throw err;
                });
            window.__coderedMeCache = { promise: p, inFlight: true, ts: Date.now() };
            return p;
        }

        var protectedPages = [
            'dashboard.html', 'admindashboard.html', 'managerdashboard.html',
            'bloodbankdashboard.html', 'donormanagement.html', 'security.html',
            'bloodbank.html', 'requests.html'
        ];
        function handleUnauthenticated(errData) {
            try {
                sessionStorage.removeItem('currentUser');
                sessionStorage.removeItem('token');
                localStorage.removeItem('currentUser');
                localStorage.removeItem('token');
            } catch (_) {}
            sync(false, null);
            var page = getCurrentPage();
            if (protectedPages.indexOf(page) !== -1) {
                var isExpired = errData && (errData.code === 'SESSION_EXPIRED' || (errData.detail && errData.detail.toLowerCase().includes('expired')));
                window.location.replace('login.html?redirect=' + encodeURIComponent(page) + (isExpired ? '&expired=1' : ''));
            }
        }

        var hasLocalHint = false;
        try {
            hasLocalHint = Boolean(
                localStorage.getItem('token') ||
                sessionStorage.getItem('token') ||
                localStorage.getItem('currentUser') ||
                sessionStorage.getItem('currentUser')
            );
        } catch (_) {}

        if (hasLocalHint || protectedPages.indexOf(getCurrentPage()) !== -1) {
            fetchMeShared(false)
                .then(function (res) {
                    if (res.ok && res.user) {
                        var user = res.user;
                        try {
                            var serialized = JSON.stringify(user);
                            sessionStorage.setItem('currentUser', serialized);
                            localStorage.setItem('currentUser', serialized);
                            var tokenVal = user.token || user.session_token;
                            if (tokenVal) {
                                sessionStorage.setItem('token', tokenVal);
                                localStorage.setItem('token', tokenVal);
                            }
                        } catch (_) {}
                        sync(true, user);
                    } else {
                        handleUnauthenticated(res.errorData);
                    }
                })
                .catch(function () {
                    // Keep local state on network error
                });
        }

        // Browser Back / Forward button bfcache security guard
        window.addEventListener('pageshow', function (event) {
            if (event.persisted || (window.performance && window.performance.getEntriesByType && window.performance.getEntriesByType('navigation')[0]?.type === 'back_forward')) {
                sync();
                fetchMeShared(true)
                    .then(function (res) {
                        if (res.ok && res.user) {
                            sync(true, res.user);
                        } else {
                            handleUnauthenticated(res.errorData);
                        }
                    }).catch(function () {});
            }
        });
    }

    function clearClientSession() {
        try {
            sessionStorage.removeItem('currentUser');
            sessionStorage.clear();
            var eligTime = localStorage.getItem('codered_eligibility_last_time');
            var eligStatus = localStorage.getItem('codered_eligibility_last_status');
            var eligState = localStorage.getItem('codered_eligibility_state');
            localStorage.removeItem('currentUser');
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            localStorage.clear();
            if (eligTime) localStorage.setItem('codered_eligibility_last_time', eligTime);
            if (eligStatus) localStorage.setItem('codered_eligibility_last_status', eligStatus);
            if (eligState) localStorage.setItem('codered_eligibility_state', eligState);
            document.cookie = 'token=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT; Max-Age=0;';
            document.cookie = 'token=; Path=/; Domain=' + window.location.hostname + '; Expires=Thu, 01 Jan 1970 00:00:01 GMT; Max-Age=0;';
            document.cookie = 'session_token=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT; Max-Age=0;';
            document.cookie = 'session_token=; Path=/; Domain=' + window.location.hostname + '; Expires=Thu, 01 Jan 1970 00:00:01 GMT; Max-Age=0;';
        } catch (_) {}
    }

    function initLogoutLink() {
        var triggers = document.querySelectorAll('#logoutLink, #logoutBtn, .sidebar-logout, .btn-logout, [data-action="logout"]');
        triggers.forEach(function (link) {
            if (!link || link.dataset.boundLogout) return;
            link.dataset.boundLogout = '1';

            link.addEventListener('click', function (e) {
                e.preventDefault();
                if (link.dataset.loggingOut === '1') return;
                link.dataset.loggingOut = '1';

                var finishLocal = function () {
                    clearClientSession();
                    window.location.replace('login.html?logged_out=1');
                };

                if (typeof window.logout === 'function') {
                    Promise.resolve(window.logout()).catch(finishLocal);
                    return;
                }

                if (window.authService && typeof window.authService.logout === 'function') {
                    Promise.resolve(window.authService.logout()).catch(finishLocal);
                    return;
                }

                import('/js/auth.js')
                    .then(function (m) {
                        return (m && typeof m.logout === 'function') ? m.logout() : finishLocal();
                    })
                    .catch(function () {
                        return fetch('/api/logout', {
                            method: 'POST',
                            credentials: 'include',
                            cache: 'no-store',
                        }).finally(finishLocal);
                    });
            });
        });
    }

    function initNavbarStructure() {
        document.querySelectorAll('.navbar').forEach(function (navbar) {
            if (navbar.classList.contains('nav-ready')) return;

            var logo = navbar.querySelector('.logo');
            var navLinks = navbar.querySelector('.nav-links');
            if (!navLinks) return;

            if (!navbar.querySelector('.nav-inner')) {
                var inner = document.createElement('div');
                inner.className = 'nav-inner';
                while (navbar.firstChild) inner.appendChild(navbar.firstChild);
                navbar.appendChild(inner);
                logo = inner.querySelector('.logo');
                navLinks = inner.querySelector('.nav-links');
            }

            if (logo && logo.tagName !== 'A') {
                var logoLink = document.createElement('a');
                logoLink.href = 'index.html';
                logoLink.className = logo.className;
                logoLink.innerHTML = logo.innerHTML;
                logo.parentNode.replaceChild(logoLink, logo);
            }

            if (!navLinks.querySelector('.nav-menu')) {
                var menu = document.createElement('div');
                menu.className = 'nav-menu';
                var indicator = document.createElement('span');
                indicator.className = 'nav-indicator';
                menu.appendChild(indicator);

                var actions = document.createElement('div');
                actions.className = 'nav-actions';

                Array.prototype.slice.call(navLinks.children).forEach(function (child) {
                    var isAction = child.classList.contains('btn') ||
                        child.classList.contains('nav-cta') ||
                        child.classList.contains('nav-donate') ||
                        child.classList.contains('nav-dashboard') ||
                        child.id === 'dashboardLink' ||
                        child.id === 'logoutLink';
                    (isAction ? actions : menu).appendChild(child);
                });

                navLinks.appendChild(menu);
                navLinks.appendChild(actions);
            }

            navbar.classList.add('nav-ready');
        });
    }

    function initNavIndicator() {
        if (window.innerWidth < 961) return;

        document.querySelectorAll('.nav-menu').forEach(function (menu) {
            var indicator = menu.querySelector('.nav-indicator');
            if (!indicator) return;

            function moveTo(link) {
                if (!link || window.innerWidth < 961) return;
                var menuRect = menu.getBoundingClientRect();
                var linkRect = link.getBoundingClientRect();
                indicator.style.left = (linkRect.left - menuRect.left) + 'px';
                indicator.style.width = linkRect.width + 'px';
                menu.classList.add('has-indicator');
            }

            var active = menu.querySelector('a.active');
            if (active) moveTo(active);

            menu.querySelectorAll('a').forEach(function (link) {
                link.addEventListener('mouseenter', function () { moveTo(link); });
            });

            menu.addEventListener('mouseleave', function () {
                var current = menu.querySelector('a.active');
                if (current) moveTo(current);
            });

            window.addEventListener('resize', function () {
                var current = menu.querySelector('a.active');
                if (current && window.innerWidth >= 961) moveTo(current);
            });
        });
    }

    function getBackdrop() {
        if (!backdrop) {
            backdrop = document.createElement('div');
            backdrop.className = 'nav-backdrop';
            backdrop.addEventListener('click', closeAllNavs);
            document.body.appendChild(backdrop);
        }
        return backdrop;
    }

    function closeAllNavs() {
        document.querySelectorAll('.nav-links.open').forEach(function (el) { el.classList.remove('open'); });
        document.querySelectorAll('.nav-toggle.active').forEach(function (el) {
            el.classList.remove('active');
            el.setAttribute('aria-expanded', 'false');
        });
        if (backdrop) backdrop.classList.remove('visible');
        document.body.style.overflow = '';
    }

    function initMobileNav() {
        document.querySelectorAll('.navbar').forEach(function (navbar) {
            if (navbar.querySelector('.nav-toggle')) return;
            var inner = navbar.querySelector('.nav-inner') || navbar;
            var navLinks = inner.querySelector('.nav-links');
            if (!navLinks) return;

            var toggle = document.createElement('button');
            toggle.className = 'nav-toggle';
            toggle.setAttribute('aria-label', 'Open menu');
            toggle.setAttribute('aria-expanded', 'false');
            toggle.innerHTML = '<span></span><span></span><span></span>';
            inner.appendChild(toggle);

            toggle.addEventListener('click', function () {
                var isOpen = navLinks.classList.toggle('open');
                toggle.classList.toggle('active', isOpen);
                toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
                document.body.style.overflow = isOpen ? 'hidden' : '';
                getBackdrop().classList.toggle('visible', isOpen);
            });

            navLinks.querySelectorAll('a').forEach(function (link) {
                link.addEventListener('click', function () {
                    if (window.innerWidth < 961) closeAllNavs();
                });
            });
        });
    }

    function initNavbarScroll() {
        document.querySelectorAll('.navbar').forEach(function (navbar) {
            var ticking = false;
            function onScroll() {
                if (!ticking) {
                    requestAnimationFrame(function () {
                        navbar.classList.toggle('scrolled', window.scrollY > 10);
                        ticking = false;
                    });
                    ticking = true;
                }
            }
            onScroll();
            window.addEventListener('scroll', onScroll, { passive: true });
        });
    }

    function initScrollReveal() {
        if (!('IntersectionObserver' in window)) return;

        var selectors = [
            '.process-step', '.reason-card', '.fact-card', '.feature-card', '.criterion',
            '.stat-card', '.request-card', '.drive-card', '.step-card',
            '.faq-item', '.hero-stat', '.content-card', '.about-section'
        ].join(',');

        var elements = document.querySelectorAll(selectors);
        if (!elements.length) return;

        var observer = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) {
                    entry.target.classList.add('revealed');
                    observer.unobserve(entry.target);
                }
            });
        }, { threshold: 0.06, rootMargin: '0px 0px -20px 0px' });

        elements.forEach(function (el, i) {
            el.classList.add('reveal-on-scroll');
            el.style.transitionDelay = (i % 6) * 0.07 + 's';
            observer.observe(el);
        });
    }

    function initSidebarHighlight() {
        var sidebarLinks = document.querySelectorAll('.app-sidebar .sidebar-link[href^="#"]');
        if (!sidebarLinks.length) return;

        var sections = [];
        sidebarLinks.forEach(function (link) {
            var id = link.getAttribute('href').slice(1);
            var section = document.getElementById(id);
            if (section) sections.push({ link: link, section: section });
        });
        if (!sections.length) return;

        var ticking = false;
        function highlight() {
            if (!ticking) {
                requestAnimationFrame(function () {
                    var scrollPos = window.scrollY + 100;
                    var current = sections[0];
                    sections.forEach(function (item) {
                        if (item.section.offsetTop <= scrollPos) current = item;
                    });
                    sidebarLinks.forEach(function (l) { l.classList.remove('active'); });
                    if (current) current.link.classList.add('active');
                    ticking = false;
                });
                ticking = true;
            }
        }

        window.addEventListener('scroll', highlight, { passive: true });
        highlight();
    }

    function initBloodTypeCycle() {
        var el = document.getElementById('heroBloodType');
        if (!el) return;
        var idx = 0;
        setInterval(function () {
            idx = (idx + 1) % BLOOD_TYPES.length;
            el.style.opacity = '0';
            el.style.transform = 'rotate(45deg) scale(0.8)';
            setTimeout(function () {
                el.textContent = BLOOD_TYPES[idx];
                el.style.opacity = '1';
                el.style.transform = 'rotate(45deg) scale(1)';
            }, 350);
        }, 3000);
    }

    function initHeroParallax() {
        if (reducedMotion) return;
        var hero = document.querySelector('.hero');
        var visual = document.querySelector('.hero-visual');
        if (!hero || !visual) return;

        var cx = 0, cy = 0, tx = 0, ty = 0;
        hero.addEventListener('mousemove', function (e) {
            var r = hero.getBoundingClientRect();
            tx = ((e.clientX - r.left) / r.width - 0.5) * 16;
            ty = ((e.clientY - r.top) / r.height - 0.5) * 12;
        });
        hero.addEventListener('mouseleave', function () { tx = 0; ty = 0; });

        (function loop() {
            cx += (tx - cx) * 0.07;
            cy += (ty - cy) * 0.07;
            visual.style.transform = 'translate(' + cx + 'px, ' + cy + 'px)';
            requestAnimationFrame(loop);
        })();
    }

    function initButtonRipple() {
        if (reducedMotion) return;
        document.addEventListener('click', function (e) {
            var btn = e.target.closest('.btn');
            if (!btn) return;
            var rect = btn.getBoundingClientRect();
            var size = Math.max(rect.width, rect.height);
            var ripple = document.createElement('span');
            ripple.className = 'btn-ripple';
            ripple.style.width = ripple.style.height = size + 'px';
            ripple.style.left = (e.clientX - rect.left - size / 2) + 'px';
            ripple.style.top = (e.clientY - rect.top - size / 2) + 'px';
            btn.appendChild(ripple);
            ripple.addEventListener('animationend', function () { ripple.remove(); });
        });
    }

    function initSmoothAnchors() {
        document.querySelectorAll('a[href^="#"]').forEach(function (anchor) {
            anchor.addEventListener('click', function (e) {
                var id = this.getAttribute('href');
                if (id.length < 2) return;
                var target = document.querySelector(id);
                if (!target) return;
                e.preventDefault();
                var offset = isAppShell() ? 24 : (parseInt(getComputedStyle(document.documentElement).getPropertyValue('--navbar-height')) || 72) + 16;
                window.scrollTo({
                    top: target.getBoundingClientRect().top + window.scrollY - offset,
                    behavior: 'smooth'
                });
            });
        });
    }

    function initCardTilt() {
        if (reducedMotion || window.innerWidth < 900 || isAppShell()) return;
        document.querySelectorAll('.process-step, .reason-card, .feature-card').forEach(function (card) {
            card.addEventListener('mousemove', function (e) {
                var rect = card.getBoundingClientRect();
                var x = (e.clientX - rect.left) / rect.width - 0.5;
                var y = (e.clientY - rect.top) / rect.height - 0.5;
                card.style.transform = 'translateY(-6px) perspective(600px) rotateX(' + (-y * 3) + 'deg) rotateY(' + (x * 3) + 'deg)';
            });
            card.addEventListener('mouseleave', function () { card.style.transform = ''; });
        });
    }

    document.addEventListener('DOMContentLoaded', function () {
        try {
            var notice = sessionStorage.getItem('login_notice');
            if (notice) {
                sessionStorage.removeItem('login_notice');
                import('./utils.js').then(function (m) {
                    if (m && typeof m.showMessage === 'function') {
                        m.showMessage(notice, 'success');
                    }
                }).catch(function () {});
            }
        } catch (_) {}

        if (!isAppShell()) {
            initNavbarStructure();
            initMobileNav();
            setActiveNavLink();
            initNavIndicator();
            initNavbarScroll();
            initAuthNav();
            initLogoutLink();
        }

        initScrollReveal();
        initSidebarHighlight();
        initBloodTypeCycle();
        initHeroParallax();
        initButtonRipple();
        initSmoothAnchors();
        initCardTilt();
        initFloatingHelpline();
        initCookieConsent();
    });

    function initFloatingHelpline() {
        document.addEventListener('click', function (e) {
            var toggleBtn = e.target.closest('.floating-helpline-btn');
            var closeBtn = e.target.closest('.floating-menu-close');
            var menu = document.querySelector('.floating-helpline-menu');

            if (toggleBtn) {
                e.preventDefault();
                if (menu) menu.classList.toggle('active');
                return;
            }

            if (closeBtn) {
                e.preventDefault();
                if (menu) menu.classList.remove('active');
                return;
            }

            if (menu && menu.classList.contains('active') && !e.target.closest('.floating-helpline-container')) {
                menu.classList.remove('active');
            }
        });
    }

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
            closeAllNavs();
            var menu = document.querySelector('.floating-helpline-menu');
            if (menu) menu.classList.remove('active');
        }
    });

    function initCookieConsent() {
        function getConsentCookie() {
            try {
                var match = document.cookie.match(/(?:^|;\s*)codered_cookie_consent=([^;]+)/);
                if (match) return decodeURIComponent(match[1]);
                return localStorage.getItem('codered_cookie_consent');
            } catch (_) {
                return null;
            }
        }

        function setConsentCookie(choice) {
            try {
                var maxAge = 365 * 24 * 60 * 60; // 1 year
                document.cookie = 'codered_cookie_consent=' + encodeURIComponent(choice) + '; Path=/; Max-Age=' + maxAge + '; SameSite=Lax';
                localStorage.setItem('codered_cookie_consent', choice);
            } catch (_) {}
        }

        // If user has already made a choice (Accept or Reject), do not show banner
        if (getConsentCookie()) return;

        // Prevent duplicate banner insertion
        if (document.getElementById('codered-cookie-consent-banner')) return;

        var banner = document.createElement('div');
        banner.id = 'codered-cookie-consent-banner';
        banner.setAttribute('role', 'dialog');
        banner.setAttribute('aria-live', 'polite');
        banner.setAttribute('aria-label', 'Cookie Consent Notice');
        banner.innerHTML = [
            '<style>',
            '#codered-cookie-consent-banner {',
            '  position: fixed;',
            '  bottom: 20px;',
            '  left: 50%;',
            '  transform: translateX(-50%);',
            '  width: min(680px, calc(100% - 32px));',
            '  background: #ffffff;',
            '  color: #1e293b;',
            '  border-radius: 12px;',
            '  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.15), 0 0 0 1px rgba(179, 38, 58, 0.15);',
            '  padding: 16px 20px;',
            '  z-index: 99999;',
            '  display: flex;',
            '  align-items: center;',
            '  justify-content: space-between;',
            '  gap: 16px;',
            '  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;',
            '  animation: coderedCookieSlideUp 0.35s cubic-bezier(0.16, 1, 0.3, 1) forwards;',
            '}',
            '@keyframes coderedCookieSlideUp {',
            '  from { opacity: 0; transform: translate(-50%, 20px); }',
            '  to { opacity: 1; transform: translate(-50%, 0); }',
            '}',
            '#codered-cookie-consent-banner.closing {',
            '  opacity: 0;',
            '  transform: translate(-50%, 20px);',
            '  transition: opacity 0.25s ease, transform 0.25s ease;',
            '}',
            '.codered-cookie-content {',
            '  font-size: 13.5px;',
            '  line-height: 1.5;',
            '  color: #334155;',
            '  flex: 1;',
            '}',
            '.codered-cookie-title {',
            '  font-weight: 700;',
            '  color: #b3263a;',
            '  margin-bottom: 3px;',
            '  display: flex;',
            '  align-items: center;',
            '  gap: 6px;',
            '}',
            '.codered-cookie-actions {',
            '  display: flex;',
            '  align-items: center;',
            '  gap: 10px;',
            '  flex-shrink: 0;',
            '}',
            '.codered-cookie-btn {',
            '  padding: 8px 18px;',
            '  font-size: 13.5px;',
            '  font-weight: 600;',
            '  border-radius: 8px;',
            '  cursor: pointer;',
            '  border: none;',
            '  transition: all 0.2s ease;',
            '  outline: none;',
            '  white-space: nowrap;',
            '}',
            '.codered-cookie-btn.accept {',
            '  background: #b3263a;',
            '  color: #ffffff;',
            '  box-shadow: 0 2px 8px rgba(179, 38, 58, 0.25);',
            '}',
            '.codered-cookie-btn.accept:hover {',
            '  background: #991b1b;',
            '}',
            '.codered-cookie-btn.reject {',
            '  background: #f1f5f9;',
            '  color: #475569;',
            '  border: 1px solid #cbd5e1;',
            '}',
            '.codered-cookie-btn.reject:hover {',
            '  background: #e2e8f0;',
            '  color: #1e293b;',
            '}',
            '@media (max-width: 600px) {',
            '  #codered-cookie-consent-banner {',
            '    flex-direction: column;',
            '    align-items: stretch;',
            '    bottom: 12px;',
            '    width: calc(100% - 24px);',
            '    padding: 14px 16px;',
            '  }',
            '  .codered-cookie-actions {',
            '    justify-content: flex-end;',
            '  }',
            '}',
            '</style>',
            '<div class="codered-cookie-content">',
            '  <div class="codered-cookie-title">🍪 Cookie Consent</div>',
            '  <div>We use cookies to improve your browsing experience, manage secure sessions, and ensure website functionality. Please choose your cookie preference.</div>',
            '</div>',
            '<div class="codered-cookie-actions">',
            '  <button type="button" class="codered-cookie-btn reject" id="codered-cookie-reject">Reject</button>',
            '  <button type="button" class="codered-cookie-btn accept" id="codered-cookie-accept">Accept</button>',
            '</div>'
        ].join('\n');

        document.body.appendChild(banner);

        function handleChoice(choice) {
            setConsentCookie(choice);
            banner.classList.add('closing');
            setTimeout(function () {
                if (banner && banner.parentNode) {
                    banner.parentNode.removeChild(banner);
                }
            }, 250);
        }

        var acceptBtn = document.getElementById('codered-cookie-accept');
        var rejectBtn = document.getElementById('codered-cookie-reject');

        if (acceptBtn) {
            acceptBtn.addEventListener('click', function () {
                handleChoice('accepted');
            });
        }

        if (rejectBtn) {
            rejectBtn.addEventListener('click', function () {
                handleChoice('rejected');
            });
        }
    }
})();
