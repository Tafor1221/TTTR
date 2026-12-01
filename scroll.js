(() => {
  "use strict";

  if (!window.Lenis) {
    document.documentElement.style.scrollBehavior = "smooth";
    return;
  }

  const easeOutQuart = (time) => 1 - Math.pow(1 - time, 4);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const lenis = new window.Lenis({
    lerp: reduceMotion ? 1 : 0.075,
    smoothWheel: !reduceMotion,
    wheelMultiplier: 0.88,
    syncTouch: false,
    anchors: {
      offset: -100,
      duration: 1.05,
      easing: easeOutQuart
    },
    stopInertiaOnNavigate: true,
    respectReducedMotion: true,
    autoRaf: true
  });

  window.tropVPNScroll = lenis;
})();