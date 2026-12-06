import { Request, Response, NextFunction } from 'express';
import { userStore, User } from '../services/userStore.js';

export interface AuthenticatedRequest extends Request {
  user?: User;
}

export const AUTH_COOKIE_NAME = 'ti_session';
export const AUTH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export function isHttpsCrossOrigin(req?: Request): boolean {
  if (process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER)) {
    return true;
  }
  if (!req) return false;
  const forwardedProto = req.headers['x-forwarded-proto'];
  if (req.secure) return true;
  if (typeof forwardedProto === 'string' && forwardedProto.toLowerCase().includes('https')) {
    return true;
  }
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.startsWith('https://')) {
    return true;
  }
  return false;
}

/**
 * Sets the HttpOnly session cookie (`ti_session`) on the Express response.
 * - Production/HTTPS: { httpOnly: true, secure: true, sameSite: 'none', path: '/', maxAge: 7 days }
 * - Local Dev HTTP:   { httpOnly: true, secure: false, sameSite: 'lax', path: '/', maxAge: 7 days }
 */
export function setAuthCookie(res: Response, token: string, req?: Request): void {
  const isSecureCrossOrigin = isHttpsCrossOrigin(req);
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isSecureCrossOrigin,
    sameSite: isSecureCrossOrigin ? 'none' : 'lax',
    path: '/',
    maxAge: AUTH_COOKIE_MAX_AGE_MS,
  });
}

/**
 * Clears the HttpOnly session cookie (`ti_session`) on the Express response.
 */
export function clearAuthCookie(res: Response, req?: Request): void {
  const isSecureCrossOrigin = isHttpsCrossOrigin(req);
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: isSecureCrossOrigin,
    sameSite: isSecureCrossOrigin ? 'none' : 'lax',
    path: '/',
  });
}

/**
 * Extracts all candidate session JWTs (HttpOnly cookie `ti_session` and `Authorization: Bearer`)
 * so browsers that block third-party SameSite=None cookies still authenticate reliably via Bearer.
 */
export function extractSessionToken(req: Request): string | undefined {
  const cookieToken = (req as Request & { cookies?: Record<string, string> }).cookies?.[AUTH_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.trim()) {
    return cookieToken.trim();
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.substring(7).trim();
    if (bearer) return bearer;
  }

  return undefined;
}

function resolveAuthenticatedUser(req: Request): User | undefined {
  const candidates: string[] = [];
  const cookieToken = (req as Request & { cookies?: Record<string, string> }).cookies?.[AUTH_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.trim()) {
    candidates.push(cookieToken.trim());
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.substring(7).trim();
    if (bearer && !candidates.includes(bearer)) {
      candidates.push(bearer);
    }
  }

  for (const token of candidates) {
    const payload = userStore.verifySessionToken(token);
    if (payload && payload.userId) {
      const user = userStore.findById(payload.userId) || userStore.findByEmail(payload.userId);
      if (user) {
        return user;
      }
    }
  }
  return undefined;
}

/**
 * Requires an active authenticated session from the HttpOnly `ti_session` cookie
 * or signed `Authorization: Bearer <token>` header.
 * Attaches the authenticated User object to req.user.
 */
export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const hasAnyToken = Boolean(extractSessionToken(req));

  if (!hasAnyToken) {
    res.status(401).json({
      error: 'Authentication required. Missing session cookie.',
      errorEs: 'Autenticación requerida. Inicia sesión para continuar.',
      errorEn: 'Authentication required. Please sign in to continue.',
    });
    return;
  }

  const user = resolveAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({
      error: 'Invalid or expired session token.',
      errorEs: 'Tu sesión ha expirado o no es válida. Por favor inicia sesión nuevamente.',
      errorEn: 'Your session has expired or is invalid. Please sign in again.',
    });
    return;
  }

  req.user = user;
  next();
}

/**
 * Ensures that the authenticated user possesses the 'admin' role.
 */
export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    requireAuth(req, res, () => {
      if (req.user?.role !== 'admin') {
        res.status(403).json({
          error: 'Forbidden: Administrator privileges required.',
          errorEs: 'Acceso denegado: Se requieren privilegios de administrador.',
          errorEn: 'Forbidden: Administrator privileges required.',
        });
        return;
      }
      next();
    });
    return;
  }

  if (req.user.role !== 'admin') {
    res.status(403).json({
      error: 'Forbidden: Administrator privileges required.',
      errorEs: 'Acceso denegado: Se requieren privilegios de administrador.',
      errorEn: 'Forbidden: Administrator privileges required.',
    });
    return;
  }

  next();
}

/**
 * Optional authentication: attaches req.user if a valid session cookie is present,
 * but does not halt the request if absent.
 */
export function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const user = resolveAuthenticatedUser(req);
  if (user) {
    req.user = user;
  }

  next();
}
