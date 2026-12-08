import { AppHttpError } from '../db/errors.ts';

function cleanEnv(value: string | undefined): string {
  if (!value) return '';
  return value.trim().replace(/^['"]|['"]$/g, '').trim();
}

export function getResendConfig(): { apiKey: string; fromEmail: string } | null {
  const apiKey = cleanEnv(process.env.RESEND_API_KEY);
  const fromEmail = cleanEnv(process.env.RESEND_FROM_EMAIL);
  if (!apiKey || !fromEmail) {
    return null;
  }
  return { apiKey, fromEmail };
}

export function assertResendConfigured(): { apiKey: string; fromEmail: string } {
  const cfg = getResendConfig();
  if (!cfg) {
    throw new AppHttpError(
      503,
      'Layanan pengiriman email OTP belum dikonfigurasi pada server.',
      'EMAIL_NOT_CONFIGURED',
    );
  }
  return cfg;
}

export function escapeEmailHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function maskEmailAddress(email: string): string {
  const trimmed = email.trim().toLowerCase();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 1) {
    return trimmed ? `***${trimmed.slice(atIdx)}` : '';
  }
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

export async function sendResendEmail(input: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ id: string | null }> {
  const { apiKey, fromEmail } = assertResendConfigured();
  const recipient = input.to.trim();
  if (!recipient) {
    throw new AppHttpError(400, 'Alamat email tujuan tidak valid.');
  }

  let response: Response;
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [recipient],
        subject: input.subject,
        html: input.html,
        text: input.text,
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    console.error('Resend network error:', err instanceof Error ? err.message : err);
    throw new AppHttpError(
      502,
      'Gagal menghubungi layanan email. Silakan coba beberapa saat lagi.',
    );
  }

  const payload = (await response.json().catch(() => ({}))) as {
    id?: string;
    message?: string;
    name?: string;
  };

  if (!response.ok) {
    console.error('Resend API error:', response.status, payload.name || '', payload.message || '');
    throw new AppHttpError(
      502,
      'Gagal mengirim email kode verifikasi. Periksa konfigurasi email pengirim atau coba lagi nanti.',
    );
  }

  return { id: typeof payload.id === 'string' ? payload.id : null };
}

function buildOtpEmailLayout(input: {
  title: string;
  greetingName: string;
  introParagraph: string;
  detailLine?: string;
  otpCode: string;
  expiresMinutes: number;
  ignoreNotice: string;
}): { html: string; text: string } {
  const safeTitle = escapeEmailHtml(input.title);
  const safeName = escapeEmailHtml(input.greetingName || 'Pengguna Forbuz');
  const safeIntro = escapeEmailHtml(input.introParagraph);
  const safeDetail = input.detailLine ? escapeEmailHtml(input.detailLine) : '';
  const safeOtp = escapeEmailHtml(input.otpCode);
  const safeIgnore = escapeEmailHtml(input.ignoreNotice);

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
</head>
<body style="margin:0;padding:0;background-color:#F7F9FC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#17233B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F7F9FC;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#FFFFFF;border:1px solid #E5EAF2;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:24px 28px;border-bottom:1px solid #E5EAF2;background-color:#FFFFFF;">
              <div style="font-size:18px;font-weight:700;color:#2563EB;letter-spacing:-0.01em;">Forbuz</div>
              <div style="margin-top:4px;font-size:16px;font-weight:600;color:#17233B;">${safeTitle}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#42516B;">
                Halo <strong style="color:#17233B;">${safeName}</strong>,
              </p>
              <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#42516B;">
                ${safeIntro}
              </p>
              ${
                safeDetail
                  ? `<p style="margin:0 0 18px;padding:10px 14px;background-color:#F3F6FB;border:1px solid #E5EAF2;border-radius:10px;font-size:13px;line-height:1.5;color:#17233B;">${safeDetail}</p>`
                  : ''
              }
              <div style="margin:22px 0;padding:18px 20px;background-color:#EFF5FF;border:1px solid #DBEAFE;border-radius:12px;text-align:center;">
                <div style="font-size:11px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#2563EB;margin-bottom:6px;">
                  Kode Verifikasi OTP
                </div>
                <div style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:32px;font-weight:700;letter-spacing:0.22em;color:#17233B;">
                  ${safeOtp}
                </div>
              </div>
              <p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#42516B;">
                Kode ini berlaku selama <strong>${input.expiresMinutes} menit</strong> dan hanya dapat digunakan satu kali. Jangan bagikan kode ini kepada siapa pun.
              </p>
              <p style="margin:0;font-size:12px;line-height:1.6;color:#718096;">
                ${safeIgnore}
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px;background-color:#F7F9FC;border-top:1px solid #E5EAF2;font-size:12px;color:#718096;text-align:center;">
              Email ini dikirim otomatis oleh sistem keamanan Forbuz.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    input.title,
    '',
    `Halo ${input.greetingName || 'Pengguna Forbuz'},`,
    '',
    input.introParagraph,
    ...(input.detailLine ? ['', input.detailLine] : []),
    '',
    `Kode Verifikasi OTP: ${input.otpCode}`,
    `Berlaku selama ${input.expiresMinutes} menit (1 kali pakai). Jangan bagikan kode ini kepada siapa pun.`,
    '',
    input.ignoreNotice,
  ].join('\n');

  return { html, text };
}

export async function sendAccountPasswordResetOtpEmail(input: {
  to: string;
  recipientName: string;
  otpCode: string;
  expiresMinutes: number;
}): Promise<void> {
  const { html, text } = buildOtpEmailLayout({
    title: 'Reset Password Akun Forbuz',
    greetingName: input.recipientName,
    introParagraph:
      'Kami menerima permintaan untuk mereset password akun Forbuz Anda. Masukkan kode OTP berikut pada halaman pemulihan password:',
    otpCode: input.otpCode,
    expiresMinutes: input.expiresMinutes,
    ignoreNotice:
      'Jika Anda tidak meminta reset password akun, abaikan email ini. Password akun Anda tidak akan berubah.',
  });

  await sendResendEmail({
    to: input.to,
    subject: `${input.otpCode} adalah kode OTP reset password akun Forbuz`,
    html,
    text,
  });
}

export async function sendVaultPasswordResetOtpEmail(input: {
  to: string;
  recipientName: string;
  formTitle: string;
  otpCode: string;
  expiresMinutes: number;
}): Promise<void> {
  const { html, text } = buildOtpEmailLayout({
    title: 'Reset Password Brankas Sensitif',
    greetingName: input.recipientName,
    introParagraph:
      'Kami menerima permintaan untuk mereset password Brankas Sensitif Content pada formulir Anda. Masukkan kode OTP berikut untuk menetapkan password brankas baru:',
    detailLine: `Formulir: ${input.formTitle}`,
    otpCode: input.otpCode,
    expiresMinutes: input.expiresMinutes,
    ignoreNotice:
      'Jika Anda tidak melakukan permintaan ini, segera periksa keamanan akun dan ubah password akun Forbuz Anda.',
  });

  await sendResendEmail({
    to: input.to,
    subject: `${input.otpCode} adalah kode OTP reset Brankas Sensitif Forbuz`,
    html,
    text,
  });
}
