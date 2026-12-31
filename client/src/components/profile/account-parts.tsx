import { useState, type FormEvent, type ReactNode } from "react";
import { Camera } from "lucide-react";
import { Card } from "@/components/dashboard/student-cards";
import { AvatarPicker } from "@/components/profile/avatar-picker";
import { useAuth } from "@/hooks/use-auth";
import { toast } from "@/hooks/use-toast";

export const MIN_PASSWORD = 6;

export function PhotoButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="me-cam" aria-label="Change profile picture" title="Change picture" onClick={() => setOpen(true)}><Camera aria-hidden /></button>
      {open ? <AvatarPicker onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** Name, email and mobile of the person who is signed in. */
export function DetailsForm({ icon }: { icon?: ReactNode }) {
  const { user, updateProfileMutation: update } = useAuth();
  const saved = { firstName: user!.firstName ?? "", lastName: user!.lastName ?? "", email: user!.email ?? "", mobileNumber: user!.mobileNumber ?? "" };
  // Only what was typed; empty again after a save.
  const [typed, setTyped] = useState<Partial<typeof saved>>({});
  const now = { ...saved, ...typed };
  const keys = Object.keys(saved) as (keyof typeof saved)[];
  const changed = keys.some((k) => now[k].trim() !== saved[k]);
  const saving = update.isPending && !update.variables?.password;
  const field = (key: keyof typeof saved, label: string, props: object) => (
    <label>{label}<input value={now[key]} onChange={(e) => setTyped({ ...typed, [key]: e.target.value })} {...props} /></label>
  );
  const save = (e: FormEvent) => {
    e.preventDefault();
    const next = Object.fromEntries(keys.map((k) => [k, now[k].trim()]));
    if (!next.firstName || !next.lastName) return void toast({ title: "Enter your first and last name", variant: "destructive" });
    update.mutate(next, { onSuccess: () => setTyped({}) });
  };
  return (
    <Card className="me-info">
      <header>{icon}<h2>Personal details</h2></header>
      <form className="me-form" onSubmit={save}>
        {field("firstName", "First name", { required: true, autoComplete: "given-name" })}
        {field("lastName", "Last name", { required: true, autoComplete: "family-name" })}
        {field("email", "Email", { type: "email", required: true, autoComplete: "email" })}
        {field("mobileNumber", "Mobile", { type: "tel", autoComplete: "tel", pattern: "[0-9+ ]{10,16}", title: "10 to 16 digits" })}
        <div className="end">
          {changed && !saving ? <button type="button" className="hm-btn soft" onClick={() => setTyped({})}>Cancel</button> : null}
          <button type="submit" className="hm-btn" disabled={!changed || update.isPending}>{saving ? "Saving..." : "Save changes"}</button>
        </div>
      </form>
    </Card>
  );
}
