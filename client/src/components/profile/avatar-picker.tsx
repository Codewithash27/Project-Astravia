import { useEffect, useState, type ChangeEvent } from "react";
import { ImagePlus, X } from "lucide-react";
import { AVATARS, avatarPath } from "@shared/avatars";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/use-auth";
import { getProfilePhotoSrc } from "@/lib/profile-photo";
import { cn } from "@/lib/utils";

const full = (id: string) => `/avatars/${id}-full.webp`;

/** Pick one of the ready-made pictures, or use an own photo. Nothing changes until Save. */
export function AvatarPicker({ onClose }: { onClose: () => void }) {
  const { user, updateProfilePhotoMutation: save } = useAuth();
  const worn = AVATARS.find((a) => avatarPath(a.id) === user!.profilePhoto)?.id;
  const [picked, setPicked] = useState<string | File | undefined>(worn);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState("");
  const name = `${user!.firstName ?? ""} ${user!.lastName ?? ""}`.trim() || user!.username;

  useEffect(() => {
    if (!(picked instanceof File)) return setPreview(null);
    const url = URL.createObjectURL(picked);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [picked]);

  const choose = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png"].includes(file.type)) return setError("Choose a JPG or PNG picture.");
    if (file.size > 2 * 1024 * 1024) return setError("This photo is bigger than 2 MB.");
    setError("");
    setPicked(file);
  };
  const shown = typeof picked === "string" ? full(picked) : preview ?? getProfilePhotoSrc(user!.profilePhoto);

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="av max-w-none gap-0 border-0 p-0 [&>button.absolute]:hidden" aria-describedby={undefined}>
        <div className="av-big">
          {shown ? <img key={shown} src={shown} alt="" /> : null}
          <b>{name}</b>
        </div>
        <div className="av-pick">
          <DialogTitle>Choose your avatar</DialogTitle>
          <div className="av-grid">
            {AVATARS.map((a) => (
              <button key={a.id} type="button" aria-label={a.label} title={a.label} aria-pressed={picked === a.id} onClick={() => { setPicked(a.id); setError(""); }}>
                <img src={full(a.id)} alt="" draggable={false} />
              </button>
            ))}
            <label className={cn(picked instanceof File && "on")}>
              <input type="file" accept=".jpg,.jpeg,.png" onChange={choose} />
              <ImagePlus aria-hidden />
              <span>My photo</span>
            </label>
          </div>
          {error ? <p role="alert">{error}</p> : null}
          <button type="button" className="av-save" disabled={!picked || picked === worn || save.isPending} onClick={() => picked && save.mutate(picked, { onSuccess: onClose })}>
            {save.isPending ? "Saving..." : "Save"}
          </button>
        </div>
        <DialogClose className="av-x" aria-label="Close" title="Close"><X aria-hidden /></DialogClose>
      </DialogContent>
    </Dialog>
  );
}
