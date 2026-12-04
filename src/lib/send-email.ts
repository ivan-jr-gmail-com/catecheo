import { connect } from "node:net";

const FROM = "Catecheo <no-reply@catecheo.com>";

export type InvitationTransport = "mailpit" | "resend" | "smtp" | "none";

type InvitationEnv = {
  MAILPIT_URL?: string;
  RESEND_API_KEY?: string;
  INVITE_SMTP_HOST?: string;
  [name: string]: string | undefined;
};

/** Mailpit wins so a local stack never sends through Resend (D-043, D-045). */
export function chooseInvitationTransport(env: InvitationEnv = process.env): InvitationTransport {
  if (env.MAILPIT_URL?.trim()) return "mailpit";
  if (env.RESEND_API_KEY?.trim()) return "resend";
  if (env.INVITE_SMTP_HOST?.trim()) return "smtp";
  return "none";
}

/**
 * Local mail is posted to Mailpit's HTTP API. Preview and Production use
 * Resend (D-045). A hosted relay can set INVITE_SMTP_HOST instead.
 */
export async function sendInvitationEmail(input: {
  to: string;
  subject: string;
  text: string;
}): Promise<void> {
  const transport = chooseInvitationTransport();
  if (transport === "mailpit") {
    await sendMailpit(process.env.MAILPIT_URL!.trim(), input);
    return;
  }
  if (transport === "resend") {
    await sendResend(process.env.RESEND_API_KEY!.trim(), input);
    return;
  }
  const host = process.env.INVITE_SMTP_HOST?.trim() ?? "";
  const port = Number(process.env.INVITE_SMTP_PORT ?? "587");
  if (transport !== "smtp" || !Number.isInteger(port) || port < 1) {
    throw new Error("Invitation mail is not configured");
  }
  await sendPlainEmail({
    host,
    port,
    from: FROM,
    to: input.to,
    subject: headerValue(input.subject),
    text: input.text,
  });
}

async function sendResend(
  apiKey: string,
  input: { to: string; subject: string; text: string },
): Promise<void> {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      from: FROM,
      to: [addressOnly(input.to)],
      subject: input.subject.replace(/[\r\n]+/g, " ").trim(),
      text: input.text,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw new Error(`Invitation mail was refused (${response.status})`);
  }
}

async function sendMailpit(
  base: string,
  input: { to: string; subject: string; text: string },
): Promise<void> {
  const response = await fetch(new URL("/api/v1/send", base), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      From: { Email: "no-reply@catecheo.com", Name: "Catecheo" },
      To: [{ Email: input.to }],
      Subject: input.subject,
      Text: input.text,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw new Error(`Invitation mail was refused (${response.status})`);
  }
}

export function sendPlainEmail(input: {
  host: string;
  port: number;
  from: string;
  to: string;
  subject: string;
  text: string;
}): Promise<void> {
  const from = addressOnly(input.from);
  const to = addressOnly(input.to);
  const body = [
    `From: ${input.from}`,
    `To: ${to}`,
    `Subject: ${input.subject}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    dotStuff(input.text),
    ".",
    "",
  ].join("\r\n");
  const steps: { code: number; send?: string }[] = [
    { code: 220, send: "EHLO catecheo\r\n" },
    { code: 250, send: `MAIL FROM:<${from}>\r\n` },
    { code: 250, send: `RCPT TO:<${to}>\r\n` },
    { code: 250, send: "DATA\r\n" },
    { code: 354, send: body },
    { code: 250, send: "QUIT\r\n" },
    { code: 221 },
  ];

  return new Promise((resolve, reject) => {
    const socket = connect(input.port, input.host);
    let pending = "";
    let step = 0;
    let settled = false;
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      reject(error);
    };
    const finish = () => {
      if (settled) return;
      settled = true;
      socket.end();
      resolve();
    };
    socket.setTimeout(8000, () => fail(new Error("Invitation mail timed out")));
    socket.on("error", fail);
    socket.on("data", (chunk) => {
      pending += chunk.toString("utf8");
      const lines = pending.split(/\r?\n/);
      pending = lines.pop() ?? "";
      for (const line of lines) {
        if (/^\d{3}-/.test(line) || !/^\d{3} /.test(line)) continue;
        const expected = steps[step];
        const code = Number(line.slice(0, 3));
        if (!expected || code !== expected.code) {
          fail(new Error(`Invitation mail was refused (${line})`));
          return;
        }
        step += 1;
        if (expected.send) socket.write(expected.send);
        else finish();
      }
    });
  });
}

function addressOnly(value: string): string {
  const match = value.match(/<([^<>\s]+)>/);
  const address = (match?.[1] ?? value).trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
    throw new Error("Invalid mail address");
  }
  return address;
}

function headerValue(value: string): string {
  const clean = value.replace(/[\r\n]+/g, " ").trim();
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean).toString("base64")}?=`;
}

function dotStuff(text: string): string {
  return text
    .replace(/\r?\n/g, "\r\n")
    .split("\r\n")
    .map((line) => (line.startsWith(".") ? `.${line}` : line))
    .join("\r\n");
}
