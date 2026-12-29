import { useState, useEffect, useRef } from "react";
import { HeaderIconButton } from "@/components/ui/header-icon-button";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import DashboardLayout from "@/components/layout/dashboard-layout";
import { MobileMenuButton } from "@/components/dashboard/mobile-menu-button";
import { DashSkeleton } from "@/components/dashboard/DashboardShell";
import { User, Mail, Loader2, Edit2, AtSign, Check, Shield, Camera, KeyRound, CheckCircle2 } from "lucide-react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getProfilePhotoSrc } from "@/lib/profile-photo";
import { cn } from "@/lib/utils";
import { PlanEmblem } from "@/components/plans/plan-emblem";
import { useShop } from "@/hooks/use-shop";
import { useStudentFeatures } from "@/hooks/use-student-features";
import { ASSISTANT } from "@shared/brand";
import { featureInfo, plans } from "@shared/plans";

const profileSchema = z.object({
  firstName: z.string().min(1, "First name is required"),
  lastName: z.string().min(1, "Last name is required"),
  email: z.string().email("Invalid email address"),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .optional()
    .or(z.literal("")),
});

type ProfileFormValues = z.infer<typeof profileSchema>;

/** The student's plan, when it ends and what it opens. Nothing to show without a course. */
function MyPlan() {
  const shop = useShop().data;
  const { hasExtra } = useStudentFeatures();
  const plan = plans.find((p) => p.id === shop?.current);
  if (!shop || !plan) return null;
  const until = shop.currentUntil
    ? `Until ${new Date(shop.currentUntil).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`
    : plan.id === "basic"
      ? "Free with your course"
      : "With your courses";
  const opens = [
    "Videos and notes",
    ...plan.features.filter((f) => f !== "ai").map((f) => featureInfo[f].label),
    `${shop.plans.find((p) => p.id === plan.id)?.questions} ${ASSISTANT} questions a day`,
  ];
  return (
    <section className="pfl-plan" aria-label="Your plan">
      <div className="pfl-plan-head">
        <PlanEmblem plan={plan.id} size={60} />
        <div>
          <h2>{plan.label} plan</h2>
          <span>{until}</span>
        </div>
      </div>
      <ul>
        {opens.map((label) => (
          <li key={label}>
            <Check size={16} strokeWidth={2.6} aria-hidden />
            {label}
          </li>
        ))}
      </ul>
      {hasExtra(plan.features) ? (
        <p>
          Some of your courses include more. See each one in <Link href="/student/my-courses" className="plan-link">My courses</Link>.
        </p>
      ) : null}
      {shop.plans.some((p) => p.offer && !p.offer.blocked) ? (
        <Link href="/student/shop?tab=features" className="plan-link">
          See other plans
        </Link>
      ) : null}
    </section>
  );
}

