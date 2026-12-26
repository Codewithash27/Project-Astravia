import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { KeyRound, Loader2, LogOut } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { BrandMark } from "@/components/brand/BrandMark";
import { PasswordField } from "@/components/auth/PasswordField";

/**
 * Blocks the app until a user whose password was set or reset by an admin picks their own.
 * Shown by MainLayout while `user.mustChangePassword` is true.
 */
export function ForcePasswordChange() {
  const { user, logoutMutation } = useAuth();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState(false);

  const save = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("PUT", `/api/users/${user!.id}`, { password });
      return res.json();
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(["/api/user"], updated);
    },
    onError: (err: Error) => setError(err.message || "Could not save your password."),
  });

  if (!user) return null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (password.length < 6) return setError("Use at least 6 characters.");
    if (password !== confirm) return setError("The two passwords don't match.");
    setError(null);
    save.mutate();
  };

  return (
    <div className="fpc" role="dialog" aria-modal="true" aria-labelledby="fpc-title">
      <form className="fpc-card" onSubmit={submit} noValidate>
        <BrandMark />
        <h2 id="fpc-title">
          Set your <i>password</i>
        </h2>
        <p>
          Hi {user.firstName}, your admin gave you a temporary password. Choose your own to continue.
        </p>
        <PasswordField
          id="fpc-new"
          label="New password"
          shown={shown}
          onShownChange={setShown}
          placeholder="At least 6 characters"
          onChange={(event) => {
            setPassword(event.target.value);
            setError(null);
          }}
        />
        <PasswordField
          id="fpc-confirm"
          label="Confirm password"
          shown={shown}
          onShownChange={setShown}
          placeholder="Type it again"
          onChange={(event) => {
            setConfirm(event.target.value);
            setError(null);
          }}
        />
        {error ? (
          <p className="fpc-error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="fpc-save" disabled={save.isPending}>
          {save.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <KeyRound aria-hidden />}
          {save.isPending ? "Saving..." : "Save and continue"}
        </button>
        <button
          type="button"
          className="fpc-out"
          onClick={() => logoutMutation.mutate()}
          disabled={logoutMutation.isPending}
        >
          <LogOut aria-hidden /> Log out instead
        </button>
      </form>
    </div>
  );
}
