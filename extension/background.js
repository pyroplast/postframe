importScripts("shared.js");

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: "postframe-open", title: "Open in PostFrame", contexts: ["link", "page"], targetUrlPatterns: ["https://x.com/*/status/*", "https://twitter.com/*/status/*"], documentUrlPatterns: ["https://x.com/*", "https://twitter.com/*"] });
});

async function open(url, mode) {
  const post = postUrlFrom(url);
  if (!post) return;
  const base = await getBase();
  const path = mode === "thread" ? "/thread" : mode === "video" ? "/video" : "/";
  chrome.tabs.create({ url: `${base}${path}?url=${encodeURIComponent(post)}` });
}

chrome.contextMenus.onClicked.addListener((info, tab) => open(info.linkUrl || info.pageUrl || tab?.url || "", "post"));
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "postframe-open") void open(msg.url, msg.mode);
});
