import { TASK_COLUMNS, ON_HOLD_KEY, ON_HOLD_LABEL } from "../constants/index.js";

const BACKUP_PREFIX = "__PLANNER_BACKUP__::";
const BACKUP_SUFFIX = "::END__";

function toBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary);
}

function fromBase64(base64) {
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function formatDateForFilename(date = new Date()) {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return `${yyyy}${mm}${dd}-${hh}${min}`;
}

function stripHtml(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return doc.body.textContent || "";
}

export async function exportPlannerState({ state, user }) {
  const { jsPDF } = await import(
    "https://cdn.jsdelivr.net/npm/jspdf@2.5.1/+esm"
  );
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const margin = 48;
  const lineHeight = 18;
  let cursorY = margin;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("Planner personal - Respaldo", margin, cursorY);
  cursorY += lineHeight * 1.4;

  doc.setFontSize(11);
  doc.setFont("helvetica", "normal");
  doc.text(`Usuario: ${user?.displayName ?? "Invitado"}`, margin, cursorY);
  cursorY += lineHeight;
  doc.text(`Generado: ${new Date().toLocaleString("es-MX")}`, margin, cursorY);
  cursorY += lineHeight * 1.8;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("Resumen de categorías", margin, cursorY);
  cursorY += lineHeight * 1.4;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);

  const pageHeight = doc.internal.pageSize.getHeight();
  const usableWidth = doc.internal.pageSize.getWidth() - margin * 2;

  const writeText = (text, x, y, options = {}) => {
    const lines = doc.splitTextToSize(text, usableWidth);
    doc.text(lines, x, y, options);
    return lines.length * lineHeight;
  };

  state.categories.forEach((category, index) => {
    if (cursorY + lineHeight * 6 > pageHeight - margin) {
      doc.addPage();
      cursorY = margin;
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(`${index + 1}. ${category.name}`, margin, cursorY);
    cursorY += lineHeight;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    if (category.notes) {
      cursorY += writeText(`Notas: ${category.notes}`, margin, cursorY);
      cursorY += lineHeight * 0.5;
    }

    TASK_COLUMNS.forEach((column) => {
      const tasks = category.tasks[column.key] ?? [];
      doc.setFont("helvetica", "bold");
      doc.text(`${column.label} (${tasks.length})`, margin, cursorY);
      cursorY += lineHeight * 0.9;

      doc.setFont("helvetica", "normal");
      if (tasks.length === 0) {
        doc.text("- --", margin + 16, cursorY);
        cursorY += lineHeight;
      } else {
        tasks.forEach((task) => {
          cursorY += writeText(`• ${task.title}`, margin + 16, cursorY);
          if (task.details) {
            cursorY += writeText(
              `   ${stripHtml(task.details)}`,
              margin + 24,
              cursorY
            );
          }
          cursorY += lineHeight * 0.4;
        });
      }
    });

    const onHoldTasks = Array.isArray(category.tasks?.[ON_HOLD_KEY])
      ? category.tasks[ON_HOLD_KEY]
      : [];
    doc.setFont("helvetica", "bold");
    doc.text(`${ON_HOLD_LABEL} (${onHoldTasks.length})`, margin, cursorY);
    cursorY += lineHeight * 0.9;
    doc.setFont("helvetica", "normal");
    if (onHoldTasks.length === 0) {
      doc.text("- --", margin + 16, cursorY);
      cursorY += lineHeight;
    } else {
      onHoldTasks.forEach((task) => {
        cursorY += writeText(`\u2022 ${task.title}`, margin + 16, cursorY);
        if (task.details) {
          cursorY += writeText(
            `   ${stripHtml(task.details)}`,
            margin + 24,
            cursorY
          );
        }
        cursorY += lineHeight * 0.4;
      });
    }

    cursorY += lineHeight * 0.6;
  });

  if (state.trash.length) {
    if (cursorY + lineHeight * 4 > pageHeight - margin) {
      doc.addPage();
      cursorY = margin;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text("Papelera", margin, cursorY);
    cursorY += lineHeight;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);

    state.trash.forEach((entry) => {
      cursorY += writeText(
        `• ${entry.task.title} (${entry.categoryName})`,
        margin + 16,
        cursorY
      );
      cursorY += lineHeight * 0.4;
    });
  }

  const backupPayload = {
    version: state.schemaVersion ?? 1,
    exportedAt: new Date().toISOString(),
    user: {
      uid: user?.uid ?? null,
      displayName: user?.displayName ?? "Invitado",
    },
    state,
  };

  const base64 = toBase64(JSON.stringify(backupPayload));
  const marker = `${BACKUP_PREFIX}${base64}${BACKUP_SUFFIX}`;

  doc.setProperties({
    title: "Planner personal",
    subject: "Respaldo",
    keywords: marker,
  });

  doc.setFontSize(4);
  doc.setTextColor(255, 255, 255);
  doc.text(marker, 4, pageHeight - 4);
  doc.setTextColor(0, 0, 0);

  const filename = `planner-backup-${formatDateForFilename()}.pdf`;
  doc.save(filename);
}

export async function importPlannerState(file) {
  const buffer = await file.arrayBuffer();
  const text = new TextDecoder("latin1").decode(buffer);

  const start = text.indexOf(BACKUP_PREFIX);
  const end = text.indexOf(BACKUP_SUFFIX, start + BACKUP_PREFIX.length);
  if (start === -1 || end === -1) {
    throw new Error("No se encontró un respaldo válido dentro del PDF.");
  }
  const base64 = text.slice(start + BACKUP_PREFIX.length, end);
  try {
    const json = fromBase64(base64);
    const payload = JSON.parse(json);
    if (!payload?.state) {
      throw new Error("El archivo no contiene información de estado.");
    }
    return payload;
  } catch (error) {
    console.error("Error interpretando el respaldo", error);
    throw new Error("No se pudo leer el respaldo del archivo.");
  }
}