export default function StudentProfile() {
  const { user, updateProfileMutation, updateProfilePhotoMutation } = useAuth();
  const { toast } = useToast();
  const [isEditing, setIsEditing] = useState(false);
  const [tab, setTab] = useState<"personal" | "security">(() =>
    new URLSearchParams(window.location.search).get("tab") === "security" ? "security" : "personal",
  );
  const photoInputRef = useRef<HTMLInputElement>(null);

  const { data: enrollments = [] } = useQuery<any[]>({
    queryKey: ["/api/enrollments/user"],
  });

  const { data: examAttempts = [] } = useQuery<any[]>({
    queryKey: ["/api/exam-attempts/user"],
  });

  const { data: certData } = useQuery<{ certificates?: any[] }>({
    queryKey: ["/api/certificates/mine"],
  });
  const certCount = (certData?.certificates ?? []).filter((c: any) => !c.revokedAt).length;

  const form = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      firstName: user?.firstName || "",
      lastName: user?.lastName || "",
      email: user?.email || "",
      password: "",
    },
  });

  useEffect(() => {
    if (user && !isEditing) {
      form.reset({
        firstName: user.firstName || "",
        lastName: user.lastName || "",
        email: user.email || "",
        password: "",
      });
    }
  }, [user, isEditing, form]);

  const onSubmit = (data: ProfileFormValues) => {
    const updateData = { ...data };
    if (!updateData.password || updateData.password.trim() === "") {
      delete updateData.password;
    }

    updateProfileMutation.mutate(updateData, {
      onSuccess: (updatedUser) => {
        setIsEditing(false);
        form.reset({
          firstName: updatedUser.firstName || "",
          lastName: updatedUser.lastName || "",
          email: updatedUser.email || "",
          password: "",
        });
        queryClient.invalidateQueries({ queryKey: ["/api/user"] });
        toast({
          title: "Profile updated successfully",
          description: "Your profile information has been saved.",
        });
      },
      onError: (error: any) => {
        toast({
          title: "Failed to update profile",
          description: error?.message || "An error occurred while updating your profile.",
          variant: "destructive",
        });
      },
    });
  };

  const handleCancel = () => {
    setIsEditing(false);
    form.reset({
      firstName: user?.firstName || "",
      lastName: user?.lastName || "",
      email: user?.email || "",
      password: "",
    });
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/jpg", "image/png"].includes(file.type)) {
      toast({
        title: "Invalid file",
        description: "Please choose a JPG or PNG image.",
        variant: "destructive",
      });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast({
        title: "File too large",
        description: "Maximum photo size is 2MB.",
        variant: "destructive",
      });
      return;
    }
    updateProfilePhotoMutation.mutate(file);
    e.target.value = "";
  };

  if (!user) {
    return (
      <DashboardLayout>
        <div className="dsh res">
          <div className="res-list">
            <DashSkeleton tall />
          </div>
        </div>
      </DashboardLayout>
    );
  }

  const photoSrc = getProfilePhotoSrc(user.profilePhoto);
  const errors = form.formState.errors;
  const saving = updateProfileMutation.isPending;
  const uploading = updateProfilePhotoMutation.isPending;
  const initials = `${user.firstName?.[0] ?? ""}${user.lastName?.[0] ?? ""}`.toUpperCase();

  const actions = (saveLabel: string, SaveIcon: typeof CheckCircle2) =>
    isEditing ? (
      <div className="pfl-actions">
        <button type="button" className="dsh-btn ghost" onClick={handleCancel} disabled={saving}>
          Cancel
        </button>
        <button type="submit" className="dsh-btn lime" disabled={saving}>
          {saving ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <SaveIcon size={16} aria-hidden />}
          {saving ? "Saving..." : saveLabel}
        </button>
      </div>
    ) : null;

  return (
    <DashboardLayout>
      <div className="dsh res pfl">
        <header className="res-head page-band">
          <div>
            <div className="res-crumb">
              <MobileMenuButton />
              <span className="k">Account / Profile</span>
            </div>
            <h1 className="res-title">
              My profile
            </h1>
          </div>
          {!isEditing ? (
            <HeaderIconButton label="Edit profile" icon={<Edit2 strokeWidth={2.4} aria-hidden />} onClick={() => setIsEditing(true)} />
          ) : (
            <span className="res-chip amber pfl-editing">Editing</span>
          )}
        </header>

        <div className="sdt-grid">
          <aside className="dsh-card sdt-profile pfl-card">
            <div className="pfl-cover" aria-hidden />
            <div className="pfl-hero">
              <div className="pfl-avatar-wrap">
                <Avatar className="pfl-avatar">
                  {photoSrc ? <AvatarImage src={photoSrc} alt={`${user.firstName} ${user.lastName}`} /> : null}
                  <AvatarFallback className="pfl-avatar-fb">{initials}</AvatarFallback>
                </Avatar>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept=".jpg,.jpeg,.png"
                  className="hidden"
                  onChange={handlePhotoChange}
                />
                <button
                  type="button"
                  className="pfl-verified pfl-camera"
                  disabled={uploading}
                  onClick={() => photoInputRef.current?.click()}
                  aria-label="Change profile photo"
                  title="Change photo (JPG or PNG, up to 2 MB)"
                >
                  {uploading ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Camera size={14} aria-hidden />}
                </button>
              </div>
              <strong>
                {user.firstName} {user.lastName}
              </strong>
              <div className="pfl-tags">
                <span className="res-chip violet">{user.role}</span>
                <span className="pfl-handle">
                  <AtSign size={13} aria-hidden />
                  {user.username}
                </span>
              </div>
            </div>
            <MyPlan />
          </aside>

          <div className="sdt-main">
            <div className="sdt-stats">
              <div className="rpt-mini violet">
                <span className="k">Courses</span>
                <strong>{(enrollments as any[]).length}</strong>
              </div>
              <div className="rpt-mini cyan">
                <span className="k">Exams taken</span>
                <strong>{(examAttempts as any[]).length}</strong>
              </div>
              <div className="rpt-mini lime">
                <span className="k">Certificates</span>
                <strong>{certCount}</strong>
              </div>
            </div>

            <div className="res-tabs" role="tablist" aria-label="Profile sections">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "personal"}
                className={cn("res-pill", tab === "personal" && "on")}
                onClick={() => setTab("personal")}
              >
                <User size={15} aria-hidden />
                Personal info
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "security"}
                className={cn("res-pill", tab === "security" && "on")}
                onClick={() => setTab("security")}
              >
                <Shield size={15} aria-hidden />
                Security
              </button>
            </div>

            {tab === "personal" ? (
              <form onSubmit={form.handleSubmit(onSubmit)} className="dsh-card rpt-card pfl-form">
                <div className="rpt-card-head">
                  <h2>
                    Personal information
                  </h2>
                </div>
                <div className="pfl-row">
                  <label className="pfl-field">
                    <span>First name</span>
                    <input {...form.register("firstName")} disabled={!isEditing} autoComplete="given-name" />
                    {errors.firstName ? <em>{errors.firstName.message}</em> : null}
                  </label>
                  <label className="pfl-field">
                    <span>Last name</span>
                    <input {...form.register("lastName")} disabled={!isEditing} autoComplete="family-name" />
                    {errors.lastName ? <em>{errors.lastName.message}</em> : null}
                  </label>
                </div>
                <label className="pfl-field">
                  <span>
                    <Mail size={14} aria-hidden /> Email
                  </span>
                  <input type="email" {...form.register("email")} disabled={!isEditing} autoComplete="email" />
                  {errors.email ? <em>{errors.email.message}</em> : null}
                </label>
                {actions("Save changes", CheckCircle2)}
              </form>
            ) : (
              <form onSubmit={form.handleSubmit(onSubmit)} className="dsh-card rpt-card pfl-form">
                <div className="rpt-card-head">
                  <h2>
                    Change password
                  </h2>
                  <p>Leave blank to keep your current password.</p>
                </div>
                <label className="pfl-field">
                  <span>
                    <KeyRound size={14} aria-hidden /> New password
                  </span>
                  <input
                    type="password"
                    placeholder={isEditing ? "Leave blank to keep current password" : "••••••••"}
                    {...form.register("password")}
                    disabled={!isEditing}
                    autoComplete="new-password"
                  />
                  {errors.password ? <em>{errors.password.message}</em> : null}
                </label>
                {isEditing ? (
                  actions("Update password", Shield)
                ) : (
                  <div className="pfl-actions">
                    <button type="button" className="dsh-btn lime" onClick={() => setIsEditing(true)}>
                      <KeyRound size={16} aria-hidden />
                      Change password
                    </button>
                  </div>
                )}
              </form>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
