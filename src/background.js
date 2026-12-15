// Toolbar icon opens the profile editor. No network access, no other work.
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
