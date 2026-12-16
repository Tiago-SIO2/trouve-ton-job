import { NextResponse } from "next/server";
import nodemailer from "nodemailer";

export const maxDuration = 60;
const email = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
const validEmail = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 254 && email.test(value) && !/\.(invalid|test|example|localhost)$/i.test(value);

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const sender = form?.get("sender");
  const password = String(form?.get("password") ?? "").replace(/\s/g, "");
  const cv = form?.get("cv");
  let messages: unknown;
  try { messages = JSON.parse(String(form?.get("messages") ?? "")); } catch {}
  if (!validEmail(sender) || !/^[a-z]{16}$/i.test(password) || !Array.isArray(messages) || messages.length < 1 || messages.length > 5) {
    return NextResponse.json({ error: "Vérifie le compte Gmail, le mot de passe d’application et la sélection." }, { status: 400 });
  }
  const recipients = new Set<string>();
  const ids = new Set<string>();
  for (const message of messages) {
    if (!message || typeof message.id !== "string" || !validEmail(message.to) ||
        typeof message.subject !== "string" || !message.subject.trim() || message.subject.length > 200 ||
        /[\r\n]/.test(message.subject) || typeof message.body !== "string" ||
        !message.body.trim() || message.body.length > 12000 || recipients.has(message.to.toLowerCase()) ||
        ids.has(message.id)) {
      return NextResponse.json({ error: "La sélection contient un destinataire ou un message invalide ou en double." }, { status: 400 });
    }
    recipients.add(message.to.toLowerCase());
    ids.add(message.id);
  }
  if (!(cv instanceof File) || cv.size < 5 || cv.size > 3 * 1024 * 1024) {
    return NextResponse.json({ error: "Joins un CV PDF de 3 Mo maximum." }, { status: 400 });
  }
  const content = Buffer.from(await cv.arrayBuffer());
  if (content.subarray(0, 5).toString() !== "%PDF-") {
    return NextResponse.json({ error: "Le CV doit être au format PDF." }, { status: 400 });
  }
  const filename = (cv.name.split(/[\\/]/).pop() || "").replace(/[\x00-\x1f\x7f]/g, "").slice(0, 120);
  const transport = nodemailer.createTransport({
    host: "smtp.gmail.com", port: 465, secure: true, pool: true, maxConnections: 1,
    connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 8000,
    auth: { user: sender, pass: password }
  });
  const results: { id: string; sent: boolean }[] = [];
  try {
    await transport.verify();
    for (const message of messages) {
      try {
        const response = await transport.sendMail({
          from: sender, to: message.to, subject: message.subject, text: message.body,
          attachments: [{ filename: /\.pdf$/i.test(filename) ? filename : "CV.pdf", content, contentType: "application/pdf" }]
        });
        results.push({ id: message.id, sent: response.accepted.length === 1 });
      } catch {
        results.push({ id: message.id, sent: false });
      }
    }
    return NextResponse.json({ results });
  } catch {
    return NextResponse.json({ error: "Gmail a refusé la connexion. Vérifie ton adresse et ton mot de passe d’application." }, { status: 502 });
  } finally {
    transport.close();
  }
}
