import { downloadPng } from "../lib/download-png";

const canvas = document.querySelector<HTMLCanvasElement>("#card")!;
const ctx = canvas.getContext("2d")!;
const album = document.querySelector<HTMLSelectElement>("#album")!;
const notes = document.querySelector<HTMLSelectElement>("#notes")!;
const file = document.querySelector<HTMLInputElement>("#file")!;
const caption = document.querySelector<HTMLTextAreaElement>("#caption")!;
const save = document.querySelector<HTMLButtonElement>("#save-card")!;
const status = document.querySelector<HTMLElement>("#card-status")!;
const modes = document.querySelectorAll<HTMLButtonElement>("[data-mode]");
const scoreInfo = document.querySelector<HTMLFieldSetElement>("#score-info")!;
const showName = scoreInfo.querySelector<HTMLInputElement>("#show-name")!;
const showAdmission = scoreInfo.querySelector<HTMLInputElement>("#show-admission")!;
const showSeat = scoreInfo.querySelector<HTMLInputElement>("#show-seat")!;
const maskScore = scoreInfo.querySelector<HTMLInputElement>("#mask-score")!;
const graphemes = new Intl.Segmenter("zh", { granularity: "grapheme" });
const drafts = new Map<string, string>();
let mode = "";
let photo: HTMLImageElement | undefined;
let photoStatus = "";
let revision = 0;
let photoCaptionEdited = false;

function currentScore() {
  try {
    const { score, candidate } = JSON.parse(sessionStorage.getItem("examResult") || "null") ?? {};
    if (Number.isFinite(score?.total) && score.total >= 0 &&
        Number.isFinite(score.totalMax) && score.totalMax > 0) {
      const field = (value: unknown) => typeof value === "string" ? value.trim() : "";
      return {
        points: `${score.total} / ${score.totalMax}`,
        name: field(candidate?.name),
        admission: field(candidate?.admissionNumber),
        seat: field(candidate?.seatNumber)
      };
    }
  } catch {
    // Storage may be unavailable or contain an obsolete result.
  }
}

function maskField(value: string, prefix: number, suffix = 0) {
  if (!maskScore.checked) return value;
  const chars = Array.from(graphemes.segment(value), part => part.segment);
  if (chars.length <= prefix + suffix) return "*".repeat(chars.length);
  return chars.slice(0, prefix).join("") + "*".repeat(chars.length - prefix - suffix)
    + chars.slice(chars.length - suffix).join("");
}

function drawCaption(text: string, start: number, size: number) {
  ctx.font = `bold ${size}px "KaiTi", "STKaiti", serif`;
  const lines = [""];
  for (const { segment } of graphemes.segment(text)) {
    const last = lines.length - 1;
    if (segment === "\n") lines.push("");
    else if (ctx.measureText(lines[last] + segment).width > 900) lines.push(segment);
    else lines[last] += segment;
  }
  const spacing = size + 30;
  for (let y = start; y < 1210; y += spacing) {
    ctx.fillStyle = "#cbe2e1";
    ctx.fillRect(80, y + 16, 920, 2);
    ctx.fillStyle = "#20313d";
    ctx.fillText(lines.shift() ?? "", 88, y, 900);
  }
  return lines.length === 0;
}

