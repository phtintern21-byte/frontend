import { showError, showMessage, setLoading, validateEmail, validatePhone, getBrowserLocation } from './utils.js';
import { register, login, isAuthenticated, authService } from './auth.js';
import { bloodBankApi } from './api.js';
import { getDashboardPath } from './roles.js';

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
    form.addEventListener('submit', handleRegistration);
});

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
        showMessage('Registration submitted! Signing you in…', 'success');

        await login({ email: payload.email, password: payload.password });
        setTimeout(() => {
            window.location.href = '/bloodBankDashboard.html';
        }, 800);
    } catch (error) {
        console.error('Blood bank registration error:', error);
        showError(error.message || 'Registration failed. Please try again.');
    } finally {
        setLoading(submitBtn, false);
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
        try {
            coords = await getBrowserLocation();
        } catch (_) {}

        setLoading(submitBtn, true);

        const { confirm_password, ...registrationData } = formData;
        if (coords) {
            registrationData.latitude = coords.latitude;
            registrationData.longitude = coords.longitude;
            registrationData.location_accuracy_m = coords.accuracy;
        }

        await register(registrationData);

        showMessage('Registration successful! Please login to continue.', 'success');

        setTimeout(() => {
            window.location.href = '/login.html';
        }, 2000);
    } catch (error) {
        console.error('Registration error:', error);
        showError(error.message || 'Registration failed. Please try again.');
    } finally {
        setLoading(submitBtn, false);
    }
}
