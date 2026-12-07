// API service for making requests to the backend

const API_BASE_URL = window.location.origin;
// Export the API_BASE_URL so it can be imported by other modules
export { API_BASE_URL };

async function request(endpoint, method = 'GET', data = null) {
    const token = localStorage.getItem('token') || sessionStorage.getItem('token');
    const headers = {
        'Content-Type': 'application/json',
    };
    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }
    const options = {
        method,
        headers,
        credentials: 'include',  // This ensures cookies are sent with the request
    };

    if (data) {
        options.body = JSON.stringify(data);
    }

    try {
        const url = `${API_BASE_URL}/api${endpoint}`;
        console.log('[API] Request', { method, url, body: data });
        const response = await fetch(url, options);
        const contentType = response.headers.get('content-type') || '';
        const responseData = contentType.includes('application/json')
            ? await response.json().catch(() => ({}))
            : null;

        if (!response.ok) {
            // Automatically handle unauthenticated / expired sessions on protected pages
            if (response.status === 401 && !endpoint.includes('/login')) {
                const detail = String(responseData?.detail || '');
                const code = String(responseData?.code || '');
                const isExpired = code === 'SESSION_EXPIRED' || detail.toLowerCase().includes('expired');
                try {
                    sessionStorage.removeItem('currentUser');
                    localStorage.removeItem('currentUser');
                    sessionStorage.removeItem('token');
                    localStorage.removeItem('token');
                } catch (_) {}
                const currentPage = window.location.pathname.split('/').pop().toLowerCase() || 'index.html';
                const protectedPages = [
                    'dashboard.html', 'admindashboard.html', 'managerdashboard.html',
                    'bloodbankdashboard.html', 'donormanagement.html', 'security.html',
                    'bloodbank.html', 'requests.html'
                ];
                if (protectedPages.includes(currentPage)) {
                    let redir = `login.html?redirect=${encodeURIComponent(currentPage)}`;
                    if (isExpired) redir += '&expired=1';
                    window.location.replace(redir);
                    return null;
                }
            }
            throw new Error(responseData?.detail || 'Something went wrong');
        }

        if (responseData === null) {
            throw new Error('Server returned a non-JSON response. Restart the backend and try again.');
        }
        
        console.log('[API] Response OK', { method, url, status: response.status, data: responseData });
        return responseData;
    } catch (error) {
        console.error('API request failed:', error);
        throw error;
    }
}

// Auth API
export const authApi = {
    async register(userData) {
        return request('/register', 'POST', userData);
    },
    
    async login(credentials) {
        return request('/login', 'POST', credentials);
    },
    
    async logout() {
        return request('/logout', 'POST');
    },
    
    async getCurrentUser() {
        return request('/me');
    }
};

// Users API (admin-managed)
export const usersApi = {
    async getAll(role = null) {
        const query = role ? `?role=${encodeURIComponent(role)}` : '';
        return request(`/admin/users${query}`);
    },

    async getById(id) {
        return request(`/admin/users/${id}`);
    },

    async update(id, userData) {
        return request(`/admin/users/${id}`, 'PUT', userData);
    },

    async updateRole(id, role) {
        return request(`/admin/users/${id}/role`, 'PUT', { role });
    },

    async delete(id) {
        return request(`/admin/users/${id}`, 'DELETE');
    }
};

// Blood Requests API
export const bloodRequestsApi = {
    async getAll() {
        return request('/blood-requests');
    },
    
    async create(requestData) {
        return request('/blood-requests', 'POST', requestData);
    },
    
    async update(id, requestData) {
        return request(`/blood-requests/${id}`, 'PUT', requestData);
    },
    
    async delete(id) {
        return request(`/blood-requests/${id}`, 'DELETE');
    }
};

// Admin API
export const adminApi = {
    async getUsers(role = null) {
        const query = role ? `?role=${encodeURIComponent(role)}` : '';
        return request(`/admin/users${query}`);
    },
    async getDonors() {
        return request('/admin/donors');
    },

    async getUserById(userId) {
        return request(`/admin/users/${userId}`);
    },

    async updateUser(userId, data) {
        return request(`/admin/users/${userId}`, 'PUT', data);
    },

    async updateUserRole(userId, role) {
        return request(`/admin/users/${userId}/role`, 'PUT', { role });
    },

    async deleteUser(userId) {
        return request(`/admin/users/${userId}`, 'DELETE');
    },
    
    async getBloodUnits() {
        return request('/admin/blood-units');
    },
    
    async getRequests() {
        return request('/admin/requests');
    },
    
    async getStats() {
        return request('/admin/stats');
    },
    
    async getLoginActivity() {
        return request('/admin/login-activity');
    },

    async getInventory() {
        return request('/inventory');
    },

    async getBloodBanks() {
        return request('/admin/blood-banks');
    },

    async updateBloodBankStatus(bankId, status) {
        return request(`/admin/blood-banks/${bankId}/status`, 'PUT', { status });
    },
    
    // Security endpoints
    async getSecurityStats() {
        return request('/admin/security-stats');
    },
    
    async getRecentSecurityEvents(limit = 10) {
        return request(`/admin/recent-security-events?limit=${limit}`);
    }
};

