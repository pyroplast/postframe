const input = document.getElementById("base");
getBase().then((b) => (input.value = b));
document.getElementById("save").addEventListener("click", async () => {
  await chrome.storage.sync.set({ base: input.value.trim() || DEFAULT_BASE });
  document.getElementById("save").textContent = "Saved";
});
