/**
 * CodeRed UI — public site nav + general fluid interactions
 */
(function () {
    'use strict';

    var BLOOD_TYPES = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];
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

    function initAuthNav() {
        var loginLink = document.getElementById('loginLink');
        var logoutLink = document.getElementById('logoutLink');
        var registerLink = document.getElementById('registerLink');
        if (!loginLink && !logoutLink) return;

        function sync() {
            var loggedIn = !!sessionStorage.getItem('currentUser');
            if (loginLink) loginLink.style.display = loggedIn ? 'none' : '';
            if (logoutLink) logoutLink.style.display = loggedIn ? 'inline-flex' : 'none';
            if (registerLink) registerLink.style.display = loggedIn ? 'none' : '';
        }

        sync();
        window.addEventListener('storage', sync);
    }

    function initLogoutLink() {
        var link = document.getElementById('logoutLink');
        if (!link || link.dataset.bound) return;
        link.dataset.bound = '1';
        link.addEventListener('click', function (e) {
            e.preventDefault();
            if (window.authService && typeof window.authService.logout === 'function') {
                window.authService.logout();
                return;
            }
            fetch('/api/logout', { method: 'POST', credentials: 'include' })
                .catch(function () {})
                .finally(function () {
                    sessionStorage.removeItem('currentUser');
                    window.location.href = 'index.html';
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
    });

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') closeAllNavs();
    });
})();
