(function () {
  var storageKey = "privacy-policy-lang";
  var buttons = document.querySelectorAll("[data-lang-switch]");
  var blocks = document.querySelectorAll("[data-lang-block]");

  if (!buttons.length || !blocks.length) {
    return;
  }

  function setLanguage(lang) {
    blocks.forEach(function (block) {
      block.hidden = block.getAttribute("data-lang-block") !== lang;
    });

    buttons.forEach(function (button) {
      var pressed = button.getAttribute("data-lang-switch") === lang;
      button.setAttribute("aria-pressed", pressed ? "true" : "false");
    });

    document.documentElement.lang = lang === "en" ? "en" : "ja";

    try {
      localStorage.setItem(storageKey, lang);
    } catch (error) {
      // Ignore storage errors in private browsing.
    }
  }

  var saved = null;
  try {
    saved = localStorage.getItem(storageKey);
  } catch (error) {
    saved = null;
  }

  var initial = saved === "en" || saved === "ja" ? saved : "ja";
  setLanguage(initial);

  buttons.forEach(function (button) {
    button.addEventListener("click", function () {
      setLanguage(button.getAttribute("data-lang-switch"));
    });
  });
})();
