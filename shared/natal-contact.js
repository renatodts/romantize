const storageKey = "romantize-natal-contact";
const dialog = document.querySelector("#contato");
const form = dialog ? dialog.querySelector("form") : null;

function remember() {
  try {
    localStorage.setItem(storageKey, "1");
  } catch {
    // Private mode can reject storage. The reading still opens.
  }
}

function field(formData, name) {
  return String(formData.get(name) || "").trim();
}

function returnToTop() {
  const pin = () => window.scrollTo(0, 0);
  pin();
  // The dialog close restores the scroll position from behind the modal
  // after the close event. Pin again once that restoration has run.
  requestAnimationFrame(pin);
  setTimeout(pin, 50);
}

if (dialog && form) {
  let seen = false;
  try {
    seen = localStorage.getItem(storageKey) === "1";
  } catch {
    seen = false;
  }

  if (!seen) {
    dialog.addEventListener("close", () => {
      remember();
      returnToTop();
    });

    form.querySelector(".decline").addEventListener("click", () => {
      if (dialog.open) dialog.close();
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      if (button.disabled) return;
      button.disabled = true;

      const data = new FormData(form);
      const body = {
        name: field(data, "name"),
        email: field(data, "email"),
        whatsapp: field(data, "whatsapp"),
        candle: dialog.dataset.candle || "",
      };

      if (body.name || body.email || body.whatsapp) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
          await fetch("/api/natal-contact", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
            signal: controller.signal,
          });
        } catch {
          // A failed or slow save must not keep the reading closed.
        } finally {
          clearTimeout(timer);
        }
      }

      if (dialog.open) dialog.close();
    });

    dialog.showModal();
  }
}
