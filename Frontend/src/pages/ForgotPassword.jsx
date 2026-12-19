import { Link } from 'react-router-dom';
import { LockKeyhole } from 'lucide-react';
import AuthLayout from '@/components/AuthLayout';

export default function ForgotPassword() {
  return <AuthLayout icon={LockKeyhole} title="Password help" subtitle="This demo has no password service.">
    <p className="text-center text-sm text-muted-foreground">Passwords are never saved. To continue, sign in with any email and password or create a new local session.</p>
    <Link to="/login" className="mt-5 block rounded-lg bg-primary px-4 py-3 text-center text-sm font-medium text-primary-foreground">Back to sign in</Link>
  </AuthLayout>;
}