// Blood Bank Portal API
export const bloodBankApi = {
    async register(data) {
        return request('/blood-banks/register', 'POST', data);
    },

    async listPublic() {
        return request('/blood-banks');
    },

    async getProfile() {
        return request('/blood-banks/me');
    },

    async updateProfile(data) {
        return request('/blood-banks/me', 'PUT', data);
    },

    async getMyInventory() {
        return request('/blood-banks/me/inventory');
    },

    async upsertInventory(data) {
        return request('/blood-banks/me/inventory', 'POST', data);
    },

    async getDashboard() {
        return request('/blood-banks/me/dashboard');
    },

    async getDrives() {
        return request('/blood-banks/me/drives');
    },

    async collaborateOnDrive(driveId, data) {
        return request(`/blood-banks/me/drives/${driveId}/collaborate`, 'POST', data);
    },

    async updateCollaboration(collabId, data) {
        return request(`/blood-banks/me/collaborations/${collabId}`, 'PUT', data);
    },

    async deleteCollaboration(collabId) {
        return request(`/blood-banks/me/collaborations/${collabId}`, 'DELETE');
    },
};

// Public Donor Search API (authenticated users)
export const donorSearchApi = {
    async search({ blood_type = '', city = '', hospital = '', lat = '', lng = '', radius_km = '' } = {}) {
        const params = new URLSearchParams();
        if (blood_type) params.set('blood_type', blood_type);
        if (city) params.set('city', city);
        if (hospital) params.set('hospital', hospital);
        if (lat !== '' && lng !== '') {
            params.set('lat', lat);
            params.set('lng', lng);
        }
        if (radius_km) params.set('radius_km', radius_km);
        const qs = params.toString();
        const path = `/donors/search${qs ? `?${qs}` : ''}`;
        return request(path);
    },
    
    async requestDonorInfo(donorId) {
        return request(`/donors/${donorId}/request-info`, 'POST');
    }
};

// Donations API
export const donationsApi = {
    async getMy(status = null) {
        const query = status ? `?status=${encodeURIComponent(status)}` : '';
        return request(`/donations/my${query}`);
    },

    async getSummary() {
        return request('/donations/summary');
    },

    async getEligibility() {
        return request('/me/eligibility');
    },

    async getUpcoming() {
        return request('/upcoming-donations');
    },

    async create(data) {
        return request('/donations', 'POST', data);
    },

    async update(id, data) {
        return request(`/donations/${id}`, 'PUT', data);
    },

    async remove(id) {
        return request(`/donations/${id}`, 'DELETE');
    },

    async getCertificate(id) {
        return request(`/donations/${id}/certificate`);
    },
};

// Admin donations API
export const adminDonationsApi = {
    async getAll({ status = null, userId = null } = {}) {
        const params = new URLSearchParams();
        if (status) params.set('status', status);
        if (userId != null) params.set('user_id', String(userId));
        const qs = params.toString();
        return request(`/admin/donations${qs ? `?${qs}` : ''}`);
    },

    async create(data) {
        return request('/admin/donations', 'POST', data);
    },

    async verify(id) {
        return request(`/admin/donations/${id}/verify`, 'PUT');
    },

    async getForDonor(donorId) {
        return request(`/admin/donors/${donorId}/donations`);
    },
};

// Drives API
export const drivesApi = {
    async getAll() {
        return request('/drives');
    },
    async create(driveData) {
        return request('/drives', 'POST', driveData);
    },
    async update(id, data) {
        return request(`/drives/${id}`, 'PUT', data);
    }
};

// Geolocation/Proximity API
export const geoApi = {
    async updateLocation({ latitude, longitude, accuracy_m, active = true } = {}) {
        if (active === false) {
            return request('/me/location', 'PATCH', { active: false });
        }
        const body = { latitude, longitude, active: true };
        if (typeof accuracy_m === 'number') body.accuracy_m = accuracy_m;
        return request('/me/location', 'PATCH', body);
    },

    async nearbyUsers({ lat, lon, radius_km, blood_type, gender, active_only } = {}) {
        const body = { lat, lon };
        if (typeof radius_km === 'number') body.radius_km = radius_km;
        if (typeof blood_type === 'string' && blood_type) body.blood_type = blood_type;
        if (typeof gender === 'string' && gender) body.gender = gender;
        if (typeof active_only === 'boolean') body.active_only = active_only;
        return request('/nearby-users', 'POST', body);
    }
};
