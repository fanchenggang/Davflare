"use strict";

// Respect explicit routes before applying the opt-in new-tab default.
var LibraryActions = (() => {
  function requestedView(params, manifest) {
    return params?.get("view") || (manifest.chrome_url_overrides?.newtab === "bookmarks.html" ? "bookmarks" : null);
  }

  return { requestedView };
})();
if (typeof module !== "undefined") module.exports = LibraryActions;
