// Background script for Media Blur Pro Extension

// Initialize default settings
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({
    blurIntensity: 20,
    enabled: true,
    skipLogos: false,
    whitelistedDomains: [],
    tabStates: {},
  });
});

// Handle keyboard shortcuts
chrome.commands.onCommand.addListener((command) => {
  if (command === "toggle-blur") {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) {
        chrome.tabs.sendMessage(tabs[0].id, { action: "toggleBlur" });
      }
    });
  }
});

// Handle messages from content scripts and popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  switch (request.action) {
    case "getTabId":
      sendResponse({ tabId: sender.tab?.id });
      break;

    case "saveTabState":
      if (sender.tab) {
        chrome.storage.local.get(["tabStates"], (result) => {
          const tabStates = result.tabStates || {};
          tabStates[sender.tab.id] = request.enabled;
          chrome.storage.local.set({ tabStates });
        });
      }
      break;

    case "getCurrentDomain":
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs[0]) {
          const url = new URL(tabs[0].url);
          sendResponse({ domain: url.hostname });
        }
      });
      return true; // Keep message channel open for async response

    case "addToWhitelist":
      chrome.storage.local.get(["whitelistedDomains"], (result) => {
        const domains = result.whitelistedDomains || [];
        if (!domains.includes(request.domain)) {
          domains.push(request.domain);
          chrome.storage.local.set({ whitelistedDomains: domains }, () => {
            // Notify all tabs to reload settings
            chrome.tabs.query({}, (tabs) => {
              tabs.forEach((tab) => {
                chrome.tabs
                  .sendMessage(tab.id, { action: "reloadSettings" })
                  .catch(() => {});
              });
            });
            sendResponse({ success: true });
          });
        } else {
          sendResponse({
            success: false,
            message: "Domain already whitelisted",
          });
        }
      });
      return true;

    case "removeFromWhitelist":
      chrome.storage.local.get(["whitelistedDomains"], (result) => {
        const domains = result.whitelistedDomains || [];
        const index = domains.indexOf(request.domain);
        if (index > -1) {
          domains.splice(index, 1);
          chrome.storage.local.set({ whitelistedDomains: domains }, () => {
            // Notify all tabs to reload settings
            chrome.tabs.query({}, (tabs) => {
              tabs.forEach((tab) => {
                chrome.tabs
                  .sendMessage(tab.id, { action: "reloadSettings" })
                  .catch(() => {});
              });
            });
            sendResponse({ success: true });
          });
        }
      });
      return true;

    case "updateSettings":
      chrome.storage.local.set(request.settings, () => {
        // Notify all tabs about the update
        chrome.tabs.query({}, (tabs) => {
          tabs.forEach((tab) => {
            if (request.settings.blurIntensity !== undefined) {
              chrome.tabs
                .sendMessage(tab.id, {
                  action: "updateIntensity",
                  intensity: request.settings.blurIntensity,
                })
                .catch(() => {});
            }
            if (request.settings.skipLogos !== undefined) {
              chrome.tabs
                .sendMessage(tab.id, {
                  action: "updateSkipLogos",
                  skipLogos: request.settings.skipLogos,
                })
                .catch(() => {});
            }
          });
        });
        sendResponse({ success: true });
      });
      return true;
  }
});

// Clean up tab states when tabs are closed
chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.local.get(["tabStates"], (result) => {
    const tabStates = result.tabStates || {};
    delete tabStates[tabId];
    chrome.storage.local.set({ tabStates });
  });
});
