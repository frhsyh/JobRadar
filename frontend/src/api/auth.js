const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error(data.message || 'Something went wrong. Please try again.');
  }
  return data;
}

export function login({ email, password }) {
  return request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export function checkEmail(email) {
  return request('/auth/check-email', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export function register(formData) {
  return request('/auth/register', {
    method: 'POST',
    body: JSON.stringify(formData),
  });
}



export function getMe(token) {
  return request('/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function getAllSkills(token) {
  return request('/skills', {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function getMySkills(token) {
  return request('/skills/my', {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function saveMySkills(skillIds, token) {
  return request('/skills/my', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ skillIds }),
  });
}

export function updateProfile(preferences, token) {
  return request('/auth/profile', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(preferences),
  });
}

export function saveAuth({ token, user }) {
  localStorage.setItem('jr_token', token);
  localStorage.setItem('jr_user', JSON.stringify(user));
}

export function getToken() {
  return localStorage.getItem('jr_token');
}

export function getStoredUser() {
  const raw = localStorage.getItem('jr_user');
  return raw ? JSON.parse(raw) : null;
}

export function getJobs(params = {}) {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== '' && v != null)
  ).toString();
  return request(`/jobs${query ? `?${query}` : ''}`);
}

export function getJobSources() {
  return request('/jobs/sources');
}

export function getJobById(id) {
  return request(`/jobs/${id}`);
}


export function getRBESAnalysis(jobId, token) {
  return request(`/matching/rbes/${jobId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function getRecommendations(token, params = {}) {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== '' && v != null)
  ).toString();
  return request(`/matching/recommended${query ? `?${query}` : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function getSavedJobs(token) {
  return request('/saved', { headers: { Authorization: `Bearer ${token}` } });
}

export function saveJob(jobId, token) {
  return request(`/saved/${jobId}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function unsaveJob(jobId, token) {
  return request(`/saved/${jobId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function checkSaved(jobId, token) {
  return request(`/saved/${jobId}/check`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function setApplied(jobId, applied, token) {
  return request(`/saved/${jobId}/applied`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ applied }),
  });
}

export function getComparison(ids, token) {
  return request(`/matching/compare?ids=${ids.join(',')}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function updateAccount(fields, token) {
  return request('/auth/account', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(fields),
  });
}

export function logout() {
  localStorage.removeItem('jr_token');
  localStorage.removeItem('jr_user');
}
