/** Canonical user roles (must match backend/roles.py). */
export const ROLES = {
    DONOR: 'donor',
    ADMIN: 'admin',
    MANAGER: 'manager',
    BLOOD_BANK: 'blood_bank',
};

/**
 * Resolve role from API user object (supports legacy boolean flags).
 */
export function getUserRole(user) {
    if (!user) return null;
    if (user.role && Object.values(ROLES).includes(user.role)) {
        return user.role;
    }
    if (user.is_admin) return ROLES.ADMIN;
    if (user.is_manager) return ROLES.MANAGER;
    if (user.is_blood_bank) return ROLES.BLOOD_BANK;
    return ROLES.DONOR;
}

export function hasRole(user, role) {
    return getUserRole(user) === role;
}

export function isBloodBank(user) {
    return hasRole(user, ROLES.BLOOD_BANK);
}

export function isAdmin(user) {
    return hasRole(user, ROLES.ADMIN);
}

export function isManager(user) {
    return hasRole(user, ROLES.MANAGER);
}

export function isDonor(user) {
    return hasRole(user, ROLES.DONOR);
}

/** Dashboard path for the signed-in user. */
export function getDashboardPath(user) {
    const role = getUserRole(user);
    switch (role) {
        case ROLES.ADMIN:
            return '/adminDashboard.html';
        case ROLES.BLOOD_BANK:
            return '/bloodBankDashboard.html';
        case ROLES.MANAGER:
            return '/managerDashboard.html';
        default:
            return '/dashboard.html';
    }
}
