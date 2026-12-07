/** Side panel placeholder. The comparison view arrives in Phase 3. */
const version = document.getElementById('version');
if (version) version.textContent = chrome.runtime.getManifest().version;
