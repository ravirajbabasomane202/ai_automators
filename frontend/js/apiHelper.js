/**
 * Enhanced API Helper
 * Fetch wrapper + toast notifications + error logging
 */

// Guard against duplicate loading
if (typeof window.API_BASE === 'undefined') {
    window.API_BASE = 'http://localhost:5000/api';
}

async function api(url, method = 'GET', data) {
  const fullUrl = url.startsWith('http') ? url : `${window.API_BASE}${url}`;
  console.log(`📞 API Call: ${method} ${fullUrl}`);
  
  try {
    const options = {
      method,
      headers: { 'Content-Type': 'application/json' }
    };
    
    if (data) {
      options.body = JSON.stringify(data);
      console.log('  📦 Request body:', data);
    }
    
    console.log('🔄 Fetching...');
    const res = await fetch(fullUrl, options);
    console.log('✓ Fetch completed, status:', res.status, res.statusText);
    
    const text = await res.text();
    console.log('✓ Response text received, length:', text.length);
    
    let json;
    try {
      json = JSON.parse(text);
      console.log('✓ JSON parsed, keys:', Object.keys(json || {}));
    } catch (e) {
      console.error('❌ API returned non-JSON:', text);
      throw new Error('Invalid API response');
    }
    
    if (!res.ok) {
      console.error(`❌ API Error ${res.status}:`, json);
      // Log error to backend
      window.logError(`API ${res.status}`, `${method} ${url}`, { response: json });
      return null;
    }
    
    console.log('✅ API call successful');
    return json;
  } catch (error) {
    console.error('💥 API request failed:', error);
    console.error('Error message:', error.message);
    console.error('Stack:', error.stack);
    // Log error to backend
    window.logError('API Request Failed', error.message, { url, method });
    return null;
  }
}

// Error logging to backend
window.logError = async function(title, message, metadata = {}) {
  try {
    const logEntry = {
      type: 'error',
      severity: 'error',
      message: `${title}: ${message}`,
      source: 'frontend',
      timestamp: new Date().toISOString(),
      metadata: {
        ...metadata,
        userAgent: navigator.userAgent,
        timestamp: Date.now()
      }
    };
    
    // Send to backend without awaiting (fire and forget)
    fetch(`${API_BASE}/logs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(logEntry)
    }).catch(err => console.warn('Failed to log error:', err));
  } catch (err) {
    console.warn('Error logging failed:', err);
  }
};

// Execution logging to backend
window.logExecution = async function(action, details = {}) {
  try {
    const logEntry = {
      type: 'execution',
      message: action,
      source: 'frontend',
      timestamp: new Date().toISOString(),
      metadata: {
        ...details,
        timestamp: Date.now()
      }
    };
    
    // Send to backend without awaiting (fire and forget)
    fetch(`${API_BASE}/logs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(logEntry)
    }).catch(err => console.warn('Failed to log execution:', err));
  } catch (err) {
    console.warn('Execution logging failed:', err);
  }
};

// Preferences cache helpers
window.getUserPreferences = async function(force = false) {
  if (!force && window.userPreferences) {
    return window.userPreferences;
  }
  const prefs = await api('/preferences');
  if (prefs) {
    window.userPreferences = prefs;
    return prefs;
  }
  return window.userPreferences || {};
};

window.isAutoConfirmEnabled = async function() {
  const prefs = await window.getUserPreferences();
  return !!prefs?.auto_confirm;
};

function toast(msg, ok = true) {
  const t = document.getElementById('toast');
  if (!t) return;
  
  t.textContent = msg;
  t.className = `toast ${ok ? 'ok' : 'err'}`;
  t.classList.remove('hidden');
  
  setTimeout(() => t.classList.add('hidden'), 2500);
}
