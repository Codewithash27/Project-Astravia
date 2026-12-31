import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { ArrowLeft, Eye, EyeOff, Laptop, Lock, Megaphone, Smartphone, User, Users } from "lucide-react";
import deskUrl from "@/assets/login/desk.webp";
import libraryUrl from "@/assets/login/library.webp";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { Person } from "@/components/dashboard/person";
import { Card } from "@/components/dashboard/student-cards";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { DetailsForm, MIN_PASSWORD, PhotoButton } from "@/components/profile/account-parts";
import { useAuth } from "@/hooks/use-auth";
import { toast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";

type Work = { id: number; title: string; at: string } & ({ kind: "batch" } | { kind: "news"; sent: number; read: number });
type Profile = { students: number; courses: number; batches: number; work: Work[] };

const day = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/** 0 to 4: long enough, longer, letters with digits, a sign. */
function strengthOf(p: string) {
  if (p.length < MIN_PASSWORD) return p ? 1 : 0;
  return 1 + +(p.length >= 10) + +(/\d/.test(p) && /[a-z]/i.test(p)) + +/[^\w\s]/.test(p);
}
const STRENGTH = ["", "Weak", "Okay", "Good", "Strong"];

/** The browser and system this page is open in, in words. */
function thisDevice() {
  const ua = navigator.userAgent;
  const first = (list: [RegExp, string][], other: string) => list.find(([test]) => test.test(ua))?.[1] ?? other;
  const browser = first([[/Edg/, "Edge"], [/OPR/, "Opera"], [/Chrome|CriOS/, "Chrome"], [/Firefox|FxiOS/, "Firefox"], [/Safari/, "Safari"]], "Browser");
  const system = first([[/Android/, "Android"], [/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Windows/, "Windows"], [/Mac/, "Mac"], [/Linux/, "Linux"]], "this device");
  return { name: `${browser} on ${system}`, phone: /Android|iPhone|iPad/.test(ua) };
}

function SecurityCard() {
  const { user, updateProfileMutation: update } = useAuth();
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const saving = update.isPending && !!update.variables?.password;
  const strength = strengthOf(password);
  const device = thisDevice();
  const signOut = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/admin/profile/sign-out-others")).json() as Promise<{ ended: number }>,
    onSuccess: ({ ended }) => toast({ title: ended ? "Signed out everywhere else" : "You are not signed in anywhere else" }),
    onError: (e: Error) => toast({ title: "Not signed out", description: e.message, variant: "destructive" }),
  });
  const save = (e: FormEvent) => {
    e.preventDefault();
    update.mutate({ password }, { onSuccess: () => { setPassword(""); setShown(false); } });
  };
  return (
    <Card className="ap-safe">
      <header><span className="ap-i pink" aria-hidden><Lock /></span><h2>Sign in and security</h2></header>
      <form onSubmit={save}>
        <input type="text" name="username" autoComplete="username" value={user!.username} readOnly hidden />
        <label htmlFor="new-password">New password</label>
        <div className="box">
          <input id="new-password" autoFocus={new URLSearchParams(window.location.search).get("tab") === "security"} type={shown ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} minLength={MIN_PASSWORD} autoComplete="new-password" aria-describedby="new-password-rule" />
          <button type="button" aria-label={shown ? "Hide password" : "Show password"} title={shown ? "Hide" : "Show"} onClick={() => setShown(!shown)}>{shown ? <EyeOff aria-hidden /> : <Eye aria-hidden />}</button>
        </div>
        <div className="ap-str" aria-hidden>{[1, 2, 3, 4].map((n) => <i key={n} className={cn(n <= strength && "y")} />)}</div>
        <div className="end">
          <span id="new-password-rule" role="status">{password.length < MIN_PASSWORD ? `At least ${MIN_PASSWORD} characters` : STRENGTH[strength]}</span>
          <button type="submit" className="hm-btn" disabled={password.length < MIN_PASSWORD || update.isPending}>{saving ? "Changing..." : "Change"}</button>
        </div>
      </form>
      <div className="ap-dev">
        <span className="ap-i soft" aria-hidden>{device.phone ? <Smartphone /> : <Laptop />}</span>
        <div><b>{device.name}</b><small>This device, signed in now</small></div>
        <i aria-hidden />
      </div>
      <button type="button" className="ap-out" disabled={signOut.isPending} onClick={() => signOut.mutate()}>{signOut.isPending ? "Signing out..." : "Sign out on all other devices"}</button>
    </Card>
  );
}

function WorkCard({ work }: { work: Work[] }) {
  return (
    <Card className="ap-work">
      <h2>Your recent work</h2>
      {work.length ? (
        <ol>
          {work.map((w) => (
            <li key={`${w.kind}${w.id}`}>
              <span aria-hidden>{w.kind === "news" ? <Megaphone /> : <Users />}</span>
              <div>
                <b>{w.title}</b>
                <small>{w.kind === "news" ? "Announcement" : "New batch"}, {day(w.at)}</small>
                {w.kind === "news" && w.sent ? (
                  <>
                    <div className="rd" aria-hidden><i style={{ width: `${(w.read / w.sent) * 100}%` }} /></div>
                    <small>{w.read} of {w.sent} {w.sent === 1 ? "student has" : "students have"} read it</small>
                  </>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      ) : <p>Batches you add and announcements you send show here.</p>}
    </Card>
  );
}

export default function AdminProfile() {
  const { user } = useAuth();
  const [, go] = useLocation();
  const { data, isError, refetch } = useQuery<Profile>({ queryKey: ["/api/admin/profile"], enabled: !!user, staleTime: 0 });
  if (!user) return <DashboardLayout><div className="hm"><div className="ap" aria-busy><div className="ap-hero hm-wait" /></div></div></DashboardLayout>;

  const name = `${user.firstName} ${user.lastName}`.trim();
  const counts: [number, string, string][] = data ? [[data.students, "student", "students"], [data.courses, "course", "courses"], [data.batches, "batch", "batches"]] : [];
  return (
    <DashboardLayout>
      <div className="hm">
        <div className="ap">
          <section className="ap-hero" aria-label={name} style={{ backgroundImage: `url(${libraryUrl})` }}>
            <img className="ap-desk" src={deskUrl} alt="" />
            <div className="ap-nav">
              <MobileMenuButton />
              <button type="button" className="sp-gl" aria-label="Back" title="Back" onClick={() => (window.history.length > 1 ? window.history.back() : go("/admin/dashboard"))}><ArrowLeft aria-hidden /></button>
            </div>
            <div className="ap-me">
              <div className="ap-av"><Person name={name} photo={user.profilePhoto} /><PhotoButton /></div>
              <div>
                <h1>{name}</h1>
                <p>{user.role === "superadmin" ? "Super admin" : "Admin"}, @{user.username}</p>
                {data ? <ul>{counts.map(([n, single, many]) => <li key={many}><b>{n}</b>{n === 1 ? single : many}</li>)}</ul> : null}
              </div>
            </div>
          </section>
          <DetailsForm icon={<span className="ap-i" aria-hidden><User /></span>} />
          <SecurityCard />
          {data ? <WorkCard work={data.work} /> : isError ? (
            <Card className="ap-work"><h2>Your recent work</h2><p>It did not load.</p><button type="button" className="hm-btn" onClick={() => refetch()}>Try again</button></Card>
          ) : <Card className="ap-work hm-wait">{null}</Card>}
        </div>
      </div>
    </DashboardLayout>
  );
}
