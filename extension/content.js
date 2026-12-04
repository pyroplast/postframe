// Adds a small "PostFrame" button to each post's action bar on x.com.
(function () {
  const MARK = "data-postframe";
  function enhance(article) {
    if (article.hasAttribute(MARK)) return;
    const link = article.querySelector('a[href*="/status/"] time')?.closest("a");
    const bar = article.querySelector('div[role="group"]');
    if (!link || !bar) return;
    article.setAttribute(MARK, "1");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "postframe-btn";
    btn.title = "Open in PostFrame (Shift-click: thread, Alt-click: video)";
    btn.setAttribute("aria-label", "Open in PostFrame");
    btn.textContent = "▣";
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      chrome.runtime.sendMessage({ type: "postframe-open", url: link.href, mode: e.shiftKey ? "thread" : e.altKey ? "video" : "post" });
    });
    bar.appendChild(btn);
  }
  const scan = () => document.querySelectorAll('article[data-testid="tweet"]').forEach(enhance);
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
  scan();
})();
