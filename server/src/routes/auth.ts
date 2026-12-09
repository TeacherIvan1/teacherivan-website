import { Router, Request, Response } from 'express';
import { OAuth2Client } from 'google-auth-library';
import { userStore, ADMIN_EMAIL } from '../services/userStore.js';
import { bookingStore } from '../services/bookingStore.js';
import { sheetsService } from '../services/sheetsService.js';
import { googleDbService } from '../services/googleDbService.js';
import { passwordResetService, PASSWORD_RESET_TTL_MS } from '../services/passwordResetService.js';
import { sendPasswordResetEmail } from '../services/emailService.js';
import {
  requireAuth,
  requireAdmin,
  optionalAuth,
  AuthenticatedRequest,
  setAuthCookie,
  clearAuthCookie,
} from '../middleware/auth.js';

const router = Router();

function publicUser<T extends { password?: string }>(user: T): Omit<T, 'password'> {
  const { password: _password, ...profile } = user;
  return profile;
}
const googleOAuthClient = process.env.GOOGLE_CLIENT_ID ? new OAuth2Client(process.env.GOOGLE_CLIENT_ID) : null;

/**
 * POST /api/auth/register
 * Sets HttpOnly `ti_session` cookie and returns `{ status: 'ok', user }` (never raw JWT for localStorage).
 */
