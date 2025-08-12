// Content script for Media Blur Pro Extension
(() => {
  let blurIntensity = 20;
  let isEnabled = true;
  let skipLogos = false;
  let whitelistedDomains = [];
  let unblurredElements = new WeakSet();
  let processedElements = new WeakSet();
  let hoverButtons = new WeakMap();

  // Initialize extension
  async function init() {
    await loadSettings();

    // Check if current domain is whitelisted
    if (isDomainWhitelisted()) {
      return;
    }

    if (isEnabled) {
      // Apply blur immediately to prevent flash of unblurred content
      applyInitialBlur();
      setupMediaProcessing();
      setupMessageListener();
    }
  }

  // Load settings from storage
  async function loadSettings() {
    return new Promise((resolve) => {
      chrome.storage.local.get(
        {
          blurIntensity: 20,
          enabled: true,
          skipLogos: false,
          whitelistedDomains: [],
          tabStates: {},
        },
        (result) => {
          blurIntensity = result.blurIntensity;
          skipLogos = result.skipLogos;
          whitelistedDomains = result.whitelistedDomains;

          // Check tab-specific state
          const tabStates = result.tabStates || {};
          chrome.runtime.sendMessage({ action: "getTabId" }, (response) => {
            if (response && response.tabId) {
              isEnabled = tabStates[response.tabId] !== false && result.enabled;
            } else {
              isEnabled = result.enabled;
            }
            resolve();
          });
        }
      );
    });
  }

  // Check if current domain is whitelisted
  function isDomainWhitelisted() {
    const currentDomain = window.location.hostname;
    return whitelistedDomains.some((domain) => {
      if (domain.startsWith("*.")) {
        const baseDomain = domain.substring(2);
        return currentDomain.endsWith(baseDomain);
      }
      return currentDomain === domain;
    });
  }

  // Apply initial blur styles
  function applyInitialBlur() {
    const style = document.createElement("style");
    style.id = "media-blur-initial-styles";
    style.textContent = `
    img:not(.media-blur-processed):not(.media-blur-unblurred),
    video:not(.media-blur-processed):not(.media-blur-unblurred),
    picture:not(.media-blur-processed):not(.media-blur-unblurred),
    svg:not(.media-blur-processed):not(.media-blur-unblurred),
    svg image:not(.media-blur-processed):not(.media-blur-unblurred),
    /* Blur inline background-images */
    [style*="background-image"]:not(.media-blur-processed):not(.media-blur-unblurred) {
      filter: blur(${blurIntensity}px) !important;
      transition: filter 0.3s ease !important;
    }
  `;
    (document.head || document.documentElement).appendChild(style);

    setTimeout(() => {
      document
        .querySelectorAll(
          `
    img,
    video,
    picture,
    svg,
    picture img,
    svg image,
    div img,
    figure img,
    [style*="background-image"]
  `
        )
        .forEach((el) => {
          if (shouldSkipElement(el)) {
            el.style.filter = "";
            el.classList.add("media-blur-unblurred");
          }
        });
    }, 50);
  }

  // Setup media processing
  function setupMediaProcessing() {
    // Process existing media
    processMediaElements();

    // Setup mutation observer for new media
    const observer = new MutationObserver(
      throttle((mutations) => {
        const hasNewMedia = mutations.some((mutation) => {
          if (mutation.type === "childList") {
            const addedNodes = [...mutation.addedNodes];
            return addedNodes.some(
              (node) =>
                node.nodeType === 1 &&
                (node.matches?.("img, video, picture, svg") ||
                  node.querySelector?.("img, video, picture, svg, image"))
            );
          }
          return (
            mutation.type === "attributes" &&
            (mutation.target.tagName === "IMG" ||
              mutation.target.tagName === "VIDEO")
          );
        });

        if (hasNewMedia) {
          processMediaElements();
        }
      }, 50)
    );

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        "src",
        "srcset",
        "data-src",
        "data-srcset",
        "style",
        "class",
      ],
    });
  }

  // Process media elements
  function processMediaElements() {
    if (!isEnabled || isDomainWhitelisted()) return;

    const mediaSelectors = `
    img,
    video,
    picture,
    svg,
    picture img,
    svg image,
    div img,
    figure img,
    [style*="background-image"]
  `;

    // Normal media elements
    const mediaElements = document.querySelectorAll(mediaSelectors);

    mediaElements.forEach((element) => {
      if (!processedElements.has(element) && !shouldSkipElement(element)) {
        processMediaElement(element);
      }
    });

    // Background-image elements
    const bgElements = document.querySelectorAll("div, span, a, figure");
    bgElements.forEach((element) => {
      const style = window.getComputedStyle(element);
      const bgImage = style.getPropertyValue("background-image");
      if (
        bgImage &&
        bgImage !== "none" &&
        !processedElements.has(element) &&
        !shouldSkipElement(element)
      ) {
        processBackgroundImageElement(element);
      }
    });
  }

  function processBackgroundImageElement(element) {
    processedElements.add(element);
    element.classList.add("media-blur-processed");

    if (!unblurredElements.has(element)) {
      applyBackgroundBlur(element);
      setupHoverInteraction(element); // button works the same
    }
  }

  function applyBackgroundBlur(element) {
    if (!element.classList.contains("media-blur-unblurred")) {
      element.style.filter = `blur(${blurIntensity}px)`;
      element.style.transition = "filter 0.3s ease";
    }
  }

  // Check if element should be skipped
  function shouldSkipElement(element) {
    if (!skipLogos) return false;

    // Skip based on size (logos/icons are typically small)
    const rect = element.getBoundingClientRect();
    const area = rect.width * rect.height;
    if (area > 0 && area < 2500) return true; // Skip if smaller than 50x50

    // Skip based on common logo/icon indicators
    const indicators = ["logo", "icon", "favicon", "avatar", "emoji", "badge"];
    const elementInfo = (
      element.className +
      " " +
      element.id +
      " " +
      element.src +
      " " +
      element.alt
    ).toLowerCase();

    return indicators.some((indicator) => elementInfo.includes(indicator));
  }

  // Process individual media element
  function processMediaElement(element) {
    processedElements.add(element);
    element.classList.add("media-blur-processed");

    if (!unblurredElements.has(element)) {
      applyBlur(element);
      setupHoverInteraction(element);
    }
  }

  // Apply blur to element
  function applyBlur(element) {
    if (!element.classList.contains("media-blur-unblurred")) {
      element.style.filter = `blur(${blurIntensity}px)`;
      element.style.transition = "filter 0.3s ease";
    }
  }

  // Remove blur from element
  function removeBlur(element) {
    unblurredElements.add(element);
    element.classList.add("media-blur-unblurred");

    // Remove blur filter for both <img>/<video> and background-image elements
    element.style.filter = "";

    // Remove hover button if it exists
    const button = hoverButtons.get(element);
    if (button) {
      button.remove();
      hoverButtons.delete(element);
    }
  }

  // Setup hover interaction for media
  function setupHoverInteraction(element) {
    let hoverTimeout;
    let button = null;

    const hoverTarget = element.parentElement || element;

    const updatePosition = throttle(() => {
      const btn = hoverButtons.get(element);
      if (btn) {
        const rect = element.getBoundingClientRect();
        btn.style.left = `${rect.left + rect.width / 2 - 20}px`;
        btn.style.top = `${rect.top + rect.height / 2 - 20}px`;
      }
    }, 100);

    const showButton = () => {
      if (unblurredElements.has(element)) return;

      if (!button) {
        button = document.createElement("div");
        button.className = "media-blur-hover-button";
        button.innerHTML = `
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
          <circle cx="12" cy="12" r="3"/>
        </svg>
      `;

        button.style.position = "absolute";
        button.style.zIndex = "999999";

        button.addEventListener("click", (e) => {
          e.stopPropagation();
          e.preventDefault();
          removeBlur(element);
          button.remove();
        });

        document.body.appendChild(button);
        hoverButtons.set(element, button);
      }

      updatePosition();
    };

    const hideButton = () => {
      if (button && !element.matches(":hover") && !button.matches(":hover")) {
        button.remove();
        hoverButtons.delete(element);
        button = null;
      }
    };

    hoverTarget.addEventListener("mouseenter", () => {
      clearTimeout(hoverTimeout);
      hoverTimeout = setTimeout(showButton, 70);
    });

    hoverTarget.addEventListener("touchend", () => {
      clearTimeout(hoverTimeout);
      hoverTimeout = setTimeout(showButton, 70);
    });

    hoverTarget.addEventListener("mouseleave", () => {
      clearTimeout(hoverTimeout);
      setTimeout(hideButton, 50); // small delay so moving to button doesn't trigger hide
    });

    document.addEventListener("mousemove", () => {
      if (button) {
        if (!element.matches(":hover") && !button.matches(":hover")) {
          hideButton();
        }
      }
    });

    window.addEventListener("scroll", updatePosition, { passive: true });
    window.addEventListener("resize", updatePosition, { passive: true });
  }

  // Setup message listener
  function setupMessageListener() {
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      switch (request.action) {
        case "toggleBlur":
          toggleBlur();
          sendResponse({ success: true });
          break;

        case "updateIntensity":
          updateBlurIntensity(request.intensity);
          sendResponse({ success: true });
          break;

        case "updateSkipLogos":
          skipLogos = request.skipLogos;
          if (isEnabled && !isDomainWhitelisted()) {
            reprocessAllMedia();
          }
          sendResponse({ success: true });
          break;

        case "reloadSettings":
          loadSettings().then(() => {
            if (isEnabled && !isDomainWhitelisted()) {
              reprocessAllMedia();
            } else {
              removeAllBlur();
            }
          });
          sendResponse({ success: true });
          break;
      }
    });
  }

  // Toggle blur on/off
  function toggleBlur() {
    isEnabled = !isEnabled;

    // Save tab state
    chrome.runtime.sendMessage({
      action: "saveTabState",
      enabled: isEnabled,
    });

    if (isEnabled) {
      reprocessAllMedia();
    } else {
      removeAllBlur();
    }
  }

  // Update blur intensity
  function updateBlurIntensity(intensity) {
    blurIntensity = intensity;

    if (isEnabled && !isDomainWhitelisted()) {
      const blurredElements = document.querySelectorAll(
        ".media-blur-processed:not(.media-blur-unblurred)"
      );
      blurredElements.forEach((element) => {
        element.style.filter = `blur(${blurIntensity}px)`;
      });

      // Update initial styles
      const styleElement = document.getElementById("media-blur-initial-styles");
      if (styleElement) {
        styleElement.textContent = styleElement.textContent.replace(
          /blur\(\d+px\)/g,
          `blur(${blurIntensity}px)`
        );
      }
    }
  }

  // Reprocess all media
  function reprocessAllMedia() {
    processedElements = new WeakSet();
    unblurredElements = new WeakSet();

    // Clear all hover buttons
    document
      .querySelectorAll(".media-blur-hover-button")
      .forEach((btn) => btn.remove());
    hoverButtons = new WeakMap();

    // Remove classes and reprocess
    document.querySelectorAll(".media-blur-processed").forEach((element) => {
      element.classList.remove("media-blur-processed", "media-blur-unblurred");
      element.style.filter = "";
    });

    processMediaElements();
  }

  // Remove all blur effects
  function removeAllBlur() {
    document.querySelectorAll(".media-blur-processed").forEach((element) => {
      element.style.filter = "";
      element.classList.remove("media-blur-processed");
    });

    document
      .querySelectorAll(".media-blur-hover-button")
      .forEach((btn) => btn.remove());

    const styleElement = document.getElementById("media-blur-initial-styles");
    if (styleElement) {
      styleElement.remove();
    }
  }

  // Throttle function for performance
  function throttle(func, delay) {
    let timeoutId;
    let lastExecTime = 0;

    return function (...args) {
      const currentTime = Date.now();

      if (currentTime - lastExecTime > delay) {
        func.apply(this, args);
        lastExecTime = currentTime;
      } else {
        clearTimeout(timeoutId);
        timeoutId = setTimeout(() => {
          func.apply(this, args);
          lastExecTime = Date.now();
        }, delay - (currentTime - lastExecTime));
      }
    };
  }

  // Initialize extension
  init();
})();
