import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import AuthLayout from '@/components/AuthLayout';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function Register() {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [confirm, setConfirm] = useState(''); const [error, setError] = useState(''); const [loading, setLoading] = useState(false);
  const { register } = useAuth(); const navigate = useNavigate();
  async function submit(event) {
    event.preventDefault(); setError('');
    if (password !== confirm) { setError('Passwords do not match.'); return; }
    setLoading(true);
    try { await register(email); navigate('/', { replace: true }); }
    catch (err) { setError(err.message || 'Unable to create account.'); }
    finally { setLoading(false); }
  }
  return <AuthLayout icon={UserPlus} title="Create your account" subtitle="Start a local demo session" footer={<>Already signed up? <Link to="/login" className="text-primary font-medium hover:underline">Sign in</Link></>}>
    <p className="mb-5 rounded-lg bg-secondary p-3 text-xs text-muted-foreground">This is a browser-only prototype. It saves your email on this device; passwords are not stored and no account is created on a server.</p>
    {error && <p role="alert" className="mb-4 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-2"><Label htmlFor="email">Email</Label><Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required /></div>
      <div className="space-y-2"><Label htmlFor="password">Password</Label><Input id="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
      <div className="space-y-2"><Label htmlFor="confirm">Confirm password</Label><Input id="confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required /></div>
      <Button type="submit" className="h-12 w-full" disabled={loading}>{loading ? 'Creating session…' : 'Continue'}</Button>
    </form>
  </AuthLayout>;
}
