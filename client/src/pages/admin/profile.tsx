import { useState, useEffect } from "react";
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
import {
  User,
  KeyRound,
  Mail,
  Building,
  AtSign,
  Loader2,
  Edit2,
  Shield,
  CheckCircle2,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getProfilePhotoSrc } from "@/lib/profile-photo";
import { cn } from "@/lib/utils";

// Profile update schema
const profileSchema = z.object({
  firstName: z.string().min(1, "First name is required"),
  lastName: z.string().min(1, "Last name is required"),
  email: z.string().email("Invalid email address"),
  // Password is optional - only validate if provided (not empty)
  password: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .optional()
    .or(z.literal("")),
});

type ProfileFormValues = z.infer<typeof profileSchema>;

export default function AdminProfile() {
  const { user, updateProfileMutation } = useAuth();
  const { toast } = useToast();
  const [isEditing, setIsEditing] = useState(false);
  const [tab, setTab] = useState<"personal" | "security">(() =>
    new URLSearchParams(window.location.search).get("tab") === "security" ? "security" : "personal",
  );
  
  const form = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      firstName: user?.firstName || "",
      lastName: user?.lastName || "",
      email: user?.email || "",
      password: "",
    },
  });
  
  // Sync form values when user data changes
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
    // Only include password if it's not empty
    const updateData = {...data};
    if (!updateData.password || updateData.password.trim() === "") {
      delete updateData.password;
    }
    
    updateProfileMutation.mutate(updateData, {
      onSuccess: (updatedUser) => {
        setIsEditing(false);
        // Reset form with updated values directly from the response
        form.reset({
          firstName: updatedUser.firstName || "",
          lastName: updatedUser.lastName || "",
          email: updatedUser.email || "",
          password: "",
        });
        
        // Force a re-query of the user data to update all UI components
        queryClient.invalidateQueries({ queryKey: ["/api/user"] });
        
        toast({
          title: "✅ Profile updated successfully",
          description: "Your profile information has been saved.",
        });
      },
      onError: (error: any) => {
        toast({
          title: "❌ Failed to update profile",
          description: error?.message || "An error occurred while updating your profile.",
          variant: "destructive",
        });
      }
    });
  };
  
  const handleCancel = () => {
    setIsEditing(false);
    // Reset form to current user values
    form.reset({
      firstName: user?.firstName || "",
      lastName: user?.lastName || "",
      email: user?.email || "",
      password: "",
    });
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

  const errors = form.formState.errors;
  const saving = updateProfileMutation.isPending;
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
        <header className="res-head">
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
                  <AvatarImage
                    src={getProfilePhotoSrc(user.profilePhoto) || undefined}
                    alt={`${user.firstName} ${user.lastName}`}
                  />
                  <AvatarFallback className="pfl-avatar-fb">{initials}</AvatarFallback>
                </Avatar>
                <span className="pfl-verified" aria-label="Verified">
                  <CheckCircle2 size={14} aria-hidden />
                </span>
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
            <dl className="bdt-facts">
              <div>
                <dt>
                  <Mail size={14} aria-hidden /> Email
                </dt>
                <dd title={user.email}>{user.email}</dd>
              </div>
              <div>
                <dt>
                  <Building size={14} aria-hidden /> Institute ID
                </dt>
                <dd className="pfl-mono">{user.tenantId}</dd>
              </div>
              <div>
                <dt>
                  <Shield size={14} aria-hidden /> Status
                </dt>
                <dd>
                  <span className="res-chip lime">Active</span>
                </dd>
              </div>
            </dl>
          </aside>

          <div className="sdt-main">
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
                  <p>Update your personal details and contact information.</p>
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
                    <Mail size={14} aria-hidden /> Email address
                  </span>
                  <input type="email" {...form.register("email")} disabled={!isEditing} autoComplete="email" />
                  {errors.email ? <em>{errors.email.message}</em> : null}
                  <small>This email is used for account notifications and login.</small>
                </label>
                {actions("Save changes", CheckCircle2)}
              </form>
            ) : (
              <>
                <form onSubmit={form.handleSubmit(onSubmit)} className="dsh-card rpt-card pfl-form">
                  <div className="rpt-card-head">
                    <h2>
                      Change password
                    </h2>
                    <p>Update your password to keep your account secure.</p>
                  </div>
                  <label className="pfl-field">
                    <span>
                      <KeyRound size={14} aria-hidden /> New password
                    </span>
                    <input
                      type="password"
                      placeholder={isEditing ? "Enter new password (min. 6 characters)" : "••••••••"}
                      {...form.register("password")}
                      disabled={!isEditing}
                      autoComplete="new-password"
                    />
                    {errors.password ? <em>{errors.password.message}</em> : null}
                    <small>Leave blank if you don't want to change your password.</small>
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

                <div className="pfl-info">
                  <div className="rpt-mini lime">
                    <span className="k">Account status</span>
                    <span className="res-chip lime">
                      <CheckCircle2 size={12} aria-hidden /> Verified &amp; active
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
