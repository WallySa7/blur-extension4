// Popup script for Media Blur Pro Extension

document.addEventListener("DOMContentLoaded", async () => {
  // Elements
  const enableToggle = document.getElementById("enableToggle");
  const skipLogosToggle = document.getElementById("skipLogosToggle");
  const intensitySlider = document.getElementById("intensitySlider");
  const intensityValue = document.getElementById("intensityValue");
  const addCurrentDomainBtn = document.getElementById("addCurrentDomain");
  const currentDomainDiv = document.getElementById("currentDomain");
  const whitelistSection = document.getElementById("whitelistSection");
  const statusElement = document.getElementById("status");

  let currentDomain = "";
  let settings = {};

  // Load initial settings
  async function loadSettings() {
    return new Promise((resolve) => {
      chrome.storage.local.get(
        {
          blurIntensity: 20,
          enabled: true,
          skipLogos: false,
          whitelistedDomains: [],
        },
        (result) => {
          settings = result;

          // Update UI
          enableToggle.checked = settings.enabled;
          skipLogosToggle.checked = settings.skipLogos;
          intensitySlider.value = settings.blurIntensity;
          intensityValue.textContent = `${settings.blurIntensity}px`;

          updateStatus();
          displayWhitelistedDomains();

          resolve();
        }
      );
    });
  }

  // Get current domain
  async function getCurrentDomain() {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ action: "getCurrentDomain" }, (response) => {
        if (response && response.domain) {
          currentDomain = response.domain;
          currentDomainDiv.textContent = `Current: ${currentDomain}`;

          // Check if current domain is whitelisted
          if (settings.whitelistedDomains.includes(currentDomain)) {
            addCurrentDomainBtn.textContent = "Domain Already Whitelisted";
            addCurrentDomainBtn.disabled = true;
            addCurrentDomainBtn.style.opacity = "0.5";
          }
        }
        resolve();
      });
    });
  }

  // Update status display
  function updateStatus() {
    if (!settings.enabled) {
      statusElement.textContent = "Disabled";
      statusElement.style.background = "rgba(255, 59, 48, 0.3)";
    } else if (settings.whitelistedDomains.includes(currentDomain)) {
      statusElement.textContent = "Whitelisted Domain";
      statusElement.style.background = "rgba(255, 204, 0, 0.3)";
    } else {
      statusElement.textContent = "Active";
      statusElement.style.background = "rgba(76, 217, 100, 0.3)";
    }
  }

  // Display whitelisted domains
  function displayWhitelistedDomains() {
    if (settings.whitelistedDomains.length === 0) {
      whitelistSection.innerHTML =
        '<div class="empty-state">No whitelisted domains yet</div>';
      return;
    }

    whitelistSection.innerHTML = "";
    settings.whitelistedDomains.forEach((domain) => {
      const item = document.createElement("div");
      item.className = "whitelist-item";
      item.innerHTML = `
        <span>${domain}</span>
        <button class="remove-btn" data-domain="${domain}">Remove</button>
      `;
      whitelistSection.appendChild(item);
    });

    // Add remove event listeners
    whitelistSection.querySelectorAll(".remove-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const domain = e.target.getAttribute("data-domain");
        removeFromWhitelist(domain);
      });
    });
  }

  // Add current domain to whitelist
  async function addCurrentDomainToWhitelist() {
    if (!currentDomain) return;

    addCurrentDomainBtn.classList.add("loading");

    chrome.runtime.sendMessage(
      {
        action: "addToWhitelist",
        domain: currentDomain,
      },
      (response) => {
        if (response.success) {
          settings.whitelistedDomains.push(currentDomain);
          displayWhitelistedDomains();
          addCurrentDomainBtn.textContent = "Domain Added Successfully!";
          addCurrentDomainBtn.classList.add("success");
          addCurrentDomainBtn.disabled = true;
          updateStatus();

          setTimeout(() => {
            addCurrentDomainBtn.textContent = "Domain Already Whitelisted";
            addCurrentDomainBtn.classList.remove("success");
          }, 2000);
        }
        addCurrentDomainBtn.classList.remove("loading");
      }
    );
  }

  // Remove domain from whitelist
  async function removeFromWhitelist(domain) {
    chrome.runtime.sendMessage(
      {
        action: "removeFromWhitelist",
        domain: domain,
      },
      (response) => {
        if (response.success) {
          settings.whitelistedDomains = settings.whitelistedDomains.filter(
            (d) => d !== domain
          );
          displayWhitelistedDomains();

          if (domain === currentDomain) {
            addCurrentDomainBtn.textContent = "Add Current Domain to Whitelist";
            addCurrentDomainBtn.disabled = false;
            addCurrentDomainBtn.style.opacity = "1";
            updateStatus();
          }
        }
      }
    );
  }

  // Save settings
  async function saveSettings(newSettings) {
    settings = { ...settings, ...newSettings };
    chrome.runtime.sendMessage({
      action: "updateSettings",
      settings: newSettings,
    });
    updateStatus();
  }

  // Event listeners
  enableToggle.addEventListener("change", () => {
    saveSettings({ enabled: enableToggle.checked });
  });

  skipLogosToggle.addEventListener("change", () => {
    saveSettings({ skipLogos: skipLogosToggle.checked });
  });

  intensitySlider.addEventListener("input", () => {
    const value = parseInt(intensitySlider.value);
    intensityValue.textContent = `${value}px`;
    saveSettings({ blurIntensity: value });
  });

  addCurrentDomainBtn.addEventListener("click", () => {
    if (!addCurrentDomainBtn.disabled) {
      addCurrentDomainToWhitelist();
    }
  });

  // Initialize
  await loadSettings();
  await getCurrentDomain();
});
