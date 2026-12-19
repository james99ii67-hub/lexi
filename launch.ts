// Run once per document, including an offline launch. A resumed tab keeps its UI.
export function finishLaunch() {
  const splash = document.getElementById("launch");
  if (!splash) return;
  const mark = splash.querySelector<HTMLElement>(".launchMark")!;
  const title = splash.querySelector("strong")!;
  const close = () => {
    splash.remove();
    window.removeEventListener("keydown", close);
    window.removeEventListener("resize", close);
  };

  async function reveal(splash: HTMLElement) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      await splash.animate({ opacity: [1, 0] }, 120).finished;
      return;
    }
    await Promise.all(
      splash.getAnimations({ subtree: true }).map((a) => a.finished),
    );
    if (!splash.isConnected) return;

    const target = document
      .querySelector(".brand svg")
      ?.getBoundingClientRect();
    const origin = mark.getBoundingClientRect();
    const duration = target ? 510 : 240;
    if (target) {
      const x = target.left + target.width / 2 - origin.left - origin.width / 2;
      const y = target.top + target.height / 2 - origin.top - origin.height / 2;
      mark.animate(
        [
          { transform: "none" },
          {
            transform: `translate(${x}px, ${y}px) scale(${target.width / origin.width})`,
          },
        ],
        { duration, easing: "cubic-bezier(.55,0,.18,1)", fill: "forwards" },
      );
      title.animate({ opacity: [1, 0] }, { duration: 160, fill: "forwards" });
    }
    const backgroundColor = getComputedStyle(splash).backgroundColor;
    await splash.animate(
      target
        ? [
            { backgroundColor, opacity: 1, offset: 0.45 },
            { backgroundColor: "transparent", opacity: 1, offset: 0.88 },
            { backgroundColor: "transparent", opacity: 1 },
          ]
        : [{ opacity: 1 }, { opacity: 0 }],
      { duration },
    ).finished;
  }
  splash.addEventListener("click", close, { once: true });
  window.addEventListener("keydown", close);
  window.addEventListener("resize", close);
  reveal(splash).then(close, close);
  return close;
}
