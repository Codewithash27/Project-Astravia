/** Ready-made profile pictures. Files: client/public/avatars/<id>.webp (the face, for round photos) and <id>-full.webp. */
export const AVATARS = [
  { id: "meera", label: "Long hair, gold glasses" },
  { id: "rohan", label: "Red varsity jacket" },
  { id: "nisha", label: "Short hair, leather jacket" },
  { id: "dev", label: "Curly hair, headphones" },
  { id: "tara", label: "High ponytail, backpack" },
  { id: "arjun", label: "Swept hair and beard" },
  { id: "ira", label: "Big curls, dungarees" },
  { id: "kabir", label: "Dark glasses, hoodie" },
  { id: "anaya", label: "Long braid, denim jacket" },
];

export const avatarPath = (id: string) => `/avatars/${id}.webp`;
