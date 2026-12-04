import { EVENTOMOTOR_ORIGIN, eventPublicUrl, isMailbox, type NotificationJob } from "./model";

export type MailPayload = {
  from: string;
  to: [string];
  reply_to: string;
  subject: string;
  text: string;
  html: string;
};

function escape(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
}

function line(value: string) {
  return value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").trim().slice(0, 180);
}

function dateRange(start: string | null, end: string | null) {
  if (!start) return "Fecha por concretar";
  const format = (value: string) => value.split("-").reverse().join("/");
  return end && start !== end ? format(start) + " – " + format(end) : format(start);
}

function location(city: string | null, province: string | null, venue?: string | null) {
  return [...new Set([venue, city, province].filter(Boolean))].join(", ") || "Ubicación por concretar";
}

export function buildSubmissionMail(job: NotificationJob, settings: { from: string; admin: string; replyTo: string }): MailPayload | null {
  const internal = job.kind === "admin_received" || job.kind === "admin_reminder";
  const published = job.kind === "organizer_published";
  const recipient = internal ? settings.admin : job.contact_email.trim().toLowerCase();
  if (![recipient, settings.from, settings.replyTo].every(isMailbox)) return null;

  const name = line((published ? job.event_title : job.name) || job.name);
  const subject = published ? "¡Tu evento ya está publicado en EventoMotor!"
    : job.kind === "admin_received" ? "Nueva solicitud de publicación | EventoMotor | " + name.slice(0, 125)
    : job.kind === "admin_reminder" ? "Solicitud pendiente de revisión | EventoMotor"
    : "Hemos recibido tu evento | EventoMotor";
  const actionUrl = internal ? EVENTOMOTOR_ORIGIN + "/admin/event-submissions?submission=" + encodeURIComponent(job.submission_id)
    : published ? eventPublicUrl(job.event_slug) : EVENTOMOTOR_ORIGIN;
  if (!actionUrl) return null;

  const introduction = job.kind === "admin_received" ? "Hay una nueva solicitud lista para revisar."
    : job.kind === "admin_reminder" ? "Esta solicitud sigue pendiente después de 24 horas laborables."
    : published ? "Gracias por compartir tu evento con nosotros. Ya puedes consultar su ficha y compartirla."
    : "Gracias por compartir tu evento con EventoMotor. Hemos recibido tu solicitud y revisaremos la información. Si la publicamos, te enviaremos un enlace directo a la ficha.";
  const rows: Array<[string, string | null]> = internal ? [
    ["Fecha", dateRange(job.starts, job.ends)], ["Ubicación", location(job.city, job.province, job.venue)],
    ["Disciplina", job.discipline], ["Organizador", job.organizer], ["Fuente oficial", job.source],
    ["Cartel aportado", job.poster], ["Referencia", job.submission_id],
  ] : published ? [
    ["Fecha", dateRange(job.event_start, job.event_end)], ["Ubicación", location(job.event_city, job.event_province)],
  ] : [];
  const details = rows.filter((entry): entry is [string, string] => Boolean(entry[1]));
  const action = internal ? "Revisar solicitud" : published ? "Ver ficha pública" : "Visitar EventoMotor";
  const closing = published ? "Si hay algún cambio o algo que corregir, responde a este mensaje." : "";
  const text = [
    internal ? name : "¡Hola!", internal ? "" : name, introduction, "",
    ...details.map(([label, value]) => label + ": " + value),
    "", action + ": " + actionUrl, closing, "", "Equipo EventoMotor",
  ].join("\n");
  const htmlRows = details.map(([label, value]) =>
    '<tr><th scope="row" style="text-align:left;padding:7px 8px 7px 0;vertical-align:top;color:#fba368">' +
    escape(label) + '</th><td style="padding:7px 0;overflow-wrap:anywhere;word-break:break-word">' + escape(value) + "</td></tr>",
  ).join("");
  const html = '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<body style="margin:0;background:#0b0c0f;color:#f4f4f5;font-family:Arial,sans-serif">' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:20px 12px">' +
    '<div style="max-width:580px;text-align:left;background:#17191e;border:1px solid #383a40;border-radius:12px;padding:24px">' +
    '<p style="margin:0 0 16px;font-weight:bold;color:#ff9145">EventoMotor</p><h1 style="font-size:23px;margin:0 0 14px;overflow-wrap:anywhere">' +
    escape(name) + '</h1><p style="line-height:1.55">' + escape(introduction) + '</p>' +
    (htmlRows ? '<table width="100%" style="border-collapse:collapse;font-size:14px">' + htmlRows + "</table>" : "") +
    '<p style="margin:24px 0"><a style="display:inline-block;background:#ff721f;color:#121212;font-weight:bold;padding:11px 15px;border-radius:6px" href="' +
    escape(actionUrl) + '">' + action + "</a></p>" + (closing ? "<p>" + escape(closing) + "</p>" : "") +
    "<p>Equipo EventoMotor</p></div></td></tr></table></body></html>";

  return { from: "EventoMotor <" + settings.from + ">", to: [recipient], reply_to: settings.replyTo, subject, text, html };
}
