import { showError, showMessage, setLoading, validateEmail, validatePhone, getBrowserLocation, initPasswordToggles, detectAndDisplayLiveLocation } from './utils.js';
import { register, login, isAuthenticated, authService } from './auth.js';
import { bloodBankApi } from './api.js';
import { getDashboardPath } from './roles.js';

let latestDetectedLocation = null;

const REGISTER_TYPES = {
    DONOR: 'donor',
    BLOOD_BANK: 'blood-bank',
};

let activeType = REGISTER_TYPES.DONOR;

const DONOR_REQUIRED = [
    'fullName', 'email', 'phoneNumber', 'password', 'confirmPassword',
    'bloodType', 'address', 'city', 'state', 'postalCode', 'dob', 'gender',
];

const BLOOD_BANK_REQUIRED = [
    'bbFacilityName', 'bbContactPerson', 'bbPhone', 'bbEmail',
    'bbPassword', 'bbConfirmPassword', 'bbAddress', 'bbCity', 'bbState',
];

document.addEventListener('DOMContentLoaded', async () => {
    initPasswordToggles();
    await authService.initPromise;

    if (isAuthenticated()) {
        const user = authService.currentUser;
        window.location.href = getDashboardPath(user);
        return;
    }

    const form = document.getElementById('registrationForm');
    if (!form) return;

    const dobInput = document.getElementById('dob');
    if (dobInput) {
        const today = new Date();
        const maxDate = new Date(today.getFullYear() - 18, today.getMonth(), today.getDate());
        dobInput.max = maxDate.toISOString().split('T')[0];
    }

    initRegisterTypeToggle();
    applyDefaultDemoRegistrationValues(form);
    initTermsModal();
    initHealthConditions();
    initLiveLocation();
    form.addEventListener('submit', handleRegistration);
});

function initLiveLocation() {
    const donorDetectBtn = document.getElementById('detectLiveLocationBtn');
    const donorStatusText = document.getElementById('liveLocationText');
    const donorStatusBox = document.getElementById('liveLocationStatus');
    const donorAddr = document.getElementById('address');
    const donorCity = document.getElementById('city');
    const donorState = document.getElementById('state');
    const donorPostal = document.getElementById('postalCode');
    const donorLat = document.getElementById('latitude');
    const donorLng = document.getElementById('longitude');

    const triggerDonorDetection = async () => {
        const result = await detectAndDisplayLiveLocation({
            statusTextEl: donorStatusText,
            statusBoxEl: donorStatusBox,
            addrEl: donorAddr,
            cityEl: donorCity,
            stateEl: donorState,
            postalEl: donorPostal,
            latEl: donorLat,
            lngEl: donorLng,
        });
        if (result && result.latitude && result.longitude) {
            latestDetectedLocation = result;
            showLiveMap(result.latitude, result.longitude, result.locationLabel);
        }
    };

    if (donorDetectBtn) {
        donorDetectBtn.addEventListener('click', triggerDonorDetection);
    }

    // Pre-detect live location if permission already granted
    if (navigator.geolocation) {
        setTimeout(triggerDonorDetection, 400);
    }

    // Blood bank live location detection
    const bbDetectBtn = document.getElementById('bbDetectLocationBtn');
    const bbStatusText = document.getElementById('bbLiveLocationText');
    const bbStatusBox = document.getElementById('bbLiveLocationStatus');
    const bbAddr = document.getElementById('bbAddress');
    const bbCity = document.getElementById('bbCity');
    const bbState = document.getElementById('bbState');
    const bbPostal = document.getElementById('bbPostalCode');
    const bbLat = document.getElementById('bbLatitude');
    const bbLng = document.getElementById('bbLongitude');

    if (bbDetectBtn) {
        bbDetectBtn.addEventListener('click', async () => {
            const result = await detectAndDisplayLiveLocation({
                statusTextEl: bbStatusText,
                statusBoxEl: bbStatusBox,
                addrEl: bbAddr,
                cityEl: bbCity,
                stateEl: bbState,
                postalEl: bbPostal,
                latEl: bbLat,
                lngEl: bbLng,
            });
            if (result && result.latitude && result.longitude) {
                latestDetectedLocation = result;
                showLiveMap(result.latitude, result.longitude, result.locationLabel);
            }
        });
    }
}

