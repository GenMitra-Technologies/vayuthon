interface ZohoMail {
  host: string;
  username: string;
  password: string;
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}

const CRLF = '\r\n';
const encoder = new TextEncoder();

function base64(value: string): string {
  return btoa(Array.from(encoder.encode(value), (byte) => String.fromCharCode(byte)).join(''));
}

function messageBody(mail: ZohoMail, id: string): string {
  const subject: string[] = [];
  let word = '';
  for (const character of mail.subject) {
    if (encoder.encode(word + character).length > 42) {
      subject.push(`=?UTF-8?B?${base64(word)}?=`);
      word = '';
    }
    word += character;
  }
  if (word) subject.push(`=?UTF-8?B?${base64(word)}?=`);

  const boundary = `vayuthon-${crypto.randomUUID()}`;
  const part = (type: string, value: string) => [
    `Content-Type: ${type}; charset=UTF-8`,
    'Content-Transfer-Encoding: base64',
    '',
    base64(value.replace(/\r\n|\r|\n/g, CRLF)).match(/.{1,76}/g)?.join(CRLF) ?? '',
  ];
  const content = mail.html ? [
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    ...part('text/plain', mail.text),
    `--${boundary}`,
    ...part('text/html', mail.html),
    `--${boundary}--`,
  ] : part('text/plain', mail.text);

  return [
    `From: VAYUTHON 2026 <${mail.from}>`,
    `To: <${mail.to}>`,
    `Subject: ${subject.join(`${CRLF} `)}`,
    `Date: ${new Date().toUTCString().replace(/GMT$/, '+0000')}`,
    `Message-ID: ${id}`,
    'MIME-Version: 1.0',
    ...content,
  ].join(CRLF);
}

export async function sendZohoMail(mail: ZohoMail): Promise<string> {
  const mailbox = /^[\x21-\x7e]+@[a-z0-9.-]+$/i;
  for (const address of [mail.from, mail.to]) {
    if (!mailbox.test(address) || /[@<>(),:;"\\\[\]]/.test(address.slice(0, address.lastIndexOf('@')))) {
      throw new Error('Zoho SMTP requires valid sender and recipient email addresses.');
    }
  }

  const domain = mail.from.split('@').at(-1);
  const id = `<${crypto.randomUUID()}@${domain}>`;
  const message = messageBody(mail, id);
  const { connect } = await import('cloudflare:sockets');
  const socket = connect({ hostname: mail.host, port: 465 }, { secureTransport: 'on', allowHalfOpen: false });
  void socket.closed.catch(() => {});
  const reader = socket.readable.getReader();
  const writer = socket.writable.getWriter();
  const decoder = new TextDecoder();
  let buffer = '';

  async function expect(stage: string, ...accepted: number[]) {
    let replyCode: number | undefined;
    for (let lines = 0; lines < 100; lines++) {
      while (!buffer.includes(CRLF)) {
        const { value, done } = await reader.read();
        if (done) throw new Error('Zoho SMTP closed the connection before confirming delivery.');
        buffer += decoder.decode(value, { stream: true });
        if (buffer.length > 16_384) throw new Error('Zoho SMTP response was too long.');
      }
      const end = buffer.indexOf(CRLF);
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + CRLF.length);
      const reply = /^(\d{3})([ -]|$)/.exec(line);
      if (!reply) throw new Error('Zoho SMTP returned an invalid response.');
      const code = Number(reply[1]);
      replyCode ??= code;
      if (code !== replyCode) throw new Error('Zoho SMTP returned an invalid response.');
      if (reply[2] === '-') continue;
      if (!accepted.includes(code)) throw new Error(`Zoho SMTP ${stage} failed (${code}).`);
      return;
    }
    throw new Error('Zoho SMTP response contained too many lines.');
  }

  async function command(line: string, stage: string, ...accepted: number[]) {
    await writer.write(encoder.encode(line + CRLF));
    await expect(stage, ...accepted);
  }

  async function deliver() {
    await socket.opened;
    await expect('greeting', 220);
    await command(`EHLO ${domain}`, 'greeting', 250);
    await command('AUTH LOGIN', 'authentication', 334);
    await command(base64(mail.username), 'authentication', 334);
    await command(base64(mail.password), 'authentication', 235);
    await command(`MAIL FROM:<${mail.from}>`, 'sender', 250);
    await command(`RCPT TO:<${mail.to}>`, 'recipient', 250, 251);
    await command('DATA', 'message start', 354);
    await command(`${message}${CRLF}.`, 'delivery', 250);
  }

  let timeout: ReturnType<typeof setTimeout> | null = null;
  const deadline = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => reject(new Error('Zoho SMTP timed out before confirming delivery.')), 15_000);
  });
  try {
    await Promise.race([deliver(), deadline]);
    return id;
  } finally {
    clearTimeout(timeout);
    reader.releaseLock();
    writer.releaseLock();
    void socket.close().catch(() => {});
  }
}
