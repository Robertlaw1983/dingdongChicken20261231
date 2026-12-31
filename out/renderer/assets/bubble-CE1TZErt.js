const el = document.getElementById("bubble");
window.petApi.onBubbleText((text) => {
  el.textContent = text;
  el.classList.add("show");
});
