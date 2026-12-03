import jwt from 'jsonwebtoken';
import { forbidden, unauthorized } from '../errors.js';

export function signToken(user, secret, expiresIn = '8h') {
  return jwt.sign({ sub: String(user.id), role: user.role }, secret, { expiresIn });
}

/** Verifies the Bearer token and loads the current user onto req.user. */
export function requireAuth(db, secret) {
  const findUser = db.prepare(
    'SELECT id, full_name, email, role, department, is_active FROM users WHERE id = ?'
  );
  return (req, _res, next) => {
    const header = req.get('authorization') ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) return next(unauthorized());
    try {
      const payload = jwt.verify(token, secret);
      const user = findUser.get(Number(payload.sub));
      if (!user) return next(unauthorized('Account no longer exists'));
      // Checked on every request, so deactivating someone signs them out at once.
      if (!user.is_active) return next(unauthorized('This account has been deactivated'));
      req.user = user;
      next();
    } catch {
      next(unauthorized('Session expired or invalid. Please sign in again.'));
    }
  };
}

export const isReviewer = (user) => user.role === 'approver' || user.role === 'admin';

export function requireReviewer(req, _res, next) {
  if (!isReviewer(req.user)) return next(forbidden('Only approvers can review documents'));
  next();
}

export function requireAdmin(req, _res, next) {
  if (req.user.role !== 'admin') return next(forbidden('Only administrators can do that'));
  next();
}
