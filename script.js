(() => {
  "use strict";

  const canvas = document.getElementById("ascii-word");
  const stage = canvas && canvas.parentElement;
  const hero = canvas && canvas.closest(".hero");
  if (!canvas || !stage || !hero) return;

  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) return;

  const maskCanvas = document.createElement("canvas");
  const maskCtx = maskCanvas.getContext("2d", { willReadFrequently: true });
  if (!maskCtx) return;

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const glyphs = "01/\\|+#%=:;*-_<>[]{}";
  const codeFields = [...document.querySelectorAll("[data-code]")];
  const INTRO_DURATION = 1950;
  const pointer = {
    x: 0.5,
    y: 0.5,
    targetX: 0.5,
    targetY: 0.5,
    active: false
  };

  let width = 1;
  let height = 1;
  let renderWidth = 1;
  let renderHeight = 1;
  let horizontalBleed = 0;
  let scrollFade = 1;
  let dpr = 1;
  let fontSize = 10;
  let cellW = 6.2;
  let cellH = 12.5;
  let particles = [];
  let frameId = 0;
  let animationRunning = false;
  let heroIsVisible = false;
  let lastMobileFrame = 0;
  let previousTime = 0;
  let introStarted = 0;
  let introComplete = false;
  let lastGlitch = 0;
  let lastCodeUpdate = 0;
  let fallingSymbols = [];
  let lastFallerSpawn = 0;

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const seeded = (n) => {
    const value = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return value - Math.floor(value);
  };

  // A bounded bell-curve distribution gives the intro an organic cloud,
  // instead of filling the canvas as a visible rectangle.
  const gaussian = (seed, offset) => {
    let total = 0;
    for (let i = 0; i < 6; i += 1) {
      total += seeded(seed + offset + i * 101);
    }
    return (total - 3) * 1.41421356;
  };

  function updateCodes() {
    for (const field of codeFields) {
      const current = (field.textContent || "00000000").padEnd(8, "0").slice(0, 8);
      const chars = current.split("");
      const count = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < count; i += 1) {
        const index = Math.floor(Math.random() * 8);
        chars[index] = String(Math.floor(Math.random() * 10));
      }
      field.textContent = chars.join("");
    }
  }

  function buildWord() {
    maskCanvas.width = Math.ceil(width);
    maskCanvas.height = Math.ceil(height);
    maskCtx.clearRect(0, 0, width, height);

    const markSize = Math.min(width * 0.235, height * 0.80);
    maskCtx.font = `800 ${markSize}px "Manrope", Arial, sans-serif`;
    maskCtx.textAlign = "center";
    maskCtx.textBaseline = "middle";
    maskCtx.fillStyle = "#fff";
    maskCtx.fillText("TROPVPN", width * 0.5, height * 0.51, width * 0.94);

    const mask = maskCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height).data;
    fontSize = clamp(width / 100, 8, 11);
    cellW = fontSize * 0.56;
    cellH = fontSize * 0.96;

    const columns = Math.ceil(width / cellW);
    const rows = Math.ceil(height / cellH);
    const next = [];
    const playIntro = !reduceMotion.matches && !introComplete;

    const sampleAlpha = (x, y) => {
      const sx = clamp(Math.floor(x), 0, maskCanvas.width - 1);
      const sy = clamp(Math.floor(y), 0, maskCanvas.height - 1);
      return mask[(sy * maskCanvas.width + sx) * 4 + 3] / 255;
    };

    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const x = column * cellW + cellW * 0.5;
        const y = row * cellH + cellH * 0.5;
        const alpha = sampleAlpha(x, y);
        if (alpha < 0.14) continue;

        const seed = row * 7919 + column * 104729;
        const edge = sampleAlpha(x - cellW * 0.72, y) < 0.18
          || sampleAlpha(x + cellW * 0.72, y) < 0.18
          || sampleAlpha(x, y - cellH * 0.72) < 0.18
          || sampleAlpha(x, y + cellH * 0.72) < 0.18;

        // Preserve the outer letter shape; keep the interior slightly more airy.
        if (!edge && seeded(seed) < 0.20) continue;

        const accent = edge ? seeded(seed + 41) > 0.86 : seeded(seed + 41) > 0.88;
        const edgeGlyphs = "#%&@";
        const targetGlyph = edge
          ? edgeGlyphs[Math.floor(seeded(seed + 19) * edgeGlyphs.length)]
          : glyphs[Math.floor(seeded(seed + 19) * glyphs.length)];

        // Each glyph starts near its own final position. A bell-curve
        // spread creates an irregular cloud that follows the wordmark silhouette.
        const safeX = Math.min(fontSize * 1.3, width * 0.035);
        const safeY = Math.min(fontSize * 1.3, height * 0.06);
        const spreadX = width < 560 ? width * 0.045 : Math.min(width * 0.058, 68);
        const spreadY = height < 240 ? height * 0.11 : Math.min(height * 0.135, 40);
        const swirl = (seeded(seed + 307) - 0.5) * 0.16;
        const scatterX = gaussian(seed, 73) * spreadX - (y - height * 0.51) * swirl;
        const scatterY = gaussian(seed, 811) * spreadY + (x - width * 0.5) * swirl;
        const startX = playIntro
          ? clamp(x + scatterX, safeX, width - safeX)
          : x;
        const startY = playIntro
          ? clamp(y + scatterY, safeY, height - safeY)
          : y;

        // Scroll scatter: a staggered cascade with a strong downward fall.
        // Every glyph gets its own delay, side drift, drop distance and rotation.
        const scrollSpreadX = width < 560 ? width * 0.25 : Math.min(width * 0.34, 380);
        const scrollX = gaussian(seed, 1703) * scrollSpreadX
          + (x - width * 0.5) * 0.28;
        const scrollY = height * (0.75 + seeded(seed + 2003) * 1.05)
          + (y / height) * height * 0.32
          + gaussian(seed, 2909) * height * 0.12;
        const scrollDelay = 0.015 + seeded(seed + 3109) * 0.20;
        const scrollRotation = (seeded(seed + 3301) - 0.5) * 2.1;

        next.push({
          baseX: x,
          baseY: y,
          scrollX,
          scrollY,
          scrollDelay,
          scrollRotation,
          startX,
          startY,
          x: startX,
          y: startY,
          vx: 0,
          vy: 0,
          glyph: playIntro
            ? glyphs[Math.floor(seeded(seed + 157) * glyphs.length)]
            : targetGlyph,
          targetGlyph,
          introDelay: playIntro ? seeded(seed + 239) * 280 : 0,
          revealed: !playIntro,
          color: accent ? "#2BA1DA" : "#EDF3F6",
          alpha: edge ? 0.88 : 0.34 + alpha * 0.34,
          phase: seeded(seed + 131) * Math.PI * 2,
          edge,
          accent
        });
      }
    }

    particles = next;
    fallingSymbols = [];
    lastFallerSpawn = 0;
    ctx.font = `${fontSize}px "IBM Plex Mono", monospace`;
  }

  function resize() {
    const rect = stage.getBoundingClientRect();
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    // Smaller backing canvas on phones: the visible effect stays the same,
    // but we avoid allocating a needlessly large high-DPI bitmap.
    const mobileCanvas = window.matchMedia("(max-width: 760px)").matches;
    horizontalBleed = mobileCanvas
      ? Math.max(88, Math.min(140, width * 0.32))
      : Math.max(180, Math.min(560, width * 0.5));
    renderWidth = Math.ceil(width + horizontalBleed * 2);
    renderHeight = Math.ceil(height * (mobileCanvas ? 4 : 4.2));
    dpr = Math.min(window.devicePixelRatio || 1, mobileCanvas ? 1.25 : 1.5);

    canvas.width = Math.round(renderWidth * dpr);
    canvas.height = Math.round(renderHeight * dpr);
    canvas.style.position = "absolute";
    canvas.style.top = "0";
    canvas.style.left = -horizontalBleed + "px";
    canvas.style.width = renderWidth + "px";
    canvas.style.height = renderHeight + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // If the font or viewport changes during the intro, restart the assembly
    // from the newly measured glyph mask instead of freezing scattered particles.
    if (!introComplete) {
      introStarted = 0;
      previousTime = 0;
    }

    buildWord();
  }

  function updatePointer(delta) {
    if (reduceMotion.matches) {
      pointer.x = pointer.targetX;
      pointer.y = pointer.targetY;
      return;
    }

    const dt = Math.min(delta / 1000, 0.04);
    const follow = 1 - Math.exp(-dt * 13);
    pointer.x += (pointer.targetX - pointer.x) * follow;
    pointer.y += (pointer.targetY - pointer.y) * follow;
  }

  function updateParticles(time, delta, elapsed) {
    const dt = Math.min(delta / 1000, 0.04);
    const stiffness = reduceMotion.matches ? 150 : 78;
    const damping = reduceMotion.matches ? 22 : 16;
    const mouseX = pointer.x * width;
    const mouseY = pointer.y * height;
    const radius = Math.min(160, width * 0.18);
    const interaction = reduceMotion.matches ? 1 : clamp((elapsed - 420) / 520, 0, 1);
    const driftMix = reduceMotion.matches ? 0 : clamp((elapsed - 1500) / 850, 0, 1);

    // One viewport of scrolling gradually breaks the wordmark apart.
    // Lenis updates window.scrollY, so the movement follows its smooth scroll.
    const scrollRange = Math.max(hero.offsetHeight * 0.26, window.innerHeight * 0.22);
    const scrollProgress = reduceMotion.matches
      ? 0
      : clamp(window.scrollY / scrollRange, 0, 1);
    scrollFade = 1 - scrollProgress;

    for (const particle of particles) {
      const localTime = elapsed - particle.introDelay;
      if (localTime < 0) continue;

      if (!particle.revealed && localTime > 170) {
        particle.glyph = particle.targetGlyph;
        particle.revealed = true;
      }

      // Glyphs break away in a staggered wave, then accelerate downward.
      const localProgress = clamp(
        (scrollProgress - particle.scrollDelay) / (1 - particle.scrollDelay),
        0,
        1
      );
      const scrollMix = localProgress * (0.62 + 0.38 * localProgress);
      particle.scrollMix = scrollMix;

      let targetX = particle.baseX + particle.scrollX * scrollMix;
      let targetY = particle.baseY + particle.scrollY * scrollMix;

      if (pointer.active && !reduceMotion.matches && interaction > 0) {
        const dx = particle.baseX - mouseX;
        const dy = particle.baseY - mouseY;
        const distance = Math.sqrt(dx * dx + dy * dy) || 0.001;
        if (distance < radius) {
          const force = Math.pow(1 - distance / radius, 2) * 42 * interaction;
          targetX += (dx / distance) * force;
          targetY += (dy / distance) * force;
        }
      }

      const drift = reduceMotion.matches
        ? 0
        : Math.sin(time * 0.00072 + particle.phase) * 1.15 * driftMix;
      targetY += drift;

      const ax = (targetX - particle.x) * stiffness - particle.vx * damping;
      const ay = (targetY - particle.y) * stiffness - particle.vy * damping;
      particle.vx += ax * dt;
      particle.vy += ay * dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
    }
  }

  function scramble() {
    // Change only a few inner glyphs; keep the wordmark readable.
    const count = Math.max(2, Math.floor(particles.length * 0.006));
    for (let i = 0; i < count; i += 1) {
      const particle = particles[Math.floor(Math.random() * particles.length)];
      if (particle && !particle.edge) {
        particle.glyph = glyphs[Math.floor(Math.random() * glyphs.length)];
        particle.revealed = true;
      }
    }
  }

  function updateFallingSymbols(elapsed) {
    // At the top the ASCII mark stays assembled; detached glyphs are only
    // allowed once the visitor actually starts scrolling down.
    if (window.scrollY <= 1 || reduceMotion.matches || !introComplete) {
      for (const symbol of fallingSymbols) symbol.source.detached = false;
      fallingSymbols = [];
      return;
    }

    if (!lastFallerSpawn) lastFallerSpawn = elapsed + 1050;

    if (elapsed >= lastFallerSpawn && fallingSymbols.length < 2) {
      const candidates = particles.filter((particle) =>
        particle.baseY > height * 0.58
        && particle.baseY < height * 0.84
        && !particle.detached
      );

      if (candidates.length) {
        const source = candidates[Math.floor(Math.random() * candidates.length)];
        const duration = 1250 + Math.random() * 350;
        source.detached = true;

        fallingSymbols.push({
          source,
          x: source.x,
          y: source.y,
          startX: source.x,
          startY: source.y,
          startTime: elapsed,
          duration,
          distance: 46 + Math.random() * 24,
          sway: (Math.random() - 0.5) * 9,
          phase: Math.random() * Math.PI * 2,
          glyph: source.glyph,
          color: source.accent || Math.random() > 0.78 ? "#2BA1DA" : "#EDF3F6",
          alpha: 0.48 + Math.random() * 0.18
        });
      }

      lastFallerSpawn = elapsed + 1450 + Math.random() * 950;
    }

    fallingSymbols = fallingSymbols.filter((symbol) => {
      const progress = clamp((elapsed - symbol.startTime) / symbol.duration, 0, 1);
      if (progress >= 1) {
        symbol.source.detached = false;
        return false;
      }

      const eased = 1 - Math.pow(1 - progress, 2);
      symbol.x = symbol.startX + Math.sin(progress * Math.PI * 1.5 + symbol.phase) * symbol.sway;
      symbol.y = symbol.startY + symbol.distance * eased;
      return true;
    });
  }

  function renderFallingSymbols(elapsed) {
    for (const symbol of fallingSymbols) {
      const progress = clamp((elapsed - symbol.startTime) / symbol.duration, 0, 1);
      const fade = Math.pow(1 - progress, 1.25);
      ctx.globalAlpha = symbol.alpha * fade * scrollFade;
      ctx.fillStyle = symbol.color;
      ctx.fillText(symbol.glyph, symbol.x, symbol.y);
    }
    ctx.globalAlpha = 1;
  }

  function render(elapsed) {
    ctx.clearRect(0, 0, renderWidth, renderHeight);
    ctx.font = `${fontSize}px "IBM Plex Mono", monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.save();
    ctx.translate(horizontalBleed, 0);

    for (const particle of particles) {
      const localTime = Math.max(0, elapsed - particle.introDelay);
      const fadeIn = reduceMotion.matches ? 1 : 0.18 + 0.82 * clamp(localTime / 350, 0, 1);
      ctx.globalAlpha = particle.alpha * fadeIn * (particle.detached ? 0.14 : 1) * (1 - particle.scrollMix);
      ctx.fillStyle = particle.color;

      if (particle.scrollMix > 0.015 && Math.abs(particle.scrollRotation) > 0.025) {
        ctx.save();
        ctx.translate(particle.x, particle.y);
        ctx.rotate(particle.scrollRotation * particle.scrollMix);
        ctx.fillText(particle.glyph, 0, 0);
        ctx.restore();
      } else {
        ctx.fillText(particle.glyph, particle.x, particle.y);
      }
    }

    renderFallingSymbols(elapsed);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function animate(time) {
    if (!animationRunning) return;
    frameId = requestAnimationFrame(animate);
    if (!width || !height || document.hidden) return;

    // 30 FPS is enough for the fine ASCII particles on mobile and lowers
    // repeated canvas work on less powerful phones.
    if (window.matchMedia("(max-width: 760px)").matches) {
      if (time - lastMobileFrame < 33) return;
      lastMobileFrame = time;
    }

    const delta = previousTime ? Math.min(48, time - previousTime) : 16;
    previousTime = time;
    if (!introStarted) introStarted = time;
    const elapsed = time - introStarted;

    updatePointer(delta);
    updateParticles(time, delta, elapsed);
    updateFallingSymbols(elapsed);

    if (elapsed >= INTRO_DURATION) {
      introComplete = true;
      if (!lastGlitch) lastGlitch = time;
    }

    if (introComplete && time - lastGlitch > 1350) {
      scramble();
      lastGlitch = time;
    }

    if (time - lastCodeUpdate > 145) {
      updateCodes();
      lastCodeUpdate = time;
    }

    render(elapsed);
  }

  hero.addEventListener("pointermove", (event) => {
    const rect = stage.getBoundingClientRect();
    pointer.targetX = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    pointer.targetY = clamp((event.clientY - rect.top) / rect.height, 0, 1);
    pointer.active = true;
  }, { passive: true });

  hero.addEventListener("pointerleave", () => {
    pointer.active = false;
    pointer.targetX = 0.5;
    pointer.targetY = 0.5;
  }, { passive: true });

  resize();
  updateCodes();

  if ("ResizeObserver" in window) {
    new ResizeObserver(resize).observe(stage);
  } else {
    window.addEventListener("resize", resize, { passive: true });
  }

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      if (!document.hidden) resize();
    });
  }
  // FAQ panels expand and collapse with a measured height, not an instant toggle.
  const faqItems = document.querySelectorAll(".faq-item");
  for (const item of faqItems) {
    const summary = item.querySelector("summary");
    const answer = item.querySelector(".faq-answer");
    if (!summary || !answer) continue;

    let answerAnimation = null;
    let answerFinishTimer = 0;
    let isExpanded = item.open;
    summary.setAttribute("aria-expanded", isExpanded ? "true" : "false");

    summary.addEventListener("click", (event) => {
      event.preventDefault();

      const shouldOpen = !isExpanded;
      const currentHeight = answer.getBoundingClientRect().height;
      const currentOpacity = isExpanded
        ? Number.parseFloat(getComputedStyle(answer).opacity) || 1
        : 0;

      answerAnimation?.cancel();
      window.clearTimeout(answerFinishTimer);
      answerFinishTimer = 0;
      isExpanded = shouldOpen;

      const duration = reduceMotion.matches ? 1 : 420;
      const easing = "cubic-bezier(.22, 1, .36, 1)";

      const finishOpening = () => {
        if (!isExpanded) return;
        window.clearTimeout(answerFinishTimer);
        answerFinishTimer = 0;
        answer.style.height = "auto";
        answer.style.opacity = "1";
        answerAnimation?.cancel();
        answerAnimation = null;
      };

      const finishClosing = () => {
        if (isExpanded) return;
        window.clearTimeout(answerFinishTimer);
        answerFinishTimer = 0;
        item.open = false;
        answer.style.removeProperty("height");
        answer.style.removeProperty("opacity");
        answerAnimation?.cancel();
        answerAnimation = null;
      };

      if (shouldOpen) {
        item.open = true;
        summary.setAttribute("aria-expanded", "true");
        answer.style.height = String(currentHeight) + "px";
        answer.style.opacity = String(currentOpacity);

        const targetHeight = answer.scrollHeight;
        answerAnimation = answer.animate(
          [
            { height: String(currentHeight) + "px", opacity: currentOpacity },
            { height: String(targetHeight) + "px", opacity: 1 }
          ],
          { duration, easing, fill: "forwards" }
        );

        answerAnimation.onfinish = finishOpening;
        answerFinishTimer = window.setTimeout(finishOpening, duration + 80);
      } else {
        summary.setAttribute("aria-expanded", "false");
        answerAnimation = answer.animate(
          [
            { height: String(currentHeight) + "px", opacity: currentOpacity },
            { height: "0px", opacity: 0 }
          ],
          { duration, easing, fill: "forwards" }
        );

        answerAnimation.onfinish = finishClosing;
        answerFinishTimer = window.setTimeout(finishClosing, duration + 80);
      }
    });
  }

  // One shared pass-through interaction for every Telegram CTA.
  const telegramButtons = document.querySelectorAll(".telegram-button");
  for (const button of telegramButtons) {
    const fill = button.querySelector(".telegram-button__fill");
    const inverted = button.querySelector(".telegram-button__content--inverted");
    if (!fill || !inverted) continue;

    const startSignal = () => {
      fill.style.transform = "translateX(333.333%)";
      inverted.style.clipPath = "polygon(100% 0, 130% 0, 130% 100%, 100% 100%)";
    };

    const resetSignal = () => {
      fill.style.transform = "translateX(-100%)";
      inverted.style.clipPath = "polygon(-30% 0, 0% 0, 0% 100%, -30% 100%)";
    };

    button.addEventListener("mouseenter", startSignal);
    button.addEventListener("mouseleave", resetSignal);
    button.addEventListener("focus", startSignal);
    button.addEventListener("blur", resetSignal);
  }

  // Rotating MOTD: type, hold, erase quickly, then pick another line.
  const terminalText = document.querySelector("[data-terminal-text]");
  const terminalLast = document.querySelector("[data-terminal-last]");
  const terminalPanel = document.querySelector(".session-terminal");

  if (terminalText && terminalLast && terminalPanel) {
    const motdMessages = [
      "Готов? Туннель уже ждёт.",
      "Ваш IP сегодня работает удалённо.",
      "404: скучный интернет не найден.",
      "Пакеты ушли. Возвращаться не просили.",
      "У интернета тоже бывают тяжёлые дни.",
      "Плащ-невидимку не обещали. VPN — да.",
      "Провайдер спросил, куда вы. Мы сменили тему."
    ];

    let currentMessage = [];
    let messageIndex = -1;
    let charIndex = 0;
    let deleting = false;
    let terminalActive = false;
    let terminalTimer = 0;

    const chooseMotd = () => {
      let nextIndex = messageIndex;
      while (motdMessages.length > 1 && nextIndex === messageIndex) {
        nextIndex = Math.floor(Math.random() * motdMessages.length);
      }
      messageIndex = nextIndex;
      currentMessage = Array.from(motdMessages[messageIndex]);
      charIndex = 0;
      deleting = false;
    };

    const renderMotd = () => {
      const visible = currentMessage.slice(0, charIndex);
      terminalText.textContent = visible.slice(0, -1).join("");
      terminalLast.textContent = visible.length ? visible[visible.length - 1] : "";
    };

    const scheduleMotd = (delay) => {
      window.clearTimeout(terminalTimer);
      if (!terminalActive || document.hidden) return;
      terminalTimer = window.setTimeout(tickMotd, delay);
    };

    const tickMotd = () => {
      terminalTimer = 0;
      if (!terminalActive || document.hidden) return;

      if (!deleting) {
        charIndex += 1;
        renderMotd();

        if (charIndex >= currentMessage.length) {
          deleting = true;
          scheduleMotd(2150);
          return;
        }

        const typed = currentMessage[charIndex - 1];
        const pause = /[,.!?—:;]/.test(typed) ? 210 : 0;
        scheduleMotd(34 + Math.random() * 22 + pause);
        return;
      }

      charIndex -= 1;
      renderMotd();

      if (charIndex <= 0) {
        chooseMotd();
        scheduleMotd(320);
      } else {
        scheduleMotd(15 + Math.random() * 9);
      }
    };

    const setTerminalActive = (active) => {
      terminalActive = active && !reduceMotion.matches;
      window.clearTimeout(terminalTimer);
      terminalTimer = 0;

      if (reduceMotion.matches) {
        currentMessage = Array.from(motdMessages[0]);
        charIndex = currentMessage.length;
        renderMotd();
        return;
      }

      if (terminalActive) {
        if (!currentMessage.length) chooseMotd();
        scheduleMotd(180);
      }
    };

    if (reduceMotion.matches) {
      setTerminalActive(false);
    } else if ("IntersectionObserver" in window) {
      const terminalObserver = new IntersectionObserver((entries) => {
        const entry = entries[0];
        setTerminalActive(Boolean(entry && entry.isIntersecting));
      }, { threshold: 0.18 });
      terminalObserver.observe(terminalPanel);
    } else {
      setTerminalActive(true);
    }

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        window.clearTimeout(terminalTimer);
        terminalTimer = 0;
      } else if (terminalActive) {
        scheduleMotd(120);
      }
    });
  }

  function setAnimationRunning(shouldRun) {
    const nextState = shouldRun && !document.hidden;
    if (nextState === animationRunning) return;

    animationRunning = nextState;
    if (animationRunning) {
      previousTime = 0;
      lastMobileFrame = 0;
      frameId = requestAnimationFrame(animate);
    } else if (frameId) {
      cancelAnimationFrame(frameId);
      frameId = 0;
    }
  }

  // Stop the particle loop once the hero leaves the viewport.
  // It restarts automatically when the visitor scrolls back to the top.
  if ("IntersectionObserver" in window) {
    const heroAnimationObserver = new IntersectionObserver((entries) => {
      heroIsVisible = Boolean(entries[0] && entries[0].isIntersecting);
      setAnimationRunning(heroIsVisible);
    }, { rootMargin: "80px 0px" });
    heroAnimationObserver.observe(hero);
  } else {
    heroIsVisible = true;
    setAnimationRunning(true);
  }

  document.addEventListener("visibilitychange", () => {
    setAnimationRunning(heroIsVisible);
  });

  window.addEventListener("pagehide", () => {
    setAnimationRunning(false);
  }, { once: true });
})();