let registerLeafletMap = null;
let registerDonorMarker = null;
let registerAccuracyCircle = null;

function showLiveMap(lat, lng, label = '') {
    const mapWrap = document.getElementById('liveMapWrap');
    const mapContainer = document.getElementById('registerMapPreview');
    if (!mapContainer || typeof L === 'undefined') return;

    if (mapWrap) mapWrap.style.display = 'block';

    try {
        if (!registerLeafletMap) {
            registerLeafletMap = L.map('registerMapPreview', {
                zoomControl: true,
                attributionControl: false
            }).setView([lat, lng], 14);

            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                maxZoom: 19
            }).addTo(registerLeafletMap);
        } else {
            registerLeafletMap.setView([lat, lng], 14);
        }

        const pulseIcon = L.divIcon({
            className: 'custom-donor-pin',
            html: '<div class="pin-marker"><i class="fas fa-heart"></i><div class="pin-pulse"></div></div>',
            iconSize: [32, 32],
            iconAnchor: [16, 32]
        });

        const popupText = label ? `<strong>📍 Live Location</strong><br>${label}` : '<strong>📍 Live Location Detected</strong>';

        if (registerDonorMarker) {
            registerDonorMarker.setLatLng([lat, lng]).setPopupContent(popupText);
        } else {
            registerDonorMarker = L.marker([lat, lng], { icon: pulseIcon }).addTo(registerLeafletMap).bindPopup(popupText);
        }
        registerDonorMarker.openPopup();

        if (registerAccuracyCircle) {
            registerAccuracyCircle.setLatLng([lat, lng]);
        } else {
            registerAccuracyCircle = L.circle([lat, lng], {
                radius: 120,
                color: '#c81e2b',
                fillColor: '#c81e2b',
                fillOpacity: 0.12,
                weight: 1.5
            }).addTo(registerLeafletMap);
        }

        setTimeout(() => {
            if (registerLeafletMap) registerLeafletMap.invalidateSize();
        }, 250);
    } catch (e) {
        console.warn('Map preview init skipped:', e);
    }
}

function initRegisterTypeToggle() {
    const params = new URLSearchParams(window.location.search);
    const initialType = params.get('type') === 'blood-bank'
        ? REGISTER_TYPES.BLOOD_BANK
        : REGISTER_TYPES.DONOR;

    setRegisterType(initialType);

    document.querySelectorAll('.register-type-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            setRegisterType(btn.dataset.type);
        });
    });
}

