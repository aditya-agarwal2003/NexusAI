import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { api } from "../lib/api";
import { useAuthStore } from "../store/useAuthStore";
import { useUIStore } from "../store/useUIStore";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import GoogleAuthButton from "../components/GoogleAuthButton";

import { AuthLayout } from "../components/AuthLayout";

export const SignupPage = () => {
  const navigate = useNavigate();
  const setUser = useAuthStore((s) => s.setUser);
  const addToast = useUIStore((s) => s.addToast);

  const [name, setName] = useState("");
  const [age, setAge] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (name.trim().length < 3) {
      setError("Name must be at least 3 characters.");
      return;
    }

    const payload = {
      name: name.trim(),
      email: email.trim(),
      password,
    };

    if (age.trim() !== "") {
      const parsedAge = Number(age);
      if (Number.isNaN(parsedAge) || parsedAge < 10 || parsedAge > 100) {
        setError("Age must be between 10 and 100.");
        return;
      }
      payload.age = parsedAge;
    }

    setLoading(true);
    try {
      const data = await api.signup(payload);
      setUser(
        data.user || {
          name: data.name,
          age: data.age,
          email: data.email,
          usage: data.usage,
        }
      );
      addToast({ title: "Account created!", variant: "success" });
      navigate("/");
    } catch (err) {
      setError(err.message || "Failed to create account");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Create an account" description="Create a workspace for your conversations and model comparisons.">
      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
        >
          {error}
        </div>
      )}

      <GoogleAuthButton
        mode="signup"
        onError={setError}
        disabled={loading}
      />

      <form onSubmit={handleSubmit} className="auth-fields">
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(6.5rem,0.48fr)] gap-3">
          <div>
            <label
              htmlFor="signup-name"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Full name
            </label>
            <Input
              id="signup-name"
              type="text"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your full name"
              required
            />
          </div>

          <div>
            <label
              htmlFor="signup-age"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Age <span className="field-optional">(optional)</span>
            </label>
            <Input
              id="signup-age"
              type="number"
              min={10}
              max={100}
              value={age}
              onChange={(e) => setAge(e.target.value)}
              placeholder="Age"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="signup-email"
            className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Email address
          </label>
          <Input
            id="signup-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            required
          />
        </div>

        <div>
          <label
            htmlFor="signup-password"
            className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Password
          </label>
          <div className="relative">
            <Input
              id="signup-password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Create a password"
              aria-describedby="password-hint"
              className="pr-10"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-1 inset-y-0 flex w-9 items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <p id="password-hint" className="field-help">
            8–30 characters with uppercase, lowercase, number, and special symbol.
          </p>
        </div>

        <Button type="submit" disabled={loading} className="w-full" size="lg">
          {loading ? "Creating account..." : "Create account"}
          <ArrowRight size={16} aria-hidden="true" />
        </Button>
      </form>

      <p className="auth-switch text-center text-sm text-slate-500 dark:text-slate-400">
        Already have an account?{" "}
        <Link
          to="/login"
          className="font-medium text-slate-900 underline underline-offset-2 hover:text-slate-700 dark:text-slate-100 dark:hover:text-slate-300"
        >
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
};
