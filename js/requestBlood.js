import { bloodRequestsApi, authApi } from './api.js';

function $(sel) { return document.querySelector(sel); }

function setFlash(msg, type = 'info') {
  const el = $('#flash');
  if (!el) return;
  el.textContent = msg;
  el.className = `notice ${type}`;
  el.style.display = 'block';
}

function todayISO() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

async function ensureAuthenticated() {
  try {
    await authApi.getCurrentUser();
    return true;
  } catch {
    // redirect to login if unauthenticated
    window.location.href = 'login.html';
    return false;
  }
}

async function onSubmit(e) {
  e.preventDefault();
  const btn = $('#submitBtn');
  btn.disabled = true;
  setFlash('Submitting request...', 'info');

  // Collect all required fields per schema
  const patient_name = $('#patient_name')?.value?.trim();
  const hospital_name = $('#hospital_name')?.value?.trim();
  const hospital_address = $('#hospital_address')?.value?.trim();
  const contact_person = $('#contact_person')?.value?.trim();
  const contact_number = $('#contact_number')?.value?.trim();
  const blood_type = $('#blood_type')?.value;
  const units_required = parseInt($('#units_required')?.value, 10);
  const urgency = $('#urgency')?.value || 'normal';
  const requested_date = $('#requested_date')?.value;
  const notes = $('#notes')?.value?.trim() || undefined;

  const required = { patient_name, hospital_name, hospital_address, contact_person, contact_number, blood_type, units_required, requested_date };
  const missing = Object.entries(required).filter(([_, v]) => v === undefined || v === null || v === '' || (typeof v === 'number' && Number.isNaN(v))).map(([k]) => k);
  if (missing.length) {
    setFlash(`Missing required fields: ${missing.join(', ')}`, 'error');
    btn.disabled = false;
    return;
  }

  try {
    const payload = { patient_name, blood_type, units_required, hospital_name, hospital_address, contact_person, contact_number, urgency, requested_date, notes };
    await bloodRequestsApi.create(payload);
    setFlash('Request created! You can track your request on your dashboard.', 'success');
    e.target.reset();
  } catch (err) {
    setFlash(err?.message || 'Failed to create request', 'error');
  } finally {
    btn.disabled = false;
  }
}

window.addEventListener('DOMContentLoaded', async () => {
  // Set min date to today
  const dateEl = document.getElementById('requested_date');
  if (dateEl) {
    dateEl.min = todayISO();
  }

  const ok = await ensureAuthenticated();
  if (!ok) return;

  const form = document.getElementById('bloodRequestForm');
  form?.addEventListener('submit', onSubmit);
});