function setRegisterType(type) {
    activeType = type;
    const isDonor = type === REGISTER_TYPES.DONOR;

    const donorSection = document.getElementById('donorSection');
    const bloodBankSection = document.getElementById('bloodBankSection');
    const heading = document.getElementById('registerHeading');
    const hint = document.getElementById('registerTypeHint');
    const submitBtn = document.getElementById('registerBtn');

    if (donorSection) donorSection.hidden = !isDonor;
    if (bloodBankSection) bloodBankSection.hidden = isDonor;

    document.querySelectorAll('.register-type-btn').forEach((btn) => {
        const active = btn.dataset.type === type;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    if (heading) heading.textContent = isDonor ? 'Register as Donor' : 'Register Blood Bank';
    if (hint) {
        hint.textContent = isDonor
            ? 'Create a donor account to donate blood and receive requests.'
            : 'Register your facility to manage inventory and connect with donors.';
    }
    if (submitBtn) {
        submitBtn.innerHTML = isDonor
            ? 'Register as Donor'
            : '<i class="fas fa-paper-plane"></i> Submit Blood Bank Registration';
    }

    setFieldsRequired(DONOR_REQUIRED, isDonor);
    setFieldsRequired(BLOOD_BANK_REQUIRED, !isDonor);
}

function setFieldsRequired(fieldIds, required) {
    fieldIds.forEach((id) => {
        const el = document.getElementById(id);
        if (el) {
            if (required) el.setAttribute('required', '');
            else el.removeAttribute('required');
        }
    });
}

function initTermsModal() {
    const termsLink = document.getElementById('termsLink');
    const termsModal = document.getElementById('termsModal');
    const termsModalClose = document.getElementById('termsModalClose');
    const termsModalCloseBtn = document.getElementById('termsModalCloseBtn');

    if (!termsModal) return;

    if (termsLink) {
        termsLink.addEventListener('click', (e) => {
            e.preventDefault();
            termsModal.style.display = 'block';
        });
    }

    const closeModal = () => {
        termsModal.style.display = 'none';
    };

    if (termsModalClose) termsModalClose.addEventListener('click', closeModal);
    if (termsModalCloseBtn) termsModalCloseBtn.addEventListener('click', closeModal);

    window.addEventListener('click', (e) => {
        if (e.target === termsModal) {
            closeModal();
        }
    });
}

function initHealthConditions() {
    const noneCb = document.getElementById('none');
    const otherCbs = document.querySelectorAll('input[name="healthConditions"]:not(#none)');

    if (!noneCb) return;

    noneCb.addEventListener('change', () => {
        if (noneCb.checked) {
            otherCbs.forEach((cb) => { cb.checked = false; });
        }
    });

    otherCbs.forEach((cb) => {
        cb.addEventListener('change', () => {
            if (cb.checked) {
                noneCb.checked = false;
            }
        });
    });
}

async function handleRegistration(event) {
    event.preventDefault();

    if (activeType === REGISTER_TYPES.BLOOD_BANK) {
        await handleBloodBankRegistration(event.target);
    } else {
        await handleDonorRegistration(event.target);
    }
}

async function handleBloodBankRegistration(form) {
    const submitBtn = form.querySelector('button[type="submit"]');

    const password = form.bbPassword.value;
    const confirm = form.bbConfirmPassword.value;

    if (password !== confirm) {
        showError('Passwords do not match');
        return;
    }

    if (password.length < 8) {
        showError('Password must be at least 8 characters');
        return;
    }

    if (!validateEmail(form.bbEmail.value.trim())) {
        showError('Please enter a valid email address');
        return;
    }

    if (!validatePhone(form.bbPhone.value.trim())) {
        showError('Please enter a valid phone number');
        return;
    }

    if (!form.terms.checked) {
        showError('Please accept the terms and conditions');
        return;
    }

    const payload = {
        facility_name: form.bbFacilityName.value.trim(),
        license_number: form.bbLicenseNumber.value.trim() || null,
        contact_person: form.bbContactPerson.value.trim(),
        email: form.bbEmail.value.trim(),
        phone: form.bbPhone.value.trim(),
        password,
        address: form.bbAddress.value.trim(),
        city: form.bbCity.value.trim(),
        state: form.bbState.value.trim(),
        postal_code: form.bbPostalCode.value.trim() || null,
        operating_hours: form.bbOperatingHours.value.trim() || null,
        description: form.bbDescription.value.trim() || null,
    };

    try {
        const coords = await getBrowserLocation().catch(() => null);
        if (coords) {
            payload.latitude = coords.latitude;
            payload.longitude = coords.longitude;
        }
    } catch (_) {}

    try {
        setLoading(submitBtn, true);
        await bloodBankApi.register(payload);

        const successModal = document.getElementById('registrationSuccessModal');
        if (successModal) {
            successModal.style.display = 'flex';
            successModal.classList.add('show');
            form.reset();
            window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
            showMessage('Registration submitted! Signing you in…', 'success');
            await login({ email: payload.email, password: payload.password });
            setTimeout(() => {
                window.location.href = '/bloodBankDashboard.html';
            }, 800);
        }
    } catch (error) {
        console.error('Blood bank registration error:', error);
        showError(error.message || 'Registration failed. Please try again.');
    } finally {
        setLoading(submitBtn, false);
    }
}

function applyDefaultDemoRegistrationValues(form) {
    if (!form) return;
    const defaults = {
        fullName: 'Krupa Demo Donor',
        email: 'demo@codered.in',
        phoneNumber: '9876543210',
        password: 'DemoPassword123!',
        confirmPassword: 'DemoPassword123!',
        bloodType: 'O+',
        address: '100 MG Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560001',
        dob: '1998-06-15',
        gender: 'Female'
    };

    Object.entries(defaults).forEach(([id, val]) => {
        const el = document.getElementById(id);
        if (el && !el.value) {
            el.value = val;
        }
    });

    const noDefaults = ['surgery', 'tooth', 'tattoo', 'antibiotics', 'malaria', 'jaundice'];
    noDefaults.forEach((name) => {
        const checked = form.querySelector(`input[name="${name}"]:checked`);
        if (!checked) {
            const noRadio = form.querySelector(`input[name="${name}"][value="no"]`);
            if (noRadio) noRadio.checked = true;
        }
    });

    const yesDefaults = ['interval', 'weightCheck', 'ageMin', 'ageMax', 'time'];
    yesDefaults.forEach((name) => {
        const checked = form.querySelector(`input[name="${name}"]:checked`);
        if (!checked) {
            const yesRadio = form.querySelector(`input[name="${name}"][value="yes"]`);
            if (yesRadio) yesRadio.checked = true;
        }
    });

    const anyHealth = form.querySelector('input[name="healthConditions"]:checked');
    if (!anyHealth) {
        const noneBox = form.querySelector('input[name="healthConditions"][value="none"]');
        if (noneBox) noneBox.checked = true;
    }

    const agreeTerms = document.getElementById('agreeTerms');
    if (agreeTerms && !agreeTerms.checked) {
        agreeTerms.checked = true;
    }
}

async function handleDonorRegistration(form) {
    const submitBtn = form.querySelector('button[type="submit"]');

    try {
        document.querySelectorAll('.error-message').forEach((el) => {
            el.style.display = 'none';
        });

        const formData = {
            full_name: form.fullName.value.trim(),
            email: form.email.value.trim(),
            phone_number: form.phoneNumber.value.trim(),
            password: form.password.value,
            confirm_password: form.confirmPassword.value,
            blood_type: form.bloodType.value,
            address: form.address.value.trim(),
            city: form.city.value.trim(),
            state: form.state.value.trim(),
            postal_code: form.postalCode.value.trim(),
            date_of_birth: form.dob.value,
            gender: form.gender.value,
            health_conditions: [],
        };

        if (!formData.blood_type) {
            showError('Please select your blood type');
            return;
        }

        if (formData.password !== formData.confirm_password) {
            showError('Passwords do not match');
            return;
        }

        if (formData.password.length < 8) {
            showError('Password must be at least 8 characters long');
            return;
        }

        if (!validateEmail(formData.email)) {
            showError('Please enter a valid email address');
            return;
        }

        if (!validatePhone(formData.phone_number)) {
            showError('Please enter a valid phone number (10-15 digits)');
            return;
        }

        if (!form.terms.checked) {
            showError('Please accept the Terms and Conditions');
            return;
        }

        const dobErrorEl = document.getElementById('dobError');
        const dobStr = formData.date_of_birth;
        if (!dobStr) {
            showError('Please provide your date of birth');
            return;
        }
        const today = new Date();
        const dobDate = new Date(dobStr);
        let age = today.getFullYear() - dobDate.getFullYear();
        const m = today.getMonth() - dobDate.getMonth();
        if (m < 0 || (m === 0 && today.getDate() < dobDate.getDate())) {
            age--;
        }
        const ageValid = age >= 18 && age <= 65;
        if (dobErrorEl) dobErrorEl.style.display = ageValid ? 'none' : 'block';
        if (!ageValid) {
            showError('You must be between 18 and 65 years old to register.');
            return;
        }
        formData.age = age;

        const disqualifications = [];
        const getVal = (name) => (form.querySelector(`input[name="${name}"]:checked`) || {}).value;

        const q1Flags = ['surgery', 'tooth', 'tattoo', 'antibiotics', 'malaria', 'jaundice'];
        q1Flags.forEach((flag) => {
            if (getVal(flag) === 'yes') disqualifications.push(flag);
        });

        if (getVal('interval') !== 'yes') disqualifications.push('interval');
        if (getVal('weightCheck') !== 'yes') disqualifications.push('weight');
        if (getVal('ageMin') !== 'yes') disqualifications.push('ageMin');
        if (getVal('ageMax') !== 'yes') disqualifications.push('ageMax');
        if (getVal('time') !== 'yes') disqualifications.push('time');

        if (disqualifications.length > 0) {
            showError('Registration denied based on eligibility answers. Please review the eligibility questions.');
            return;
        }

        const selectedConditions = Array.from(
            form.querySelectorAll('input[name="healthConditions"]:checked')
        ).map((el) => el.value);
        const otherTextRaw = (form.otherConditions?.value || '').trim();
        const otherList = otherTextRaw
            ? otherTextRaw.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean)
            : [];

        const hasNone = selectedConditions.includes('none');
        const cleanedSelected = hasNone && selectedConditions.length > 1
            ? selectedConditions.filter((v) => v !== 'none')
            : selectedConditions;

        formData.health_conditions = [...cleanedSelected, ...otherList];

        let coords = null;
        if (form.latitude?.value && form.longitude?.value) {
            coords = {
                latitude: parseFloat(form.latitude.value),
                longitude: parseFloat(form.longitude.value),
            };
        } else {
            try {
                coords = await getBrowserLocation();
            } catch (_) {}
        }

        setLoading(submitBtn, true);

        const { confirm_password, ...registrationData } = formData;
        if (coords) {
            registrationData.latitude = coords.latitude;
            registrationData.longitude = coords.longitude;
            if (coords.accuracy) registrationData.location_accuracy_m = coords.accuracy;
        }

        const regResult = await register(registrationData);

        // Display success confirmation only after registration details are saved
        const successModal = document.getElementById('registrationSuccessModal');
        if (successModal) {
            const loginBtn = document.getElementById('successLoginBtn');
            if (loginBtn && regResult && regResult.demo_mode) {
                loginBtn.href = 'dashboard.html';
                loginBtn.innerHTML = '<i class="fas fa-gauge"></i> Open Donor Dashboard';
                setTimeout(() => {
                    window.location.href = 'dashboard.html';
                }, 1200);
            }
            const locPill = document.getElementById('successLocationPill');
            const locDetails = document.getElementById('successLocationDetails');
            if (locPill && locDetails) {
                const cityState = [formData.city, formData.state].filter(Boolean).join(', ');
                if (latestDetectedLocation && latestDetectedLocation.locationLabel) {
                    locDetails.textContent = `Live Location: ${latestDetectedLocation.locationLabel}`;
                    locPill.style.display = 'inline-flex';
                } else if (cityState) {
                    locDetails.textContent = `Registered Location: ${cityState}`;
                    locPill.style.display = 'inline-flex';
                }
            }
            successModal.style.display = 'flex';
            successModal.classList.add('show');
            form.reset();
            window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
            showMessage('You have successfully registered with CodeRed!', 'success');
            setTimeout(() => {
                window.location.href = 'donate.html';
            }, 2500);
        }
    } catch (error) {
        console.error('Registration error:', error);
        showError(error.message || 'Registration failed. Please try again.');
    } finally {
        setLoading(submitBtn, false);
    }
}

function applyDefaultDemoRegistrationValues(form) {
    if (!form) return;
    const defaults = {
        fullName: 'Krupa Demo Donor',
        email: 'demo@codered.in',
        phoneNumber: '9876543210',
        password: 'DemoPassword123!',
        confirmPassword: 'DemoPassword123!',
        bloodType: 'O+',
        address: '100 MG Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560001',
        dob: '1998-06-15',
        gender: 'Female'
    };

    Object.entries(defaults).forEach(([id, val]) => {
        const el = document.getElementById(id);
        if (el && !el.value) {
            el.value = val;
        }
    });

    const noDefaults = ['surgery', 'tooth', 'tattoo', 'antibiotics', 'malaria', 'jaundice'];
    noDefaults.forEach((name) => {
        const checked = form.querySelector(`input[name="${name}"]:checked`);
        if (!checked) {
            const noRadio = form.querySelector(`input[name="${name}"][value="no"]`);
            if (noRadio) noRadio.checked = true;
        }
    });

    const yesDefaults = ['interval', 'weightCheck', 'ageMin', 'ageMax', 'time'];
    yesDefaults.forEach((name) => {
        const checked = form.querySelector(`input[name="${name}"]:checked`);
        if (!checked) {
            const yesRadio = form.querySelector(`input[name="${name}"][value="yes"]`);
            if (yesRadio) yesRadio.checked = true;
        }
    });

    const anyHealth = form.querySelector('input[name="healthConditions"]:checked');
    if (!anyHealth) {
        const noneBox = form.querySelector('input[name="healthConditions"][value="none"]');
        if (noneBox) noneBox.checked = true;
    }

    const agreeTerms = document.getElementById('agreeTerms');
    if (agreeTerms && !agreeTerms.checked) {
        agreeTerms.checked = true;
    }
}
