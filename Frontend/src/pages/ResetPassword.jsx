import { Link } from "react-router-dom";
import { LockKeyhole } from "lucide-react";
import AuthLayout from "@/components/AuthLayout";

export default function ResetPassword() {
  return <AuthLayout icon={LockKeyhole} title="Password reset unavailable" subtitle="This local demo does not have a password service.">
    <p className="text-center text-sm text-muted-foreground">You can sign in using any email and password. The demo does not store passwords.</p>
    <Link to="/login" className="mt-5 block rounded-lg bg-primary px-4 py-3 text-center text-sm font-medium text-primary-foreground">Back to sign in</Link>
  </AuthLayout>;
}