function draw() {
  save.disabled = true;
  status.textContent = "";
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#156b70";
  ctx.font = "bold 44px sans-serif";
  ctx.fillText(`${canvas.dataset.class} · ${canvas.dataset.year}`, 80, 114);
  ctx.fillRect(80, 163, 920, 5);
  ctx.save();
  ctx.translate(908, 93);
  ctx.rotate(-0.16);
  ctx.strokeStyle = ctx.fillStyle = "#ce4840";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(0, 0, 87, 47, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = "italic bold 62px Georgia, serif";
  ctx.fillText("612", -50, 21);
  ctx.restore();

  const text = caption.value.trim();
  if (mode === "photo") {
    if (!photo) {
      status.textContent = photoStatus;
      return;
    }
    const scale = Math.min(920 / photo.naturalWidth, 655 / photo.naturalHeight);
    const w = photo.naturalWidth * scale;
    const h = photo.naturalHeight * scale;
    ctx.fillStyle = "#eaf6f4";
    ctx.fillRect(80, 210, 920, 655);
    ctx.drawImage(photo, 540 - w / 2, 537.5 - h / 2, w, h);
  } else if (mode === "score") {
    const score = currentScore();
    scoreInfo.hidden = !score;
    document.getElementById("no-score")!.hidden = !!score;
    if (!score) {
      ctx.fillText("等待交卷", 80, 340);
      return;
    }
    ctx.font = "bold 56px sans-serif";
    showName.disabled = !score.name;
    showAdmission.disabled = !score.admission;
    showSeat.disabled = !score.seat;
    scoreInfo.hidden = !score.name && !score.admission && !score.seat;
    const fields = [
      { label: "姓名", value: maskField(score.name, 1), control: showName, width: 350 },
      { label: "准考证号", value: maskField(score.admission, 3, 2), control: showAdmission, width: 320 },
      { label: "座位号", value: score.seat, control: showSeat, width: 170 }
    ].filter(field => field.control.checked && field.value);
    ctx.fillText("综合素质检测模拟卷", 80, fields.length ? 275 : 350);
    let x = 80;
    for (const field of fields) {
      const { label, value } = field;
      const width = fields.length === 3 ? field.width : 960 / fields.length - 40;
      ctx.fillStyle = "#156b70";
      ctx.font = "bold 34px sans-serif";
      ctx.fillText(label, x, 370);
      ctx.fillStyle = "#20313d";
      ctx.font = "bold 48px sans-serif";
      ctx.fillText(value, x, 440, width);
      ctx.fillStyle = "#cbe2e1";
      ctx.fillRect(x, 464, width, 3);
      x += width + 40;
    }
    ctx.fillStyle = "#156b70";
    ctx.font = "bold 154px Georgia, serif";
    ctx.fillText(score.points, 80, fields.length ? 675 : 610, 915);
  } else {
    ctx.font = "bold 210px Georgia, serif";
    ctx.fillText("“", 70, 390);
    if (!text) {
      status.textContent = "请先写下寄语。";
      return;
    }
  }
  const fits = mode === "message" ? drawCaption(text, 465, 62)
    : drawCaption(text, mode === "photo" ? 940 : 820, 40);
  ctx.fillStyle = "#156b70";
  ctx.font = "bold 32px sans-serif";
  ctx.fillText("毕业后，我们依然在场", 80, 1290);
  ctx.fillText("2024612.XYZ", 771, 1290);
  if (!fits) status.textContent = "寄语超出卡片，请减少换行或缩短文字。";
  save.disabled = !fits;
}

async function loadPhoto() {
  const token = ++revision;
  photo = undefined;
  const local = !album.value && file.files?.[0];
  if (!album.value && !local) {
    photoStatus = "请选择本机照片。";
    draw();
    return;
  }
  photoStatus = "正在读取照片…";
  draw();
  const url = local ? URL.createObjectURL(local) : album.value;
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (token === revision) photo = image;
  } catch {
    if (token === revision) photoStatus = "照片读取失败，请换一张照片。";
  } finally {
    if (local) URL.revokeObjectURL(url);
    if (token === revision && mode === "photo") draw();
  }
}

function selectMode(next: string) {
  drafts.set(mode, caption.value);
  mode = next;
  modes.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.mode === mode)));
  document.getElementById("photo-options")!.hidden = mode !== "photo";
  document.getElementById("message-options")!.hidden = mode !== "message";
  scoreInfo.hidden = mode !== "score";
  document.getElementById("no-score")!.hidden = true;
  caption.value = drafts.get(mode) ?? (mode === "photo" ? album.selectedOptions[0].dataset.caption ?? ""
    : mode === "message" ? notes.value : "交卷了，这次没有下课铃。");
  if (mode === "photo" && !photo) void loadPhoto();
  else draw();
}

modes.forEach(button => button.addEventListener("click", () => selectMode(button.dataset.mode!)));
scoreInfo.addEventListener("change", draw);
function changePhoto() {
  if (!photoCaptionEdited) caption.value = album.selectedOptions[0].dataset.caption ?? "";
  void loadPhoto();
}
album.addEventListener("change", changePhoto);
file.addEventListener("change", () => {
  if (!file.files?.length) return;
  album.value = "";
  changePhoto();
});
notes.addEventListener("change", () => {
  caption.value = notes.value;
  caption.focus();
  draw();
});
caption.addEventListener("input", () => {
  if (mode === "photo") photoCaptionEdited = true;
  draw();
});
save.addEventListener("click", async () => {
  try {
    await downloadPng(canvas, `612-${mode}`);
  } catch {
    status.textContent = "下载失败，请重试或更换照片。";
  }
});
window.addEventListener("pageshow", () => { if (mode === "score") draw(); });
selectMode(new URLSearchParams(location.search).get("type") === "score" ? "score" : "photo");
