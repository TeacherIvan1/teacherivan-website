export interface PasswordResetEmailPayload {
  to: string;
  fullName?: string;
  resetUrl: string;
  expiresMinutes: number;
}

export interface EmailDeliveryResult {
  delivered: boolean;
  mode: 'resend' | 'webhook' | 'dev-log';
}

/**
 * Sends a single-use password reset email using configured Resend API or Email Webhook,
 * or safely logs in local/dev environments when no email provider is configured.
 */
export async function sendPasswordResetEmail(
  payload: PasswordResetEmailPayload
): Promise<EmailDeliveryResult> {
  const { to, fullName, resetUrl, expiresMinutes } = payload;
  const recipientName = (fullName || '').trim() || 'Student';
  const subject = 'Recupera tu contraseña | Reset your password — Teacher Ivan';

  const html = `
    <div style="font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; background: #FAFAFA; border: 1px solid #CBD5E1; border-radius: 16px; overflow: hidden;">
      <div style="background: #1A3153; color: #FAFAFA; padding: 24px 28px; border-bottom: 3px solid #E09B30;">
        <h1 style="margin: 0; font-size: 20px; font-weight: 800;">Teacher Ivan English Classes</h1>
        <p style="margin: 6px 0 0; font-size: 13px; color: #A7C7E7;">teacherivan.com</p>
      </div>
      <div style="padding: 28px; color: #1A3153; line-height: 1.6; font-size: 14px;">
        <p style="margin-top: 0;">Hola <strong>${recipientName}</strong> / Hi <strong>${recipientName}</strong>,</p>
        <p>Recibimos una solicitud para restablecer tu contraseña. Haz clic en el botón de abajo para elegir una nueva contraseña (enlace válido por ${expiresMinutes} minutos):</p>
        <p style="color: #4A5568; font-size: 13px;">We received a request to reset your password. Click below to set a new password (valid for ${expiresMinutes} minutes):</p>
        <div style="margin: 24px 0; text-align: center;">
          <a href="${resetUrl}" style="display: inline-block; background: #E09B30; color: #091326; font-weight: 800; text-decoration: none; padding: 12px 24px; border-radius: 999px; font-size: 14px;">
            Restablecer Contraseña / Reset Password
          </a>
        </div>
        <p style="font-size: 12px; color: #4A5568; word-break: break-all;">Si el botón no funciona, copia este enlace:<br/>${resetUrl}</p>
        <hr style="border: none; border-top: 1px solid #E2E8F0; margin: 20px 0;" />
        <p style="font-size: 12px; color: #64748B; margin-bottom: 0;">Si no solicitaste este cambio, puedes ignorar este correo con seguridad.<br/>Soporte: ivan@teacherivan.com • WhatsApp +591 72878330</p>
      </div>
    </div>
  `.trim();

  const text = [
    `Teacher Ivan English Classes (teacherivan.com)`,
    ``,
    `Hola ${recipientName} / Hi ${recipientName},`,
    `Usa el siguiente enlace de un solo uso (expira en ${expiresMinutes} minutos) para restablecer tu contraseña:`,
    resetUrl,
    ``,
    `Si no solicitaste este cambio, ignora este mensaje.`,
  ].join('\n');

  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  if (resendApiKey) {
    try {
      const from = process.env.EMAIL_FROM?.trim() || 'Teacher Ivan <no-reply@teacherivan.com>';
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [to],
          subject,
          html,
          text,
        }),
      });
      if (res.ok) {
        return { delivered: true, mode: 'resend' };
      }
      console.warn(`[EmailService] Resend API returned ${res.status}: ${await res.text()}`);
    } catch (err) {
      console.warn('[EmailService] Resend delivery failed:', err instanceof Error ? err.message : err);
    }
  }

  const webhookUrl = process.env.EMAIL_WEBHOOK_URL?.trim();
  if (webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'password_reset',
          to,
          fullName: recipientName,
          subject,
          resetUrl,
          expiresMinutes,
          html,
          text,
        }),
      });
      if (res.ok) {
        return { delivered: true, mode: 'webhook' };
      }
      console.warn(`[EmailService] Webhook returned ${res.status}`);
    } catch (err) {
      console.warn('[EmailService] Webhook delivery failed:', err instanceof Error ? err.message : err);
    }
  }

  if (process.env.NODE_ENV !== 'test') {
    console.info(`[EmailService][DEV-LOG] Password reset link generated for ${to}: ${resetUrl}`);
  }
  return { delivered: false, mode: 'dev-log' };
}
