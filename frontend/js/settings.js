/**
 * Settings Management
 * Load and save user preferences with client-side and server-side persistence
 */

const SETTINGS_CACHE_KEY = 'val_user_preferences';

window.loadSettings = async function loadSettings() {
  try {
    // Try backend first
    const prefs = await api('/preferences');
    if (prefs && Object.keys(prefs).length > 0) {
      // Cache locally
      localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(prefs));
      applySettings(prefs);
      return;
    }
  } catch (err) {
    console.error('Failed to load settings from server:', err);
  }
  
  // Fall back to cache
  const cached = localStorage.getItem(SETTINGS_CACHE_KEY);
  if (cached) {
    try {
      const prefs = JSON.parse(cached);
      applySettings(prefs);
      return;
    } catch (e) {
      console.error('Failed to parse cached settings:', e);
    }
  }
  
  // No settings found, use defaults
  const defaults = {
    theme: 'dark',
    auto_confirm: false,
    default_project_location: './projects',
    auto_git: false,
    voice_enabled: false,
    wake_word: 'Hey Raj',
    speech_rate: 1
  };
  applySettings(defaults);
};

function applySettings(prefs) {
  // Update UI
  document.getElementById('setting-theme').value = prefs.theme || 'dark';
  document.getElementById('setting-auto-confirm').checked = prefs.auto_confirm || false;
  document.getElementById('setting-project-path').value = prefs.default_project_location || './projects';
  document.getElementById('setting-auto-git').checked = prefs.auto_git || false;
  document.getElementById('setting-voice').checked = prefs.voice_enabled || false;
  document.getElementById('setting-wake-word').value = prefs.wake_word || 'Hey Raj';
  document.getElementById('setting-speech').value = prefs.speech_rate || 1;
  
  // Store globally
  window.userPreferences = prefs;
  
  // Apply behavioral effects
  applyTheme(prefs.theme);
  applyVoiceSettings(prefs);
  applyAutoConfirm(prefs.auto_confirm);
}

function applyTheme(theme) {
  const html = document.documentElement;
  html.classList.remove('light-theme', 'dark-theme');
  html.classList.add(theme === 'light' ? 'light-theme' : 'dark-theme');
  localStorage.setItem('val_theme', theme);
}

function applyVoiceSettings(prefs) {
  // Store voice settings globally for other modules to use
  window.voiceSettings = {
    enabled: prefs.voice_enabled || false,
    wakeWord: prefs.wake_word || 'Hey Raj',
    speechRate: prefs.speech_rate || 1
  };
}

function applyAutoConfirm(enabled) {
  window.autoConfirmEnabled = enabled;
}

window.saveSettings = async function saveSettings() {
  const settings = {
    theme: document.getElementById('setting-theme').value,
    auto_confirm: document.getElementById('setting-auto-confirm').checked,
    default_project_location: document.getElementById('setting-project-path').value,
    auto_git: document.getElementById('setting-auto-git').checked,
    voice_enabled: document.getElementById('setting-voice').checked,
    wake_word: document.getElementById('setting-wake-word').value,
    speech_rate: Number(document.getElementById('setting-speech').value)
  };

  try {
    const result = await api('/preferences', 'PUT', settings);
    
    if (result) {
      // Cache locally
      localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(settings));
      
      // Apply changes immediately
      applySettings(settings);
      
      toast('Settings saved successfully');
    } else {
      toast('Failed to save settings', false);
    }
  } catch (err) {
    console.error('Error saving settings:', err);
    toast('Error saving settings', false);
  }
};

window.resetSettings = async function resetSettings() {
  confirmAction('reset_settings', async () => {
    const result = await api('/preferences/reset', 'POST');
    if (result) {
      toast('Settings reset to defaults');
      window.loadSettings();
    } else {
      toast('Failed to reset settings', false);
    }
  });
};
// Initialize settings listeners and handlers
document.addEventListener('DOMContentLoaded', function() {
  const settingsLink = document.querySelector('[data-view="settings"]');
  if (settingsLink) {
    settingsLink.addEventListener('click', window.loadSettings);
  }
  
  // Wire theme selector for real-time preview
  const themeSelect = document.getElementById('setting-theme');
  if (themeSelect) {
    themeSelect.addEventListener('change', (e) => {
      applyTheme(e.target.value);
    });
  }
  
  // Wire voice toggle for real-time preview
  const voiceToggle = document.getElementById('setting-voice');
  if (voiceToggle) {
    voiceToggle.addEventListener('change', (e) => {
      window.voiceSettings = window.voiceSettings || {};
      window.voiceSettings.enabled = e.target.checked;
    });
  }
  
  // Wire wake word input
  const wakeWordInput = document.getElementById('setting-wake-word');
  if (wakeWordInput) {
    wakeWordInput.addEventListener('change', (e) => {
      window.voiceSettings = window.voiceSettings || {};
      window.voiceSettings.wakeWord = e.target.value;
    });
  }
  
  // Wire speech rate
  const speechRate = document.getElementById('setting-speech');
  if (speechRate) {
    speechRate.addEventListener('change', (e) => {
      window.voiceSettings = window.voiceSettings || {};
      window.voiceSettings.speechRate = Number(e.target.value);
    });
  }
});