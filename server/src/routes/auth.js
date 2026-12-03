import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { conflict, forbidden, unauthorized, validate } from '../errors.js';
import { signToken } from '../middleware/auth.js';

const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name').max(80),
  email: z.email('Enter a valid email address').trim().toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Za-z]/, 'Password must contain a letter')
    .regex(/[0-9]/, 'Password must contain a number'),
  department: z.string().trim().min(2).max(40),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase(),
  password: z.string().min(1),
});

const toPublic = (u) => ({
  id: u.id,
  fullName: u.full_name,
  email: u.email,
  role: u.role,
  department: u.department,
});

export function authRoutes(db, { jwtSecret, requireAuth }) {
  const router = Router();
  const findByEmail = db.prepare('SELECT * FROM users WHERE email = ?');
  const insertUser = db.prepare(
    "INSERT INTO users (full_name, email, password_hash, role, department) VALUES (?, ?, ?, 'employee', ?)"
  );
  // Compared against when the email is unknown, so response time doesn't reveal which emails exist.
  const dummyHash = bcrypt.hashSync('timing-safe-placeholder', 10);

  router.post('/register', async (req, res) => {
    const data = validate(registerSchema, req.body);
    if (findByEmail.get(data.email)) throw conflict('An account with that email already exists');
    const hash = await bcrypt.hash(data.password, 10);
    // Self-registration always creates an employee; admins promote approvers.
    const { lastInsertRowid } = insertUser.run(data.fullName, data.email, hash, data.department);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(lastInsertRowid);
    res.status(201).json({ token: signToken(user, jwtSecret), user: toPublic(user) });
  });

  router.post('/login', async (req, res) => {
    const { email, password } = validate(loginSchema, req.body);
    const user = findByEmail.get(email);
    const ok = await bcrypt.compare(password, user?.password_hash ?? dummyHash);
    if (!user || !ok) throw unauthorized('Incorrect email or password');
    // Only revealed after a correct password, so it doesn't leak which accounts exist.
    if (!user.is_active) throw forbidden('This account has been deactivated. Contact an administrator.');
    res.json({ token: signToken(user, jwtSecret), user: toPublic(user) });
  });

  router.get('/me', requireAuth, (req, res) => res.json(toPublic(req.user)));

  return router;
}

export { toPublic };
