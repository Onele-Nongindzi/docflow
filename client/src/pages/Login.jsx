import { useState } from 'react';
import { Logo } from '../components/Icons.jsx';
import { useAuth } from '../lib/auth.jsx';

const DEMO = [
  ['sipho@docflow.dev', 'Approver'],
  ['thandi@docflow.dev', 'Employee'],
  ['admin@docflow.dev', 'Admin'],
];
const DEMO_PASSWORD = 'Demo1234!';

export default function Login() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ fullName: '', email: '', password: '', department: '' });
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e, creds) => {
    e?.preventDefault();
    setBusy(true);
    setErrors([]);
    try {
      if (creds) await login(...creds);
      else if (mode === 'login') await login(form.email, form.password);
      else await register(form);
    } catch (err) {
      setErrors(err.details?.map((d) => d.message) ?? [err.message]);
      setBusy(false);
    }
  };

  const input = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20';

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-gradient-to-br from-indigo-600 to-violet-700 p-12 text-white lg:flex">
        <div className="flex items-center gap-2"><Logo /><span className="text-lg font-bold">DocFlow</span></div>
        <div>
          <h1 className="text-4xl font-bold leading-tight">Every company document,<br />reviewed and in one place.</h1>
          <ul className="mt-8 space-y-3 text-indigo-100">
            <li>• Uploads appear instantly as <em>Awaiting approval</em></li>
            <li>• Approvers approve or reject with a clear reason</li>
            <li>• Status and notifications update automatically</li>
          </ul>
        </div>
        <p className="text-sm text-indigo-200">Built by Onele Nongindzi · React · Node.js · JWT</p>
      </div>

      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2 lg:hidden"><Logo /><span className="text-lg font-bold">DocFlow</span></div>
          <h2 className="text-2xl font-bold">{mode === 'login' ? 'Sign in' : 'Create an account'}</h2>
          <p className="mt-1 text-sm text-slate-500">
            {mode === 'login' ? 'Welcome back.' : 'New accounts start as employees.'}{' '}
            <button className="font-medium text-indigo-600 hover:underline" onClick={() => (setMode(mode === 'login' ? 'register' : 'login'), setErrors([]))}>
              {mode === 'login' ? 'Create an account' : 'I already have an account'}
            </button>
          </p>

          <form onSubmit={submit} className="mt-6 space-y-4">
            {mode === 'register' && (
              <>
                <label className="block text-sm font-medium">Full name<input className={input} value={form.fullName} onChange={set('fullName')} required /></label>
                <label className="block text-sm font-medium">Department<input className={input} value={form.department} onChange={set('department')} required /></label>
              </>
            )}
            <label className="block text-sm font-medium">Email<input type="email" autoComplete="email" className={input} value={form.email} onChange={set('email')} required /></label>
            <label className="block text-sm font-medium">Password<input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} className={input} value={form.password} onChange={set('password')} required /></label>
            {errors.length > 0 && (
              <ul className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700" role="alert">
                {errors.map((m) => <li key={m}>{m}</li>)}
              </ul>
            )}
            <button disabled={busy} className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">
              {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
            </button>
          </form>

          {mode === 'login' && (
            <div className="mt-8 rounded-xl border border-dashed border-slate-300 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Try a demo account</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {DEMO.map(([email, role]) => (
                  <button key={email} disabled={busy} onClick={() => submit(null, [email, DEMO_PASSWORD])} className="rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-medium hover:bg-slate-200">
                    {role}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