router.post('/register', (req: Request, res: Response) => {
  try {
    const { username, password, fullName, email, phoneNumber, dateOfBirth, country, learningGoals, profileCompleted } = req.body || {};

    if (!username || typeof username !== 'string' || username.trim().length < 3) {
      return res.status(400).json({
        error: 'Username is required (min 3 characters)',
        errorEs: 'El nombre de usuario es obligatorio (mínimo 3 caracteres)',
        errorEn: 'Username is required (min 3 characters)',
      });
    }

    if (!password || typeof password !== 'string' || password.trim().length < 6) {
      return res.status(400).json({
        error: 'Password is required (min 6 characters)',
        errorEs: 'La contraseña es obligatoria (mínimo 6 caracteres)',
        errorEn: 'Password is required (min 6 characters)',
      });
    }

    if (!fullName || typeof fullName !== 'string' || !fullName.trim()) {
      return res.status(400).json({
        error: 'Full name is required',
        errorEs: 'El nombre completo es obligatorio',
        errorEn: 'Full name is required',
      });
    }

    if (!email || typeof email !== 'string' || !email.includes('@') || !email.includes('.')) {
      return res.status(400).json({
        error: 'Valid email address is required',
        errorEs: 'Se requiere una dirección de correo válida',
        errorEn: 'Valid email address is required',
      });
    }

    if (!phoneNumber || typeof phoneNumber !== 'string' || !phoneNumber.trim()) {
      return res.status(400).json({
        error: 'Phone number is required',
        errorEs: 'El número de celular es obligatorio',
        errorEn: 'Phone number is required',
      });
    }

    if (!dateOfBirth || typeof dateOfBirth !== 'string' || !dateOfBirth.trim()) {
      return res.status(400).json({
        error: 'Date of birth is required',
        errorEs: 'La fecha de nacimiento es obligatoria',
        errorEn: 'Date of birth is required',
      });
    }

    if (!country || typeof country !== 'string' || !country.trim()) {
      return res.status(400).json({
        error: 'Country is required',
        errorEs: 'El país es obligatorio',
        errorEn: 'Country is required',
      });
    }

    const existingByUsername = userStore.findByUsername(username);
    if (existingByUsername) {
      return res.status(409).json({
        error: 'Username is already taken / El nombre de usuario ya está en uso',
        errorEs: 'El nombre de usuario ya está en uso. Por favor elige otro.',
        errorEn: 'Username is already taken. Please choose another one.',
      });
    }

    const existingByEmail = userStore.findByEmail(email);
    if (existingByEmail) {
      return res.status(409).json({
        error: 'Email is already registered / El correo ya está registrado',
        errorEs: 'El correo electrónico ya está registrado. Por favor inicia sesión.',
        errorEn: 'Email is already registered. Please sign in instead.',
      });
    }

    const user = userStore.upsertUser({
      username: username.trim(),
      password: password.trim(),
      fullName: fullName.trim(),
      email: email.trim(),
      phoneNumber: phoneNumber.trim(),
      dateOfBirth: dateOfBirth.trim(),
      country: country.trim(),
      authProvider: 'email',
      profileCompleted: profileCompleted !== undefined ? profileCompleted : (learningGoals ? true : false),
      learningGoals,
      cefrLevel: learningGoals?.targetLevel,
    });

    const jwtToken = userStore.createSessionToken(user.id, user.role || 'student', '7d');
    const sessionToken = userStore.createSessionToken(user.id, user.role || 'student', '12h');
    setAuthCookie(res, jwtToken, req);

    googleDbService.upsertUserInGoogleDb(user).catch((dbErr) => {
      console.warn('[Google DB] Async upsert registration notice:', dbErr);
    });

    sheetsService.appendStudentRegistration(user).catch((sheetErr) => {
      console.warn('[Google Sheets] Async append registration notice:', sheetErr);
    });

    return res.status(200).json({
      status: 'ok',
      user: publicUser(user),
      sessionToken,
      needsProfileCompletion: !user.profileCompleted,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[POST /api/auth/register Error]:', msg);
    return res.status(500).json({ error: 'Internal server error during registration' });
  }
});

/**
 * POST /api/auth/login
 * Sets HttpOnly `ti_session` cookie and returns `{ status: 'ok', user }`.
 */
router.post('/login', (req: Request, res: Response) => {
  try {
    const { username, email, identifier: bodyIdentifier, password } = req.body || {};
    const identifier = username || email || bodyIdentifier;

    if (!identifier || typeof identifier !== 'string' || !identifier.trim()) {
      return res.status(400).json({
        error: 'Username or email is required',
        errorEs: 'El correo electrónico o nombre de usuario es obligatorio',
        errorEn: 'Username or email is required',
      });
    }

    if (!password || typeof password !== 'string' || !password.trim()) {
      return res.status(400).json({
        error: 'Password is required',
        errorEs: 'La contraseña es obligatoria',
        errorEn: 'Password is required',
      });
    }

    const authResult = userStore.verifyUserCredentials(identifier.trim(), password);
    if (!authResult.success || !authResult.user) {
      const needsReset = authResult.error === 'Reset your password by email before signing in.';
      return res.status(401).json({
        error: needsReset
          ? 'Reset your password by email before signing in.'
          : 'Invalid username, email, or password / Correo, usuario o contraseña incorrectos',
        errorEs: needsReset
          ? 'Restablece tu contraseña por correo antes de iniciar sesión.'
          : 'Correo, usuario o contraseña incorrectos',
        errorEn: needsReset
          ? 'Reset your password by email before signing in.'
          : 'Invalid email, username, or password',
      });
    }

    const user = authResult.user;
    const jwtToken = userStore.createSessionToken(user.id, user.role || 'student', '7d');
    const sessionToken = userStore.createSessionToken(user.id, user.role || 'student', '12h');
    setAuthCookie(res, jwtToken, req);

    return res.status(200).json({
      status: 'ok',
      user: publicUser(user),
      sessionToken,
      needsProfileCompletion: false,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[POST /api/auth/login Error]:', msg);
    return res.status(500).json({ error: 'Internal server error during login' });
  }
});

/**
 * POST /api/auth/logout
 * Clears the HttpOnly `ti_session` cookie.
 */
router.post('/logout', (req: Request, res: Response) => {
  clearAuthCookie(res, req);
  return res.status(200).json({ ok: true, status: 'ok' });
});

/**
 * POST /api/auth/recover-password
 */
router.post('/recover-password', (req: Request, res: Response) => {
  if (process.env.NODE_ENV === 'production') {
    return res.status(410).json({
      errorEs: 'Solicita un enlace de recuperación por correo.',
      errorEn: 'Request a password reset link by email.',
    });
  }
  try {
    const { username, verificationContact, newPassword } = req.body || {};

    if (!username || typeof username !== 'string' || !username.trim()) {
      return res.status(400).json({
        error: 'Username is required',
        errorEs: 'El nombre de usuario es obligatorio',
        errorEn: 'Username is required',
      });
    }

    if (!verificationContact || typeof verificationContact !== 'string' || !verificationContact.trim()) {
      return res.status(400).json({
        error: 'Registered email or phone number is required',
        errorEs: 'El correo electrónico o celular registrado es obligatorio',
        errorEn: 'Registered email or phone number is required',
      });
    }

    if (!newPassword || typeof newPassword !== 'string' || newPassword.trim().length < 6) {
      return res.status(400).json({
        error: 'New password must be at least 6 characters',
        errorEs: 'La nueva contraseña debe tener al menos 6 caracteres',
        errorEn: 'New password must be at least 6 characters',
      });
    }

    const result = userStore.recoverPassword(username, verificationContact, newPassword);
    if (!result.success || !result.user) {
      return res.status(400).json({
        error: result.error || 'Password recovery failed',
        errorEs: result.error?.includes('No account found')
          ? 'No se encontró ninguna cuenta con ese nombre de usuario'
          : 'El correo electrónico o celular no coincide con el registrado para este usuario',
        errorEn: result.error || 'Password recovery failed',
      });
    }

    googleDbService.upsertUserInGoogleDb(result.user).catch((dbErr) => {
      console.warn('[Google DB] Async upsert password recovery notice:', dbErr);
    });

    return res.status(200).json({
      status: 'ok',
      message: 'Password reset successfully / Contraseña restablecida con éxito',
      messageEs: 'Contraseña restablecida con éxito. Ya puedes iniciar sesión con tu nueva contraseña.',
      messageEn: 'Password reset successfully. You can now sign in with your new password.',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[POST /api/auth/recover-password Error]:', msg);
    return res.status(500).json({ error: 'Internal server error during password recovery' });
  }
});

/**
 * POST /api/auth/forgot-password
 * Generates a single-use, 1-hour reset token, stores its SHA-256 hash,
 * and dispatches a recovery email without leaking whether the email exists.
 */
router.post('/forgot-password', async (req: Request, res: Response) => {
  try {
    const { email, origin } = req.body || {};

    if (!email || typeof email !== 'string' || !email.includes('@') || !email.includes('.')) {
      return res.status(400).json({
        error: 'A valid email address is required.',
        errorEs: 'Por favor ingresa un correo electrónico válido.',
        errorEn: 'Please enter a valid email address.',
      });
    }

    const normalizedEmail = userStore.normalizeEmail(email);
    const user = userStore.findByEmail(normalizedEmail);

    const genericEs =
      'Si existe una cuenta registrada con ese correo electrónico, enviamos un enlace seguro para restablecer tu contraseña (válido por 60 minutos).';
    const genericEn =
      'If an account exists with that email address, we have sent a secure password reset link (valid for 60 minutes).';

    let devResetToken: string | undefined;

    if (user) {
      const { rawToken } = passwordResetService.createResetToken(user.id, user.email);
      const envClientOrigin = process.env.FRONTEND_URL?.trim() || process.env.CLIENT_URL?.trim();
      const baseOrigin =
        envClientOrigin && /^https?:\/\//i.test(envClientOrigin)
          ? envClientOrigin.replace(/\/+$/, '')
          : process.env.NODE_ENV !== 'production' && typeof origin === 'string' && /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin)
          ? origin.replace(/\/+$/, '')
          : 'https://teacherivan.com';
      const resetPath = baseOrigin === 'https://teacherivan.com' ? '/reset-password/?token=' : '/?resetToken=';
      const resetUrl = `${baseOrigin}${resetPath}${encodeURIComponent(rawToken)}`;

      const delivery = await sendPasswordResetEmail({
        to: user.email,
        fullName: user.fullName,
        resetUrl,
        expiresMinutes: Math.round(PASSWORD_RESET_TTL_MS / 60000),
      });

      // Never return reset tokens in production responses
      if (process.env.NODE_ENV !== 'production' && delivery.mode === 'dev-log') {
        devResetToken = rawToken;
      }
    }

    return res.status(200).json({
      status: 'ok',
      message: `${genericEn} / ${genericEs}`,
      messageEs: genericEs,
      messageEn: genericEn,
      ...(devResetToken ? { devResetToken } : {}),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[POST /api/auth/forgot-password Error]:', msg);
    return res.status(500).json({ error: 'Internal server error requesting password reset.' });
  }
});

/**
 * POST /api/auth/reset-password
 * Consumes a single-use token and updates the user's scrypt-hashed password.
 */
router.post('/reset-password', (req: Request, res: Response) => {
  try {
    const { token, newPassword } = req.body || {};

    if (!token || typeof token !== 'string' || !token.trim()) {
      return res.status(400).json({
        error: 'Reset token is required.',
        errorEs: 'El código de recuperación es obligatorio.',
        errorEn: 'Reset token is required.',
      });
    }

    if (!newPassword || typeof newPassword !== 'string' || newPassword.trim().length < 6) {
      return res.status(400).json({
        error: 'New password must be at least 6 characters.',
        errorEs: 'La nueva contraseña debe tener al menos 6 caracteres.',
        errorEn: 'New password must be at least 6 characters.',
      });
    }

    const result = passwordResetService.consumeResetToken(token.trim());
    if (!result.valid || !result.userId) {
      return res.status(400).json({
        error: result.error || 'Invalid or expired reset token.',
        errorEs: 'El enlace o código de recuperación es inválido, ya fue usado o expiró.',
        errorEn: result.error || 'Invalid or expired reset token.',
      });
    }

    const updated = userStore.setUserPasswordById(result.userId, newPassword.trim());
    if (!updated) {
      return res.status(404).json({
        error: 'Account associated with this reset token was not found.',
        errorEs: 'No se encontró la cuenta asociada a este enlace.',
        errorEn: 'Account associated with this reset token was not found.',
      });
    }

    googleDbService.upsertUserInGoogleDb(updated).catch((dbErr) => {
      console.warn('[Google DB] Async upsert reset-password notice:', dbErr);
    });

    return res.status(200).json({
      status: 'ok',
      message: 'Password updated successfully.',
      messageEs: 'Tu contraseña se actualizó con éxito. Ya puedes iniciar sesión.',
      messageEn: 'Your password has been updated. You can now sign in.',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[POST /api/auth/reset-password Error]:', msg);
    return res.status(500).json({ error: 'Internal server error resetting password.' });
  }
});

/**
 * PUT /api/auth/profile
 */
router.put('/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, email, learningGoals, cefrLevel, fullName, phoneNumber, country, dateOfBirth } = req.body || {};

    const targetId = id || (email ? userStore.findByEmail(email)?.id : undefined);
    if (req.user && req.user.role !== 'admin' && targetId && targetId !== req.user.id) {
      return res.status(403).json({
        error: 'Forbidden: You cannot modify another student profile.',
        errorEs: 'Acceso denegado: No puedes modificar el perfil de otro estudiante.',
        errorEn: 'Forbidden: You cannot modify another student profile.',
      });
    }

    const identifier = req.user ? { id: req.user.id } : { id, email };

    if (!learningGoals || typeof learningGoals !== 'object') {
      return res.status(400).json({ error: 'Learning goals are required' });
    }

    const updated = userStore.updateUserProfile(
      identifier,
      {
        learningGoals,
        cefrLevel: cefrLevel || learningGoals.targetLevel,
        fullName,
        phoneNumber,
        country,
        dateOfBirth,
        profileCompleted: true,
      }
    );

    if (!updated) {
      return res.status(404).json({ error: 'Student profile not found' });
    }

    googleDbService.upsertUserInGoogleDb(updated).catch((dbErr) => {
      console.warn('[Google DB] Async upsert profile notice:', dbErr);
    });

    return res.status(200).json({
      status: 'ok',
      user: publicUser(updated),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[PUT /api/auth/profile Error]:', msg);
    return res.status(500).json({ error: 'Internal server error updating profile' });
  }
});

/**
 * POST /api/auth/google
 * Sets HttpOnly `ti_session` cookie and returns `{ status: 'ok', user, needsProfileCompletion }`.
 */
router.post('/google', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    let { email, fullName, phoneNumber, dateOfBirth, country, learningGoals, profileCompleted, credential, idToken } = req.body || {};

    const tokenToVerify = credential || idToken;
    const defaultGoogleClientId = '116786083172-q1m93t06euvdsa4tdd6gs9klddhc86i9.apps.googleusercontent.com';
    const clientId = process.env.GOOGLE_CLIENT_ID || defaultGoogleClientId;

    if (process.env.NODE_ENV === 'production' && !tokenToVerify && !req.user) {
      return res.status(401).json({
        error: 'Google ID token verification is required.',
        errorEs: 'Se requiere verificación válida de Google Sign-In.',
        errorEn: 'Valid Google Sign-In verification is required.',
      });
    }

    if (tokenToVerify) {
      try {
        const client = googleOAuthClient || new OAuth2Client(clientId);
        const ticket = await client.verifyIdToken({
          idToken: tokenToVerify,
          audience: [
            clientId,
            '116786083172-q1m93t06euvdsa4tdd6gs9klddhc86i9.apps.googleusercontent.com',
            '454494230896-b0s8djtejacphfblmiik31nj6roajhch.apps.googleusercontent.com',
          ],
        });
        const gPayload = ticket.getPayload();
        if (!gPayload || !gPayload.email) {
          return res.status(401).json({ error: 'Invalid Google token payload' });
        }
        if (gPayload.email_verified === false) {
          return res.status(401).json({ error: 'Google email is not verified' });
        }
        email = gPayload.email;
        fullName = fullName || gPayload.name || 'Google Student';
      } catch (tokenErr) {
        console.warn('[Google Auth] Token verification rejected:', tokenErr);
        return res.status(401).json({ error: 'Invalid Google authentication token' });
      }
    } else if (req.user) {
      // Completing Google profile Step 2 using verified HttpOnly session cookie
      email = req.user.email;
      fullName = fullName || req.user.fullName || 'Google Student';
    }

    if (!email || typeof email !== 'string' || !email.includes('@')) {
      return res.status(400).json({ error: 'Valid Google email is required' });
    }

    const existing = userStore.findByEmail(email);

    if (existing && existing.profileCompleted && !learningGoals) {
      if (phoneNumber && phoneNumber.trim()) {
        userStore.updateUserProfile({ email }, { phoneNumber: phoneNumber.trim() });
      }
      const updatedUser = userStore.findByEmail(email) || existing;
      googleDbService.upsertUserInGoogleDb(updatedUser).catch((dbErr) => {
        console.warn('[Google DB] Async user upsert notice:', dbErr);
      });
      const jwtToken = userStore.createSessionToken(updatedUser.id, updatedUser.role || 'student', '7d');
      const sessionToken = userStore.createSessionToken(updatedUser.id, updatedUser.role || 'student', '12h');
      setAuthCookie(res, jwtToken, req);

      return res.status(200).json({
        status: 'ok',
        user: publicUser(updatedUser),
        sessionToken,
        needsProfileCompletion: false,
      });
    }

    if (dateOfBirth && country) {
      const user = userStore.upsertUser({
        fullName: fullName || existing?.fullName || 'Google Student',
        email,
        phoneNumber: phoneNumber || existing?.phoneNumber,
        dateOfBirth,
        country,
        authProvider: 'google',
        profileCompleted: profileCompleted !== undefined ? profileCompleted : Boolean(learningGoals),
        learningGoals: learningGoals || existing?.learningGoals,
        cefrLevel: learningGoals?.targetLevel || existing?.cefrLevel,
      });
      googleDbService.upsertUserInGoogleDb(user).catch((dbErr) => {
        console.warn('[Google DB] Async user upsert notice:', dbErr);
      });
      const jwtToken = userStore.createSessionToken(user.id, user.role || 'student', '7d');
      const sessionToken = userStore.createSessionToken(user.id, user.role || 'student', '12h');
      setAuthCookie(res, jwtToken, req);

      return res.status(200).json({
        status: 'ok',
        user: publicUser(user),
        sessionToken,
        needsProfileCompletion: false,
      });
    }

    const tempUser = userStore.upsertUser({
      fullName: fullName || existing?.fullName || 'Google Student',
      email,
      phoneNumber: phoneNumber || existing?.phoneNumber,
      authProvider: 'google',
    });
    googleDbService.upsertUserInGoogleDb(tempUser).catch((dbErr) => {
      console.warn('[Google DB] Async user upsert notice:', dbErr);
    });
    const jwtToken = userStore.createSessionToken(tempUser.id, tempUser.role || 'student', '7d');
    const sessionToken = userStore.createSessionToken(tempUser.id, tempUser.role || 'student', '12h');
    setAuthCookie(res, jwtToken, req);

    return res.status(200).json({
      status: 'ok',
      user: publicUser(tempUser),
      sessionToken,
      needsProfileCompletion: true,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[POST /api/auth/google Error]:', msg);
    return res.status(500).json({ error: 'Internal server error during Google authentication' });
  }
});

/**
 * GET /api/auth/me
 * Reads authenticated session strictly from `ti_session` HttpOnly cookie (or test Bearer header).
 */
router.get('/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;

    const jwtToken = userStore.createSessionToken(user.id, user.role || 'student', '7d');
    const sessionToken = userStore.createSessionToken(user.id, user.role || 'student', '12h');
    setAuthCookie(res, jwtToken, req);

    return res.status(200).json({
      status: 'ok',
      user: publicUser(user),
      sessionToken,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[GET /api/auth/me Error]:', msg);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/auth/ack-plan-notification
 */
router.post('/ack-plan-notification', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const updated = userStore.ackPlanNotification(req.user!.id);
    if (!updated) {
      return res.status(404).json({ error: 'User not found' });
    }

    return res.status(200).json({
      status: 'ok',
      user: publicUser(updated),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[POST /api/auth/ack-plan-notification Error]:', msg);
    return res.status(500).json({ error: 'Internal server error acknowledging plan notification' });
  }
});

/**
 * POST /api/auth/sync
 */
router.post('/sync', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const incomingBookings = req.body?.bookings || req.body?.myBookings || [];

    const jwtToken = userStore.createSessionToken(user.id, user.role || 'student', '7d');
    const sessionToken = userStore.createSessionToken(user.id, user.role || 'student', '12h');
    setAuthCookie(res, jwtToken, req);

    if (Array.isArray(incomingBookings) && incomingBookings.length > 0) {
      const studentBookings = incomingBookings.filter(
        (b) => b && (b.studentId === user.id || userStore.normalizeEmail(b.studentEmail) === userStore.normalizeEmail(user.email))
      );
      if (studentBookings.length > 0) {
        bookingStore.rehydrateBookings(studentBookings);
      }
    }

    const userBookings = bookingStore.getBookingsForStudent(user.id);

    return res.status(200).json({
      status: 'ok',
      user: publicUser(user),
      sessionToken,
      bookings: userBookings,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[POST /api/auth/sync Error]:', msg);
    return res.status(500).json({ error: 'Internal server error during sync' });
  }
});

/**
 * PUT /api/auth/:id/plan
 */
router.put('/:id/plan', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  try {
    const rawId = req.params.id;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    const { plan } = req.body || {};

    if (!['free', 'essential', 'pro', 'executive'].includes(plan)) {
      return res.status(400).json({ error: 'Invalid plan. Allowed: free, essential, pro, executive' });
    }

    const updated = userStore.updateUserPlan(id, plan);
    if (!updated) {
      return res.status(404).json({ error: 'Student not found in database' });
    }

    return res.status(200).json({
      status: 'ok',
      user: publicUser(updated),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[PUT /api/auth/:id/plan Error]:', msg);
    return res.status(500).json({ error: 'Internal server error updating user plan' });
  }
});

/**
 * GET /api/auth/export
 */
router.get('/export', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  try {
    const users = userStore.getAllUsers();
    return res.status(200).json({
      status: 'ok',
      total: users.length,
      users,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[GET /api/auth/export Error]:', msg);
    return res.status(500).json({ error: 'Internal server error during export' });
  }
});

/**
 * PUT /api/auth/stage
 * Persists the student's live Duolingo-style path stage (section, unit, lesson #, focus, weekly %)
 * so Teacher Ivan & weekly class prep stay synced across sessions.
 */
router.put('/stage', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    const { learningStage } = req.body || {};
    if (!learningStage || typeof learningStage !== 'object') {
      return res.status(400).json({ error: 'Valid learningStage object is required' });
    }

    const updated = userStore.updateUserLearningStage(req.user!.id, learningStage);
    if (!updated) {
      return res.status(404).json({ error: 'User not found' });
    }

    return res.status(200).json({
      status: 'ok',
      user: publicUser(updated),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[PUT /api/auth/stage Error]:', msg);
    return res.status(500).json({ error: 'Internal server error updating learning stage' });
  }
});

export default router;
