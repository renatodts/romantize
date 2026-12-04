const header = document.querySelector(".site-header");

function syncHeader() {
  header.classList.toggle("is-scrolled", window.scrollY > 8);
}

syncHeader();
window.addEventListener("scroll", syncHeader, { passive: true });

const phone = "5548936182576";

function whatsapp(text) {
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

document.querySelectorAll(".ritual").forEach((ritual) => {
  const name = ritual.dataset.name;
  const image = ritual.querySelector("img");
  const price = ritual.querySelector(".price");
  const link = ritual.querySelector("[data-wa='produto']");
  const buttons = [...ritual.querySelectorAll(".sizes button")];

  function select(button) {
    buttons.forEach((item) => {
      item.setAttribute("aria-pressed", item === button ? "true" : "false");
    });
    image.src = button.dataset.src;
    image.alt = `Vela ${name} de ${button.dataset.size}.`;
    price.textContent = button.dataset.price;
    link.href = whatsapp(
      `Olá! Gostaria de saber mais sobre a vela ${name}, ${button.dataset.size}.`
    );
  }

  buttons.forEach((button) => {
    button.addEventListener("click", () => select(button));
  });
});
