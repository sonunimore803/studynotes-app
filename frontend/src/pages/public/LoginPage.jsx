import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { PublicLayout } from "../../components/layout/PublicLayout";
import { BrandLogo } from "../../components/common/BrandLogo";

export function LoginPage() {
  const { login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const data = await login({ identifier, password });
      showToast(`Welcome back, ${data.user.full_name}!`, "success");
      navigate(data.user.role === "admin" ? "/admin" : "/portal");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicLayout>
      <div className="max-w-md mx-auto px-4 py-10 sm:py-16">
        <div className="sn-card p-6 sm:p-8 shadow-gold">
          <div className="flex justify-center mb-5">
            <BrandLogo size="lg" showText={false} to={null} />
          </div>
          <h1 className="text-2xl font-bold text-center text-[#F5F3EF]">
            Sign In to StudyNotes
          </h1>
          <p className="text-xs text-center text-[#A8A29E] mt-1 mb-6">
            Login with your Email or Phone Number &amp; Password
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#A8A29E] mb-1.5">
                Email Address or Phone Number
              </label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="student@example.com or 9811223344"
                className="sn-input"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-[#A8A29E]">Password</label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-semibold text-[#E6C25A] hover:underline"
                >
                  Forgot Password?
                </Link>
              </div>
              <div className="relative">
                <input
                  type={showPass ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="sn-input pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A8A29E] hover:text-[#F5F3EF]"
                  aria-label="Toggle password visibility"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full sn-btn-gold py-3 text-sm"
            >
              {submitting ? "Signing In..." : "Sign In"}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-[#A8A29E]">
            New to StudyNotes?{" "}
            <Link to="/register" className="text-[#E6C25A] font-semibold hover:underline">
              Create your student account
            </Link>
          </p>

        </div>
      </div>
    </PublicLayout>
  );
}

