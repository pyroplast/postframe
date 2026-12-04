// Shared by the service worker and the options page.
const DEFAULT_BASE = "http://localhost:3000";
async function getBase() {
  const { base } = await chrome.storage.sync.get({ base: DEFAULT_BASE });
  return String(base || DEFAULT_BASE).replace(/\/$/, "");
}
function postUrlFrom(href) {
  try {
    const u = new URL(href);
    return /\/status\/\d+/.test(u.pathname) ? `https://x.com${u.pathname.replace(/\/(photo|video|analytics).*$/, "")}` : null;
  } catch {
    return null;
  }
}
