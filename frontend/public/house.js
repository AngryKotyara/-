export async function initAtlas(sections, selectSection) {
  const scene = document.getElementById("scene");
  const poster = document.getElementById("house-poster");
  const canvas = document.getElementById("house-canvas");
  const pinLayer = document.getElementById("house-pins");
  const status = document.getElementById("atlas-status");
  const reset = document.getElementById("reset-view");
  const options = [...document.querySelectorAll("[data-view]")];
  const orbitButton = options.find(button => button.dataset.view === "orbit");

  let atlas;
  try {
    const response = await fetch("assets/atlas/views.json");
    if (!response.ok) throw new Error("Atlas not available");
    atlas = await response.json();
  } catch {
    status.textContent = "Метки не загрузились. Откройте нужный раздел в плитках ниже.";
    for (const option of options) option.disabled = true;
    return;
  }

  const pins = sections.map(section => {
    const button = document.createElement("button");
    const dot = document.createElement("span");
    const label = document.createElement("span");
    button.type = "button";
    button.className = "pin";
    button.setAttribute("aria-label", section.name);
    dot.className = "pin-dot";
    dot.setAttribute("aria-hidden", "true");
    label.className = "pin-label";
    label.textContent = section.pin;
    button.append(dot, label);
    button.addEventListener("click", () => selectSection(section.id));
    pinLayer.append(button);
    return { section, button };
  });

  let view = atlas.views[0];
  let activeMode = view.key;
  let viewer;
  let loadSequence = 0;

  function placePins(anchors, mode) {
    const sceneWidth = scene.clientWidth;
    for (const { section, button } of pins) {
      const [x, y] = anchors[section.id]?.uv ?? [-1, -1];
      button.hidden = x < .025 || x > .975 || y < .025 || y > .975;
      if (button.hidden) continue;
      button.style.left = `${x * 100}%`;
      button.style.top = `${y * 100}%`;

      const labelWidth = button.lastElementChild.offsetWidth + 26;
      const leftByDesign = section.id === "foundation" || section.id === "walls"
        || (section.id === "roof" && mode === "side");
      const leftRoom = x * sceneWidth;
      const rightRoom = (1 - x) * sceneWidth;
      button.dataset.labelSide = (leftByDesign && leftRoom >= labelWidth)
        || (leftRoom > rightRoom && rightRoom < labelWidth) ? "left" : "right";
    }
  }

  function setControl(key) {
    for (const option of options) option.setAttribute("aria-pressed", option.dataset.view === key);
  }

  function showView(next) {
    activeMode = next.key;
    view = next;
    viewer?.pause();
    canvas.hidden = true;
    poster.hidden = false;
    poster.src = next.image;
    reset.hidden = true;
    setControl(next.key);
    placePins(next.anchors, next.key);
  }

  async function changeView(key) {
    const request = ++loadSequence;
    if (key !== "orbit") {
      const next = atlas.views.find(item => item.key === key);
      if (!next) return;
      status.textContent = "";
      if (next.key !== view.key) {
        // Keep the displayed image and its pins paired until the new image decodes.
        const replacement = new Image();
        replacement.src = next.image;
        try {
          await replacement.decode();
        } catch {
          if (request === loadSequence) status.textContent = "Ракурс не загрузился. Попробуйте ещё раз.";
          return;
        }
      }
      if (request === loadSequence) showView(next);
      return;
    }

    if (activeMode === "orbit") return;
    orbitButton.disabled = true;
    status.textContent = "Загружаем 3D-модель…";
    try {
      if (!viewer) {
        const { createViewer } = await import("./viewer.js");
        viewer = await createViewer(canvas, atlas, anchors => placePins(anchors, "orbit"), () => {
          showView(view);
          status.textContent = "3D-рендер остановился. Доступны два ракурса с метками.";
        });
      }
      if (request !== loadSequence) return;
      activeMode = "orbit";
      poster.hidden = true;
      canvas.hidden = false;
      reset.hidden = false;
      setControl("orbit");
      viewer.show(view);
      status.textContent = "Перетащите, чтобы повернуть. Колёсико или жест — для масштаба.";
    } catch (error) {
      if (request !== loadSequence) return;
      showView(view);
      status.textContent = error.name === "WebGLUnavailable"
        ? "В этом браузере доступны два ракурса с метками."
        : "3D-модель не загрузилась. Доступны два ракурса с метками.";
    } finally {
      orbitButton.disabled = false;
    }
  }

  for (const option of options) option.addEventListener("click", () => changeView(option.dataset.view));
  reset.addEventListener("click", () => viewer?.show(view));
  new ResizeObserver(() => {
    if (activeMode === "orbit") viewer?.resize();
    else placePins(view.anchors, view.key);
  }).observe(scene);
  showView(view);
}
