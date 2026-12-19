import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LogIn, Mail, Lock } from 'lucide-react';
import AuthLayout from '@/components/AuthLayout';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  async function submit(event) {
    event.preventDefault(); setError(''); setLoading(true);
    try { await login(email); navigate('/', { replace: true }); }
    catch (err) { setError(err.message || 'Unable to sign in.'); }
    finally { setLoading(false); }
  }
  return <AuthLayout icon={LogIn} title="Welcome back" subtitle="Sign in to your local demo workspace" footer={<>New here? <Link to="/register" className="text-primary font-medium hover:underline">Create an account</Link></>}>
    <p className="mb-5 rounded-lg bg-secondary p-3 text-xs text-muted-foreground">Demo sign-in accepts any email and password. Credentials are not stored and no server is contacted.</p>
    {error && <p role="alert" className="mb-4 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-2"><Label htmlFor="email">Email</Label><div className="relative"><Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className="h-12 pl-10" required /></div></div>
      <div className="space-y-2"><div className="flex justify-between"><Label htmlFor="password">Password</Label><Link to="/forgot-password" className="text-xs text-primary hover:underline">About passwords</Link></div><div className="relative"><Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Any value" className="h-12 pl-10" required /></div></div>
      <Button type="submit" className="h-12 w-full" disabled={loading}>{loading ? 'Signing in…' : 'Sign in'}</Button>
    </form>
  </AuthLayout>;
}
