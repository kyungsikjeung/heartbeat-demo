"use strict";

/*
  Edit the values in CONFIG to change the behavior.
  The background always fills the entire browser viewport with no empty bars.
*/
const CONFIG = {
  background: {
    src: "cluster_bg_1920x720.png",
    baseWidth: 1920,
    baseHeight: 720,
  },
  heartbeat: {
    fps: 60,
    size: 2,
    color: "rgb(0, 0, 100)",
    travel: 20,
    stepPerFrame: 1,
    markers: [
      { anchor: "top-left", marginX: 24, marginY: 24, dirX: 1, dirY: 1 },
      // { anchor: "top-right", marginX: 24, marginY: 24, dirX: -1, dirY: 1 },
      // { anchor: "bottom-left", marginX: 24, marginY: 24, dirX: 1, dirY: -1 },
      // { anchor: "bottom-right", marginX: 24, marginY: 24, dirX: -1, dirY: -1 },
    ],
  },
  notice: {
    durationMs: 850,
    fontPx: 30,
    textColor: "#e7f0ff",
    fillColor: "rgba(0, 0, 0, 0.78)",
    strokeColor: "rgba(80, 140, 255, 0.9)",
    paddingX: 18,
    paddingY: 12,
  },
};

const canvas = document.getElementById("screen");
const ctx = canvas.getContext("2d", { alpha: false });
const backgroundImage = new Image();
backgroundImage.decoding = "async";
backgroundImage.src = CONFIG.background.src;

const state = {
  viewportWidth: 0,
  viewportHeight: 0,
  activeElapsedMs: 0,
  lastRenderMs: null,
  heartbeatEnabled: true,
  pendingHeartbeatEnabled: null,
  pendingToggleAtMs: 0,
  noticeText: "",
  noticeUntilMs: 0,
};

function resizeCanvas() {
  const dpr = Math.max(window.devicePixelRatio || 1, 1);
  const cssWidth = window.innerWidth;
  const cssHeight = window.innerHeight;
  canvas.width = Math.round(cssWidth * dpr);
  canvas.height = Math.round(cssHeight * dpr);
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${cssHeight}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  state.viewportWidth = cssWidth;
  state.viewportHeight = cssHeight;
}

function getCoverRect(viewWidth, viewHeight, sourceWidth, sourceHeight) {
  const scale = Math.max(viewWidth / sourceWidth, viewHeight / sourceHeight);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  return {
    x: (viewWidth - drawWidth) / 2,
    y: (viewHeight - drawHeight) / 2,
    width: drawWidth,
    height: drawHeight,
  };
}

function triangleOffset(frame, travel, stepPerFrame) {
  if (travel <= 0 || stepPerFrame <= 0) {
    return 0;
  }

  const period = travel * 2;
  const phase = (frame * stepPerFrame) % period;
  return phase <= travel ? phase : period - phase;
}

function getMarkerBasePosition(marker, viewWidth, viewHeight, size) {
  const left = marker.marginX;
  const top = marker.marginY;
  const right = viewWidth - marker.marginX - size;
  const bottom = viewHeight - marker.marginY - size;

  switch (marker.anchor) {
    case "top-right":
      return { x: right, y: top };
    case "bottom-left":
      return { x: left, y: bottom };
    case "bottom-right":
      return { x: right, y: bottom };
    case "top-left":
    default:
      return { x: left, y: top };
  }
}

function getHeartbeatPositions(frame) {
  const { markers, travel, stepPerFrame, size } = CONFIG.heartbeat;
  const offset = triangleOffset(frame, travel, stepPerFrame);

  return markers.map((marker) => {
    const base = getMarkerBasePosition(
      marker,
      state.viewportWidth,
      state.viewportHeight,
      size,
    );

    return {
      x: base.x + offset * marker.dirX,
      y: base.y + offset * marker.dirY,
      anchor: marker.anchor,
    };
  });
}

function drawBackground() {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, state.viewportWidth, state.viewportHeight);

  if (!backgroundImage.complete) {
    return;
  }

  const sourceWidth = backgroundImage.naturalWidth || CONFIG.background.baseWidth;
  const sourceHeight = backgroundImage.naturalHeight || CONFIG.background.baseHeight;
  const coverRect = getCoverRect(
    state.viewportWidth,
    state.viewportHeight,
    sourceWidth,
    sourceHeight,
  );

  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(
    backgroundImage,
    coverRect.x,
    coverRect.y,
    coverRect.width,
    coverRect.height,
  );
}

function drawHeartbeats(positions) {
  ctx.fillStyle = CONFIG.heartbeat.color;
  for (const position of positions) {
    ctx.fillRect(position.x, position.y, CONFIG.heartbeat.size, CONFIG.heartbeat.size);
  }
}

function drawNotice(nowMs) {
  if (!state.noticeText || nowMs >= state.noticeUntilMs) {
    return;
  }

  const { fontPx, textColor, fillColor, strokeColor, paddingX, paddingY } = CONFIG.notice;

  ctx.save();
  ctx.font = `700 ${fontPx}px Consolas, "Courier New", monospace`;
  ctx.textBaseline = "middle";

  const metrics = ctx.measureText(state.noticeText);
  const boxWidth = Math.ceil(metrics.width + paddingX * 2);
  const boxHeight = Math.ceil(fontPx + paddingY * 2);
  const boxX = Math.round((state.viewportWidth - boxWidth) / 2);
  const boxY = 36;
  const textX = Math.round(boxX + paddingX);
  const textY = Math.round(boxY + boxHeight / 2);

  ctx.fillStyle = fillColor;
  ctx.fillRect(boxX, boxY, boxWidth, boxHeight);
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 2;
  ctx.strokeRect(boxX, boxY, boxWidth, boxHeight);
  ctx.fillStyle = textColor;
  ctx.fillText(state.noticeText, textX, textY);
  ctx.restore();
}

function queueHeartbeatToggle(nowMs) {
  const baseEnabled =
    state.pendingHeartbeatEnabled === null
      ? state.heartbeatEnabled
      : state.pendingHeartbeatEnabled;
  const nextEnabled = !baseEnabled;

  state.pendingHeartbeatEnabled = nextEnabled;
  state.pendingToggleAtMs = nowMs + CONFIG.notice.durationMs;
  state.noticeText = nextEnabled ? "HEARTBEAT ON" : "HEARTBEAT OFF";
  state.noticeUntilMs = state.pendingToggleAtMs;
}

function render(nowMs) {
  if (state.lastRenderMs === null) {
    state.lastRenderMs = nowMs;
  }

  const deltaMs = Math.max(nowMs - state.lastRenderMs, 0);

  if (state.pendingHeartbeatEnabled !== null && nowMs >= state.pendingToggleAtMs) {
    state.heartbeatEnabled = state.pendingHeartbeatEnabled;
    state.pendingHeartbeatEnabled = null;
  }

  if (state.heartbeatEnabled) {
    state.activeElapsedMs += deltaMs;
  }

  const frame = Math.floor(state.activeElapsedMs / (1000 / CONFIG.heartbeat.fps));
  const positions = getHeartbeatPositions(frame);

  drawBackground();
  drawHeartbeats(positions);
  drawNotice(nowMs);

  state.lastRenderMs = nowMs;
  window.requestAnimationFrame(render);
}

window.addEventListener("resize", resizeCanvas);
canvas.addEventListener("click", () => {
  queueHeartbeatToggle(performance.now());
});
backgroundImage.addEventListener("load", () => {
  drawBackground();
});

resizeCanvas();
window.requestAnimationFrame(render);
