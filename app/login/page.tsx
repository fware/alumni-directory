"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../utils/supabase";
import AlumniInfoFields, {
  emptyAlumniInfo,
  FIRST_GRAD_YEAR,
  LAST_GRAD_YEAR,
} from "../AlumniInfoFields";

// Supabase allows one code per email address every 60 seconds
const RESEND_WAIT_SECONDS = 60;

const inputClass =
  "w-full p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 text-gray-900";

// Passwordless login: the alum enters their email, we email them a one-time
// code, and they type it in. Signing up works the same way, plus Howard info.
export default function Login() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  // "email" = asking for the address; "code" = waiting for the emailed code
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [alumniInfo, setAlumniInfo] = useState(emptyAlumniInfo);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  const isSignUp = mode === "signup";

  // Count down until another code can be sent
  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn(resendIn - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  function showMessage(text: string, error = false) {
    setMessage(text);
    setIsError(error);
  }

  function switchMode(next: "login" | "signup") {
    setMode(next);
    setStep("email");
    setCode("");
    setMessage("");
  }

  // Step 1: email the alum a one-time code
  const sendCode = async () => {
    if (isSignUp) {
      const year = Number(alumniInfo.gradYear);
      if (alumniInfo.gradYear && !(Number.isInteger(year) && year >= FIRST_GRAD_YEAR && year <= LAST_GRAD_YEAR)) {
        showMessage(`Graduation Year must be between ${FIRST_GRAD_YEAR} and ${LAST_GRAD_YEAR}.`, true);
        return;
      }
    }

    setLoading(true);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        // Log In only works for existing accounts; Sign Up creates one
        shouldCreateUser: isSignUp,
        // For new accounts, the database copies these into the alum's profile
        data: isSignUp
          ? {
              major: alumniInfo.major.trim(),
              grad_year: alumniInfo.gradYear,
              show_on_card: alumniInfo.showOnCard,
            }
          : undefined,
      },
    });
    setLoading(false);

    if (error) {
      // Supabase refuses to create an account when Log In was chosen
      const noAccount =
        error.code === "otp_disabled" ||
        error.code === "user_not_found" ||
        /signups not allowed/i.test(error.message);
      if (!isSignUp && noAccount) {
        showMessage("We couldn't find an account for that email. Choose Sign Up to create one.", true);
      } else {
        showMessage(error.message, true);
      }
      return;
    }

    setStep("code");
    setCode("");
    setResendIn(RESEND_WAIT_SECONDS);
    showMessage(
      `We emailed a login code to ${email.trim()}. It may take a minute to arrive. If you don't see it, check your Spam or Junk folder.`
    );
  };

  // Step 2: check the code the alum typed in
  const verifyCode = async () => {
    setLoading(true);
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: code.trim(),
      type: "email",
    });

    if (error) {
      showMessage(
        error.code === "otp_expired" || /expired|invalid/i.test(error.message)
          ? "That code is incorrect or has expired. Check the latest email, or send a new code."
          : error.message,
        true
      );
      setLoading(false);
      return;
    }

    showMessage("Logged in successfully! Redirecting...");
    window.location.href = "/register";
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage("");
    if (step === "email") await sendCode();
    else await verifyCode();
  };

  return (
    <main className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-xl shadow-sm border border-gray-100 p-8">
        <h1 className="text-2xl font-bold text-gray-900 mb-6 text-center">
          {isSignUp ? "Create Alumni Account" : "Alumni Login"}
        </h1>

        {/* Log In / Sign Up toggle */}
        <div className="flex mb-6 bg-gray-100 rounded-lg p-1">
          {(["login", "signup"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => switchMode(m)}
              className={`flex-1 py-2 rounded-md text-sm font-semibold transition ${
                mode === m ? "bg-white text-blue-700 shadow-sm" : "text-gray-600 hover:text-gray-900"
              }`}
            >
              {m === "login" ? "Log In" : "Sign Up"}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {step === "email" ? (
            <>
              <p className="text-sm text-gray-600">
                No password needed. Enter your email and we&apos;ll send you a code to{" "}
                {isSignUp ? "create your account" : "log in"}.
              </p>

              <div>
                <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1">
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  className={inputClass}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              {isSignUp && <AlumniInfoFields value={alumniInfo} onChange={setAlumniInfo} />}
            </>
          ) : (
            <div>
              <label htmlFor="code" className="block text-sm font-medium text-gray-700 mb-1">
                Login code
              </label>
              <input
                id="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6,10}"
                maxLength={10}
                placeholder="123456"
                className={`${inputClass} text-center text-2xl tracking-widest`}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                required
                autoFocus
              />
              <div className="flex justify-between mt-2 text-sm">
                <button
                  type="button"
                  onClick={() => switchMode(mode)}
                  className="text-gray-600 hover:text-gray-900 hover:underline"
                >
                  Use a different email
                </button>
                <button
                  type="button"
                  onClick={sendCode}
                  disabled={loading || resendIn > 0}
                  className="text-blue-600 hover:underline disabled:text-gray-400 disabled:no-underline"
                >
                  {resendIn > 0 ? `Send a new code (${resendIn}s)` : "Send a new code"}
                </button>
              </div>
            </div>
          )}

          {message && (
            <div
              className={`p-3 rounded-lg text-sm text-center ${
                isError ? "bg-red-50 text-red-700" : "bg-blue-50 text-blue-700"
              }`}
            >
              {message}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-blue-600 text-white p-3 rounded-lg font-semibold hover:bg-blue-700 transition disabled:opacity-50"
          >
            {loading
              ? "Loading..."
              : step === "code"
                ? isSignUp ? "Create Account" : "Log In"
                : "Email Me a Code"}
          </button>
        </form>
      </div>
    </main>
  );
}
